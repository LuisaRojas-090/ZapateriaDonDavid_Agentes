/**
 * Repositorio PostgreSQL de ventas, devoluciones, apartados y abonos (agente 06).
 *
 * Integridad transaccional:
 * - `bloquearExistencias` toma `SELECT … FOR UPDATE` sobre `existencias_sucursal` en orden
 *   de `calzado_id` (orden estable = sin interbloqueos entre dos cajas). Dos vendedores que
 *   cobran el último par a la vez se serializan aquí: el segundo ve 0 y recibe 409.
 * - `ajustarExistencia` hace un UPDATE condicionado (`cantidad + delta >= 0`) y solo inserta con
 *   delta positivo; el CHECK `cantidad >= 0` sigue como última barrera y
 *   su violación se traduce a 409 (nunca queda stock negativo).
 * - Los `…ParaActualizar` bloquean la fila de la venta/apartado antes de leerla.
 * - Montos a PG como texto decimal exacto; violaciones de restricciones → errores de negocio.
 */
import type { Pool } from 'pg';
import {
  ErrorConflictoNegocio,
  ErrorRecursoNoEncontrado,
  ErrorValidacion,
  comoRegistro,
  leerBooleano,
  leerEntero,
  leerTexto,
  normalizarAbonoApartado,
  normalizarApartado,
  normalizarCalzado,
  normalizarConfiguracionSucursal,
  normalizarSucursal,
  normalizarVenta,
  type AbonoApartado,
  type Apartado,
  type Calzado,
  type Centavos,
  type ConfiguracionSucursal,
  type Sucursal,
  type Venta,
} from '../../dominio/index.js';
import type {
  AbonoConContexto,
  ContextoTransaccional,
  FiltrosAbonos,
  FiltrosApartados,
  FiltrosVentas,
  Paginacion,
  RepositorioPosApartados,
  ResultadoPaginado,
} from '../../aplicacion/puertos/index.js';
import { obtenerPool, type Consultor } from '../bd/conexion.js';
import { clienteDeContexto } from '../bd/transaccion.js';

const COLUMNAS_SUCURSAL = 'id, clave, nombre, domicilio, telefono, whatsapp, horario, activa, creado_en';
const COLUMNAS_CALZADO = `id, marca, modelo, color, talla, costo_adquisicion, precio_publico, precio_minimo,
  precio_fijo, en_oferta, visible_catalogo, imagen_url, descripcion, activo, creado_en, actualizado_en`;

const SELECT_VENTA = `
  SELECT v.id, v.folio, v.sucursal_id, v.vendedor_id, v.cliente_id, v.metodo_pago, v.subtotal, v.descuento,
         v.total, v.estado, v.operacion_offline_uuid, v.fecha, v.devuelta_en, v.devuelta_por, v.motivo_devolucion,
         COALESCE((SELECT json_agg(json_build_object(
                     'id', d.id, 'venta_id', d.venta_id, 'calzado_id', d.calzado_id, 'cantidad', d.cantidad,
                     'precio_publico', d.precio_publico::text, 'precio_final', d.precio_final::text,
                     'importe', d.importe::text) ORDER BY d.id)
                     FROM detalle_ventas d WHERE d.venta_id = v.id), '[]'::json) AS detalles
    FROM ventas v`;

const SELECT_APARTADO = `
  SELECT a.id, a.folio, a.cliente_id, a.sucursal_id, a.calzado_id, a.vendedor_id, a.precio_total,
         a.anticipo_minimo, a.total_abonado, a.saldo_restante, a.estado, a.fecha_creacion, a.fecha_limite,
         a.cancelado_en, a.motivo_cancelacion, a.operacion_offline_uuid,
         COALESCE((SELECT json_agg(json_build_object(
                     'id', b.id, 'apartado_id', b.apartado_id, 'monto', b.monto::text,
                     'metodo_pago', b.metodo_pago, 'usuario_id', b.usuario_id, 'fecha', b.fecha,
                     'operacion_offline_uuid', b.operacion_offline_uuid) ORDER BY b.fecha, b.id)
                     FROM abonos_apartado b WHERE b.apartado_id = a.id), '[]'::json) AS abonos
    FROM apartados a`;

