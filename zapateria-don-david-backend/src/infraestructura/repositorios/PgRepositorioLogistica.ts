/**
 * Repositorio PostgreSQL de movimientos de almacén y traspasos (agente 07).
 *
 * Integridad transaccional:
 * - `bloquearExistencia` toma `SELECT … FOR UPDATE` sobre la fila de `existencias_sucursal`;
 *   el caso de uso bloquea en orden estable (calzado_id / sucursal_id) para no interbloquear.
 * - `ajustarExistencia` hace un UPDATE condicionado (`cantidad + delta >= 0`) y solo inserta con
 *   delta positivo; el CHECK `cantidad >= 0` sigue como última barrera y
 *   su violación se traduce a 409 (nunca queda stock negativo).
 * - `buscarTraspasoParaActualizar` bloquea la fila del traspaso y `resolverTraspaso` solo
 *   actualiza si sigue PENDIENTE: dos autorizaciones simultáneas no mueven stock dos veces.
 */
import type { Pool } from 'pg';
import {
  ErrorConflictoNegocio,
  ErrorValidacion,
  comoRegistro,
  leerEntero,
  normalizarCalzado,
  normalizarMovimientoAlmacen,
  normalizarTraspaso,
  type Calzado,
  type MovimientoAlmacen,
  type Traspaso,
} from '../../dominio/index.js';
import type {
  ContextoTransaccional,
  FiltrosMovimientos,
  FiltrosTraspasos,
  Paginacion,
  RepositorioLogistica,
  ResultadoPaginado,
} from '../../aplicacion/puertos/index.js';
import { obtenerPool, type Consultor } from '../bd/conexion.js';
import { clienteDeContexto } from '../bd/transaccion.js';

const COLUMNAS_CALZADO = `id, marca, modelo, color, talla, costo_adquisicion, precio_publico, precio_minimo,
  precio_fijo, en_oferta, visible_catalogo, imagen_url, descripcion, activo, creado_en, actualizado_en`;
const COLUMNAS_MOVIMIENTO = `id, sucursal_id, calzado_id, calzado_destino_id, usuario_id, tipo, cantidad, motivo,
  fecha, operacion_offline_uuid`;
const COLUMNAS_TRASPASO = `id, sucursal_origen_id, sucursal_destino_id, calzado_id, cantidad, solicitante_id,
  autorizador_id, estado, motivo_rechazo, fecha_solicitud, fecha_resolucion`;

// ─────────────────────────────── Utilidades ───────────────────────────────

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
    if (error.code === '23505' && restriccion === 'uq_movimientos_operacion_offline') {
      throw new ErrorConflictoNegocio('Esta operación offline ya fue registrada.');
    }
    if (error.code === '23514' && restriccion === 'ck_traspasos_sucursales') {
      throw new ErrorValidacion('La sucursal destino debe ser diferente de la sucursal origen.', {
        sucursal_destino_id: ['La sucursal destino debe ser diferente de la sucursal origen.'],
      });
    }
    if (error.code === '23503') {
      throw new ErrorValidacion('Uno de los registros relacionados no existe (calzado, sucursal o empleado).');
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

export class PgRepositorioLogistica implements RepositorioLogistica {
  readonly #consultor: Consultor | null;

  constructor(consultor?: Consultor | Pool) {
    this.#consultor = consultor ?? null;
  }

  #lector(): Consultor {
    return this.#consultor ?? obtenerPool();
  }

  // ─────────────── Datos de referencia ───────────────

  async buscarCalzado(calzadoId: string): Promise<Calzado | null> {
    const { rows } = await ejecutar(this.#lector(), `SELECT ${COLUMNAS_CALZADO} FROM calzado WHERE id = $1`, [calzadoId]);
    return rows[0] ? normalizarCalzado(rows[0]) : null;
  }

  async existeSucursalActiva(sucursalId: string): Promise<boolean> {
    const { rows } = await ejecutar(this.#lector(), 'SELECT 1 FROM sucursales WHERE id = $1 AND activa', [sucursalId]);
    return rows.length > 0;
  }

  // ─────────────── Existencias ───────────────

  async bloquearExistencia(contexto: ContextoTransaccional, sucursalId: string, calzadoId: string): Promise<number> {
    const { rows } = await ejecutar(
      clienteDeContexto(contexto),
      `SELECT cantidad FROM existencias_sucursal
        WHERE sucursal_id = $1 AND calzado_id = $2
        FOR UPDATE`,
      [sucursalId, calzadoId],
    );
    return rows[0] ? leerEntero(comoRegistro(rows[0], 'ExistenciaSucursal'), 'cantidad', 'ExistenciaSucursal') : 0;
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
          SET cantidad = cantidad + $3::int, actualizado_en = now()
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
       DO UPDATE SET cantidad = existencias_sucursal.cantidad + EXCLUDED.cantidad, actualizado_en = now()
       RETURNING cantidad`,
      [sucursalId, calzadoId, delta],
    );
    return leerEntero(comoRegistro(insercion.rows[0], 'ExistenciaSucursal'), 'cantidad', 'ExistenciaSucursal');
  }

  // ─────────────── Movimientos ───────────────

  async insertarMovimiento(contexto: ContextoTransaccional, movimiento: MovimientoAlmacen): Promise<MovimientoAlmacen> {
    const { rows } = await ejecutar(
      clienteDeContexto(contexto),
      `INSERT INTO movimientos_almacen (id, sucursal_id, calzado_id, calzado_destino_id, usuario_id, tipo, cantidad,
                                        motivo, fecha, operacion_offline_uuid)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING ${COLUMNAS_MOVIMIENTO}`,
      [
        movimiento.id,
        movimiento.sucursal_id,
        movimiento.calzado_id,
        movimiento.calzado_destino_id,
        movimiento.usuario_id,
        movimiento.tipo,
        movimiento.cantidad,
        movimiento.motivo,
        movimiento.fecha,
        movimiento.operacion_offline_uuid,
      ],
    );
    return normalizarMovimientoAlmacen(rows[0]);
  }

  async buscarMovimientoPorId(movimientoId: string): Promise<MovimientoAlmacen | null> {
    const { rows } = await ejecutar(
      this.#lector(),
      `SELECT ${COLUMNAS_MOVIMIENTO} FROM movimientos_almacen WHERE id = $1`,
      [movimientoId],
    );
    return rows[0] ? normalizarMovimientoAlmacen(rows[0]) : null;
  }

  async listarMovimientos(
    filtros: FiltrosMovimientos,
    paginacion: Paginacion,
  ): Promise<ResultadoPaginado<MovimientoAlmacen>> {
    const condiciones = new Condiciones();
    if (filtros.alcance) condiciones.agregar(`sucursal_id = ${condiciones.parametro(filtros.alcance)}::uuid`);
    if (filtros.tipo) condiciones.agregar(`tipo = ${condiciones.parametro(filtros.tipo)}`);
    if (filtros.calzado_id) {
      // Un cambio de talla aparece tanto en el SKU que sale como en el que entra.
      const calzado = condiciones.parametro(filtros.calzado_id);
      condiciones.agregar(`(calzado_id = ${calzado}::uuid OR calzado_destino_id = ${calzado}::uuid)`);
    }
    if (filtros.rango) {
      condiciones.agregar(`fecha >= ${condiciones.parametro(filtros.rango.desde)}`);
      condiciones.agregar(`fecha <= ${condiciones.parametro(filtros.rango.hasta)}`);
    }
    const conteo = await ejecutar(
      this.#lector(),
      `SELECT count(*)::int AS total FROM movimientos_almacen ${condiciones.where}`,
      condiciones.valores,
    );
    const limite = condiciones.parametro(paginacion.por_pagina);
    const salto = condiciones.parametro(desplazamiento(paginacion));
    const { rows } = await ejecutar(
      this.#lector(),
      `SELECT ${COLUMNAS_MOVIMIENTO} FROM movimientos_almacen ${condiciones.where}
        ORDER BY fecha DESC, id
        LIMIT ${limite} OFFSET ${salto}`,
      condiciones.valores,
    );
    return { elementos: rows.map(normalizarMovimientoAlmacen), total: totalDe(conteo.rows) };
  }

  // ─────────────── Traspasos ───────────────

  async insertarTraspaso(contexto: ContextoTransaccional, traspaso: Traspaso): Promise<Traspaso> {
    const { rows } = await ejecutar(
      clienteDeContexto(contexto),
      `INSERT INTO traspasos (id, sucursal_origen_id, sucursal_destino_id, calzado_id, cantidad, solicitante_id,
                              estado, fecha_solicitud)
       VALUES ($1, $2, $3, $4, $5, $6, 'PENDIENTE', $7)
       RETURNING ${COLUMNAS_TRASPASO}`,
      [
        traspaso.id,
        traspaso.sucursal_origen_id,
        traspaso.sucursal_destino_id,
        traspaso.calzado_id,
        traspaso.cantidad,
        traspaso.solicitante_id,
        traspaso.fecha_solicitud,
      ],
    );
    return normalizarTraspaso(rows[0]);
  }

  async buscarTraspasoPorId(traspasoId: string): Promise<Traspaso | null> {
    const { rows } = await ejecutar(this.#lector(), `SELECT ${COLUMNAS_TRASPASO} FROM traspasos WHERE id = $1`, [
      traspasoId,
    ]);
    return rows[0] ? normalizarTraspaso(rows[0]) : null;
  }

  async buscarTraspasoParaActualizar(contexto: ContextoTransaccional, traspasoId: string): Promise<Traspaso | null> {
    const { rows } = await ejecutar(
      clienteDeContexto(contexto),
      `SELECT ${COLUMNAS_TRASPASO} FROM traspasos WHERE id = $1 FOR UPDATE`,
      [traspasoId],
    );
    return rows[0] ? normalizarTraspaso(rows[0]) : null;
  }

  async listarTraspasos(filtros: FiltrosTraspasos, paginacion: Paginacion): Promise<ResultadoPaginado<Traspaso>> {
    const condiciones = new Condiciones();
    if (filtros.alcance) {
      const sucursal = condiciones.parametro(filtros.alcance);
      condiciones.agregar(`(sucursal_origen_id = ${sucursal}::uuid OR sucursal_destino_id = ${sucursal}::uuid)`);
    }
    if (filtros.estado) condiciones.agregar(`estado = ${condiciones.parametro(filtros.estado)}`);
    const conteo = await ejecutar(
      this.#lector(),
      `SELECT count(*)::int AS total FROM traspasos ${condiciones.where}`,
      condiciones.valores,
    );
    const limite = condiciones.parametro(paginacion.por_pagina);
    const salto = condiciones.parametro(desplazamiento(paginacion));
    const { rows } = await ejecutar(
      this.#lector(),
      `SELECT ${COLUMNAS_TRASPASO} FROM traspasos ${condiciones.where}
        ORDER BY fecha_solicitud DESC, id
        LIMIT ${limite} OFFSET ${salto}`,
      condiciones.valores,
    );
    return { elementos: rows.map(normalizarTraspaso), total: totalDe(conteo.rows) };
  }

  async resolverTraspaso(
    contexto: ContextoTransaccional,
    traspasoId: string,
    resolucion: {
      estado: 'AUTORIZADO' | 'RECHAZADO';
      autorizador_id: string;
      fecha_resolucion: Date;
      motivo_rechazo: string | null;
    },
  ): Promise<Traspaso> {
    const { rows } = await ejecutar(
      clienteDeContexto(contexto),
      `UPDATE traspasos
          SET estado = $2, autorizador_id = $3, fecha_resolucion = $4, motivo_rechazo = $5
        WHERE id = $1 AND estado = 'PENDIENTE'
        RETURNING ${COLUMNAS_TRASPASO}`,
      [traspasoId, resolucion.estado, resolucion.autorizador_id, resolucion.fecha_resolucion, resolucion.motivo_rechazo],
    );
    if (!rows[0]) throw new ErrorConflictoNegocio('El traspaso ya fue resuelto por otra persona.');
    return normalizarTraspaso(rows[0]);
  }
}

export function crearPgRepositorioLogistica(consultor?: Consultor | Pool): RepositorioLogistica {
  return new PgRepositorioLogistica(consultor);
}