// ─────────────────────────────── Utilidades ───────────────────────────────

function centavosATexto(centavos: Centavos): string {
  const entero = Math.round(centavos);
  const signo = entero < 0 ? '-' : '';
  const absoluto = Math.abs(entero);
  return `${signo}${Math.trunc(absoluto / 100)}.${String(absoluto % 100).padStart(2, '0')}`;
}

function desplazamiento(paginacion: Paginacion): number {
  return (paginacion.pagina - 1) * paginacion.por_pagina;
}

function totalDe(filas: readonly Record<string, unknown>[]): number {
  const primera = filas[0];
  return primera ? leerEntero(primera, 'total', 'Paginación') : 0;
}

class Condiciones {
  readonly valores: unknown[] = [];
  readonly #fragmentos: string[] = [];

  parametro(valor: unknown): string {
    this.valores.push(valor);
    return `$${this.valores.length}`;
  }

  agregar(fragmento: string): void {
    this.#fragmentos.push(fragmento);
  }

  get where(): string {
    return this.#fragmentos.length > 0 ? `WHERE ${this.#fragmentos.join(' AND ')}` : '';
  }
}

interface ErrorPg {
  code: string;
  constraint?: string;
}

function esErrorPg(error: unknown): error is ErrorPg {
  return typeof error === 'object' && error !== null && typeof (error as { code?: unknown }).code === 'string';
}

function traducirErrorPg(error: unknown): never {
  if (esErrorPg(error)) {
    const restriccion = error.constraint ?? '';
    if (error.code === '23514' && restriccion === 'ck_existencias_cantidad') {
      throw new ErrorConflictoNegocio('Stock insuficiente: otra operación tomó las últimas unidades.');
    }
    if (error.code === '23505' && restriccion.endsWith('_operacion_offline')) {
      throw new ErrorConflictoNegocio('Esta operación offline ya fue registrada.');
    }
    if (error.code === '23505' && restriccion.endsWith('_folio')) {
      throw new ErrorConflictoNegocio('El folio generado ya existe; intenta de nuevo.');
    }
    if (error.code === '23503') {
      throw new ErrorValidacion('Uno de los registros relacionados no existe (cliente, calzado, sucursal o empleado).');
    }
    if (error.code === '23514') {
      throw new ErrorValidacion('Los datos de la operación no cumplen las reglas del sistema.');
    }
    if (error.code === '22P02') {
      throw new ErrorValidacion('Uno de los identificadores no tiene un formato válido.');
    }
  }
  throw error;
}

async function ejecutar(consultor: Consultor, texto: string, valores: readonly unknown[]) {
  try {
    return await consultor.query(texto, valores as unknown[]);
  } catch (error) {
    return traducirErrorPg(error);
  }
}

// ─────────────────────────────── Repositorio ───────────────────────────────

export class PgRepositorioPosApartados implements RepositorioPosApartados {
  readonly #consultor: Consultor | null;

  constructor(consultor?: Consultor | Pool) {
    this.#consultor = consultor ?? null;
  }

  #lector(): Consultor {
    return this.#consultor ?? obtenerPool();
  }

  // ─────────────── Datos de referencia ───────────────

  async buscarSucursal(sucursalId: string): Promise<Sucursal | null> {
    const { rows } = await ejecutar(this.#lector(), `SELECT ${COLUMNAS_SUCURSAL} FROM sucursales WHERE id = $1`, [
      sucursalId,
    ]);
    return rows[0] ? normalizarSucursal(rows[0]) : null;
  }

  async obtenerConfiguracion(sucursalId: string): Promise<ConfiguracionSucursal | null> {
    const { rows } = await ejecutar(
      this.#lector(),
      `SELECT sucursal_id, pct_max_descuento, pct_anticipo_minimo, actualizado_por, actualizado_en
         FROM configuracion_sucursal WHERE sucursal_id = $1`,
      [sucursalId],
    );
    return rows[0] ? normalizarConfiguracionSucursal(rows[0]) : null;
  }

  async buscarCalzados(calzadoIds: readonly string[]): Promise<Calzado[]> {
    if (calzadoIds.length === 0) return [];
    const { rows } = await ejecutar(
      this.#lector(),
      `SELECT ${COLUMNAS_CALZADO} FROM calzado WHERE id = ANY($1::uuid[]) AND activo`,
      [[...calzadoIds]],
    );
    return rows.map(normalizarCalzado);
  }

  // ─────────────── Existencias ───────────────

  async bloquearExistencias(
    contexto: ContextoTransaccional,
    sucursalId: string,
    calzadoIds: readonly string[],
  ): Promise<Map<string, number>> {
    const ids = [...new Set(calzadoIds)].sort();
    const existencias = new Map<string, number>(ids.map((id) => [id, 0]));
    if (ids.length === 0) return existencias;
    const { rows } = await ejecutar(
      clienteDeContexto(contexto),
      `SELECT calzado_id, cantidad FROM existencias_sucursal
        WHERE sucursal_id = $1 AND calzado_id = ANY($2::uuid[])
        ORDER BY calzado_id
        FOR UPDATE`,
      [sucursalId, ids],
    );
    for (const fila of rows) {
      const r = comoRegistro(fila, 'ExistenciaSucursal');
      existencias.set(leerTexto(r, 'calzado_id', 'ExistenciaSucursal'), leerEntero(r, 'cantidad', 'ExistenciaSucursal'));
    }
    return existencias;
  }

  async ajustarExistencia(
    contexto: ContextoTransaccional,
    sucursalId: string,
    calzadoId: string,
    delta: number,
  ): Promise<number> {
    const cliente = clienteDeContexto(contexto);
    const actualizacion = await ejecutar(
      cliente,
      `UPDATE existencias_sucursal
          SET cantidad = cantidad + $3::int
        WHERE sucursal_id = $1 AND calzado_id = $2 AND cantidad + $3::int >= 0
        RETURNING cantidad`,
      [sucursalId, calzadoId, delta],
    );
    if ((actualizacion.rowCount ?? 0) > 0) {
      return leerEntero(comoRegistro(actualizacion.rows[0], 'ExistenciaSucursal'), 'cantidad', 'ExistenciaSucursal');
    }
    // Sin fila actualizada: o no hay existencia registrada, o quedaría negativa. Un INSERT
    // con delta negativo violaría el CHECK antes de resolver el ON CONFLICT, así que se corta aquí.
    if (delta < 0) {
      throw new ErrorConflictoNegocio('Stock insuficiente: otra operación tomó las últimas unidades.');
    }
    const insercion = await ejecutar(
      cliente,
      `INSERT INTO existencias_sucursal (sucursal_id, calzado_id, cantidad) VALUES ($1, $2, $3::int)
       ON CONFLICT (sucursal_id, calzado_id)
       DO UPDATE SET cantidad = existencias_sucursal.cantidad + EXCLUDED.cantidad
       RETURNING cantidad`,
      [sucursalId, calzadoId, delta],
    );
    return leerEntero(comoRegistro(insercion.rows[0], 'ExistenciaSucursal'), 'cantidad', 'ExistenciaSucursal');
  }

  // ─────────────── Ventas ───────────────

  async #leerVenta(consultor: Consultor, ventaId: string): Promise<Venta | null> {
    const { rows } = await ejecutar(consultor, `${SELECT_VENTA} WHERE v.id = $1`, [ventaId]);
    return rows[0] ? normalizarVenta(rows[0]) : null;
  }

  async insertarVenta(contexto: ContextoTransaccional, venta: Venta): Promise<Venta> {
    const cliente = clienteDeContexto(contexto);
    await ejecutar(
      cliente,
      `INSERT INTO ventas (id, folio, sucursal_id, vendedor_id, cliente_id, metodo_pago, subtotal, descuento, total,
                           estado, operacion_offline_uuid, fecha)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
      [
        venta.id,
        venta.folio,
        venta.sucursal_id,
        venta.vendedor_id,
        venta.cliente_id,
        venta.metodo_pago,
        centavosATexto(venta.subtotal),
        centavosATexto(venta.descuento),
        centavosATexto(venta.total),
        venta.estado,
        venta.operacion_offline_uuid,
        venta.fecha,
      ],
    );
    await ejecutar(
      cliente,
      `INSERT INTO detalle_ventas (id, venta_id, calzado_id, cantidad, precio_publico, precio_final, importe)
       SELECT d.id, $1, d.calzado_id, d.cantidad, d.precio_publico, d.precio_final, d.importe
         FROM unnest($2::uuid[], $3::uuid[], $4::int[], $5::numeric[], $6::numeric[], $7::numeric[])
              AS d (id, calzado_id, cantidad, precio_publico, precio_final, importe)`,
      [
        venta.id,
        venta.detalles.map((d) => d.id),
        venta.detalles.map((d) => d.calzado_id),
        venta.detalles.map((d) => d.cantidad),
        venta.detalles.map((d) => centavosATexto(d.precio_publico)),
        venta.detalles.map((d) => centavosATexto(d.precio_final)),
        venta.detalles.map((d) => centavosATexto(d.importe)),
      ],
    );
    const insertada = await this.#leerVenta(cliente, venta.id);
    if (!insertada) throw new ErrorRecursoNoEncontrado('La venta no existe.');
    return insertada;
  }

  buscarVentaPorId(ventaId: string): Promise<Venta | null> {
    return this.#leerVenta(this.#lector(), ventaId);
  }

  async buscarVentaParaActualizar(contexto: ContextoTransaccional, ventaId: string): Promise<Venta | null> {
    const cliente = clienteDeContexto(contexto);
    const { rows } = await ejecutar(cliente, 'SELECT id FROM ventas WHERE id = $1 FOR UPDATE', [ventaId]);
    return rows[0] ? this.#leerVenta(cliente, ventaId) : null;
  }

  async listarVentas(filtros: FiltrosVentas, paginacion: Paginacion): Promise<ResultadoPaginado<Venta>> {
    const condiciones = new Condiciones();
    if (filtros.alcance) condiciones.agregar(`v.sucursal_id = ${condiciones.parametro(filtros.alcance)}::uuid`);
    if (filtros.folio) condiciones.agregar(`v.folio = upper(btrim(${condiciones.parametro(filtros.folio)}))`);
    if (filtros.estado) condiciones.agregar(`v.estado = ${condiciones.parametro(filtros.estado)}`);
    if (filtros.vendedor_id) condiciones.agregar(`v.vendedor_id = ${condiciones.parametro(filtros.vendedor_id)}::uuid`);
    if (filtros.rango) {
      condiciones.agregar(`v.fecha >= ${condiciones.parametro(filtros.rango.desde)}`);
      condiciones.agregar(`v.fecha <= ${condiciones.parametro(filtros.rango.hasta)}`);
    }
    // El total se cuenta aparte para no arrastrar el agregado JSON de las líneas.
    const conteo = await ejecutar(
      this.#lector(),
      `SELECT count(*)::int AS total FROM ventas v ${condiciones.where}`,
      condiciones.valores,
    );
    const limite = condiciones.parametro(paginacion.por_pagina);
    const salto = condiciones.parametro(desplazamiento(paginacion));
    const { rows } = await ejecutar(
      this.#lector(),
      `${SELECT_VENTA} ${condiciones.where}
        ORDER BY v.fecha DESC, v.id
        LIMIT ${limite} OFFSET ${salto}`,
      condiciones.valores,
    );
    return { elementos: rows.map(normalizarVenta), total: totalDe(conteo.rows) };
  }

  async marcarVentaDevuelta(
    contexto: ContextoTransaccional,
    ventaId: string,
    devolucion: { devuelta_en: Date; devuelta_por: string; motivo_devolucion: string },
  ): Promise<Venta> {
    const cliente = clienteDeContexto(contexto);
    const { rowCount } = await ejecutar(
      cliente,
      `UPDATE ventas SET estado = 'DEVUELTA', devuelta_en = $2, devuelta_por = $3, motivo_devolucion = $4
        WHERE id = $1 AND estado = 'COMPLETADA'`,
      [ventaId, devolucion.devuelta_en, devolucion.devuelta_por, devolucion.motivo_devolucion],
    );
    if (!rowCount) throw new ErrorConflictoNegocio('La venta ya fue devuelta y no admite otra devolución.');
    const venta = await this.#leerVenta(cliente, ventaId);
    if (!venta) throw new ErrorRecursoNoEncontrado('La venta no existe.');
    return venta;
  }

  // ─────────────── Apartados ───────────────

  async #leerApartado(consultor: Consultor, apartadoId: string): Promise<Apartado | null> {
    const { rows } = await ejecutar(consultor, `${SELECT_APARTADO} WHERE a.id = $1`, [apartadoId]);
    return rows[0] ? normalizarApartado(rows[0]) : null;
  }

  async #insertarAbono(consultor: Consultor, abono: AbonoApartado): Promise<void> {
    await ejecutar(
      consultor,
      `INSERT INTO abonos_apartado (id, apartado_id, monto, metodo_pago, usuario_id, fecha, operacion_offline_uuid)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        abono.id,
        abono.apartado_id,
        centavosATexto(abono.monto),
        abono.metodo_pago,
        abono.usuario_id,
        abono.fecha,
        abono.operacion_offline_uuid,
      ],
    );
  }

  async insertarApartado(contexto: ContextoTransaccional, apartado: Apartado, anticipo: AbonoApartado): Promise<Apartado> {
    const cliente = clienteDeContexto(contexto);
    await ejecutar(
      cliente,
      `INSERT INTO apartados (id, folio, cliente_id, sucursal_id, calzado_id, vendedor_id, precio_total,
                              anticipo_minimo, total_abonado, saldo_restante, estado, fecha_creacion,
                              fecha_limite, operacion_offline_uuid)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
      [
        apartado.id,
        apartado.folio,
        apartado.cliente_id,
        apartado.sucursal_id,
        apartado.calzado_id,
        apartado.vendedor_id,
        centavosATexto(apartado.precio_total),
        centavosATexto(apartado.anticipo_minimo),
        centavosATexto(apartado.total_abonado),
        centavosATexto(apartado.saldo_restante),
        apartado.estado,
        apartado.fecha_creacion,
        apartado.fecha_limite,
        apartado.operacion_offline_uuid,
      ],
    );
    // El anticipo es el primer abono: entra al corte de caja del día como cualquier abono.
    await this.#insertarAbono(cliente, anticipo);
    const insertado = await this.#leerApartado(cliente, apartado.id);
    if (!insertado) throw new ErrorRecursoNoEncontrado('El apartado no existe.');
    return insertado;
  }

  buscarApartadoPorId(apartadoId: string): Promise<Apartado | null> {
    return this.#leerApartado(this.#lector(), apartadoId);
  }

  async buscarApartadoParaActualizar(contexto: ContextoTransaccional, apartadoId: string): Promise<Apartado | null> {
    const cliente = clienteDeContexto(contexto);
    const { rows } = await ejecutar(cliente, 'SELECT id FROM apartados WHERE id = $1 FOR UPDATE', [apartadoId]);
    return rows[0] ? this.#leerApartado(cliente, apartadoId) : null;
  }

  async listarApartados(filtros: FiltrosApartados, paginacion: Paginacion): Promise<ResultadoPaginado<Apartado>> {
    const condiciones = new Condiciones();
    if (filtros.alcance) condiciones.agregar(`a.sucursal_id = ${condiciones.parametro(filtros.alcance)}::uuid`);
    if (filtros.folio) condiciones.agregar(`a.folio = upper(btrim(${condiciones.parametro(filtros.folio)}))`);
    if (filtros.cliente_id) condiciones.agregar(`a.cliente_id = ${condiciones.parametro(filtros.cliente_id)}::uuid`);
    if (filtros.estado) condiciones.agregar(`a.estado = ${condiciones.parametro(filtros.estado)}`);
    const conteo = await ejecutar(
      this.#lector(),
      `SELECT count(*)::int AS total FROM apartados a ${condiciones.where}`,
      condiciones.valores,
    );
    const limite = condiciones.parametro(paginacion.por_pagina);
    const salto = condiciones.parametro(desplazamiento(paginacion));
    const { rows } = await ejecutar(
      this.#lector(),
      `${SELECT_APARTADO} ${condiciones.where}
        ORDER BY a.fecha_creacion DESC, a.id
        LIMIT ${limite} OFFSET ${salto}`,
      condiciones.valores,
    );
    return { elementos: rows.map(normalizarApartado), total: totalDe(conteo.rows) };
  }

  async listarAbonos(filtros: FiltrosAbonos): Promise<AbonoConContexto[]> {
    const condiciones = new Condiciones();
    if (filtros.alcance) condiciones.agregar(`a.sucursal_id = ${condiciones.parametro(filtros.alcance)}::uuid`);
    if (filtros.apartado_id) condiciones.agregar(`b.apartado_id = ${condiciones.parametro(filtros.apartado_id)}::uuid`);
    if (filtros.desde) condiciones.agregar(`b.fecha >= ${condiciones.parametro(filtros.desde)}`);
    if (filtros.hasta) condiciones.agregar(`b.fecha <= ${condiciones.parametro(filtros.hasta)}`);
    // El anticipo se inserta como el primer abono del apartado (orden fecha, id).
    const { rows } = await ejecutar(
      this.#lector(),
      `SELECT b.id, b.apartado_id, b.monto::text AS monto, b.metodo_pago, b.usuario_id, b.fecha,
              b.operacion_offline_uuid, a.sucursal_id,
              (b.id = (SELECT p.id FROM abonos_apartado p WHERE p.apartado_id = b.apartado_id
                        ORDER BY p.fecha, p.id LIMIT 1)) AS es_anticipo
         FROM abonos_apartado b
         JOIN apartados a ON a.id = b.apartado_id
         ${condiciones.where}
        ORDER BY b.fecha DESC, b.id`,
      condiciones.valores,
    );
    return rows.map((fila) => {
      const r = comoRegistro(fila, 'AbonoApartado');
      return {
        ...normalizarAbonoApartado(r),
        sucursal_id: leerTexto(r, 'sucursal_id', 'AbonoApartado'),
        es_anticipo: leerBooleano(r, 'es_anticipo', 'AbonoApartado'),
      };
    });
  }

  async registrarAbono(
    contexto: ContextoTransaccional,
    abono: AbonoApartado,
    resultado: Pick<Apartado, 'total_abonado' | 'saldo_restante' | 'estado'>,
  ): Promise<Apartado> {
    const cliente = clienteDeContexto(contexto);
    await this.#insertarAbono(cliente, abono);
    const { rowCount } = await ejecutar(
      cliente,
      `UPDATE apartados SET total_abonado = $2, saldo_restante = $3, estado = $4
        WHERE id = $1 AND estado = 'VIGENTE'`,
      [
        abono.apartado_id,
        centavosATexto(resultado.total_abonado),
        centavosATexto(resultado.saldo_restante),
        resultado.estado,
      ],
    );
    if (!rowCount) throw new ErrorConflictoNegocio('Solo se aceptan abonos en apartados vigentes.');
    const apartado = await this.#leerApartado(cliente, abono.apartado_id);
    if (!apartado) throw new ErrorRecursoNoEncontrado('El apartado no existe.');
    return apartado;
  }

  async cancelarApartado(
    contexto: ContextoTransaccional,
    apartadoId: string,
    cancelacion: { cancelado_en: Date; motivo_cancelacion: string },
  ): Promise<Apartado> {
    const cliente = clienteDeContexto(contexto);
    const { rowCount } = await ejecutar(
      cliente,
      `UPDATE apartados SET estado = 'CANCELADO', cancelado_en = $2, motivo_cancelacion = $3
        WHERE id = $1 AND estado = 'VIGENTE'`,
      [apartadoId, cancelacion.cancelado_en, cancelacion.motivo_cancelacion],
    );
    if (!rowCount) throw new ErrorConflictoNegocio('Solo se pueden cancelar apartados vigentes.');
    const apartado = await this.#leerApartado(cliente, apartadoId);
    if (!apartado) throw new ErrorRecursoNoEncontrado('El apartado no existe.');
    return apartado;
  }
}

export function crearPgRepositorioPosApartados(consultor?: Consultor | Pool): RepositorioPosApartados {
  return new PgRepositorioPosApartados(consultor);
}
