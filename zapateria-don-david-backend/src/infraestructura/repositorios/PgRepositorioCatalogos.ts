/**
 * Repositorio PostgreSQL del territorio de catálogos (agente 05): sucursales, reglas
 * comerciales, empleados, clientes, inventario e historial de precios.
 *
 * - SQL explícito y parametrizado ($1, $2…): nunca se concatenan datos del usuario; los
 *   filtros dinámicos solo agregan fragmentos fijos y empujan su valor a la lista de parámetros.
 * - Las lecturas de `Empleado` NO seleccionan `password_hash`.
 * - Los montos se envían a PG como texto decimal exacto (centavos → "1299.50").
 * - Las violaciones de restricciones se traducen a errores de negocio (sin texto de PG).
 */
import type { Pool } from 'pg';
import {
  ErrorConflictoNegocio,
  ErrorRecursoNoEncontrado,
  ErrorValidacion,
  comoRegistro,
  leerArreglo,
  leerDinero,
  leerEntero,
  leerEnteroOpcional,
  leerTexto,
  leerTextoOpcional,
  normalizarApartado,
  normalizarCalzado,
  normalizarCliente,
  normalizarConfiguracionSucursal,
  normalizarEmpleado,
  normalizarHistorialPrecio,
  normalizarSucursal,
  type Calzado,
  type Centavos,
  type Cliente,
  type ConfiguracionSucursal,
  type Empleado,
  type ExistenciaSucursal,
  type HistorialPrecio,
  type Sucursal,
} from '../../dominio/index.js';
import type {
  AlcanceSucursal,
  CalzadoConExistencias,
  CambiosCliente,
  CambiosDescriptivosCalzado,
  CambiosEmpleado,
  CambiosPreciosCalzado,
  ClienteConApartados,
  ClienteConResumen,
  ContextoTransaccional,
  ExistenciaConApartados,
  FiltrosClientes,
  FiltrosEmpleados,
  FiltrosExistencias,
  FiltrosInventario,
  FiltrosSucursales,
  HistorialPrecioDetallado,
  Paginacion,
  RepositorioCatalogos,
  ResultadoPaginado,
  SucursalConResumen,
} from '../../aplicacion/puertos/index.js';
import { obtenerPool, type Consultor } from '../bd/conexion.js';
import { clienteDeContexto } from '../bd/transaccion.js';

// ─────────────────────────────── Columnas ───────────────────────────────

const COLUMNAS_SUCURSAL = 's.id, s.clave, s.nombre, s.domicilio, s.telefono, s.whatsapp, s.horario, s.activa, s.creado_en';
const COLUMNAS_CONFIGURACION = 'sucursal_id, pct_max_descuento, pct_anticipo_minimo, actualizado_por, actualizado_en';
const COLUMNAS_EMPLEADO = 'e.id, e.nombre_completo, e.correo, e.telefono, e.rol, e.sucursal_id, e.activo, e.creado_en';
const COLUMNAS_CLIENTE = 'c.id, c.nombre_completo, c.telefono, c.observaciones, c.creado_en';
const COLUMNAS_CALZADO = `c.id, c.marca, c.modelo, c.color, c.talla, c.costo_adquisicion, c.precio_publico,
  c.precio_minimo, c.precio_fijo, c.en_oferta, c.visible_catalogo, c.imagen_url, c.descripcion, c.activo,
  c.creado_en, c.actualizado_en`;
const COLUMNAS_APARTADO = `a.id, a.folio, a.cliente_id, a.sucursal_id, a.calzado_id, a.vendedor_id, a.precio_total,
  a.anticipo_minimo, a.total_abonado, a.saldo_restante, a.estado, a.fecha_creacion, a.fecha_limite,
  a.cancelado_en, a.motivo_cancelacion, a.operacion_offline_uuid`;

/**
 * Existencias del calzado `c`: la de la sucursal `$alcance`, el total y el desglose por tienda.
 * `marcador` es el número de parámetro que contiene el alcance (UUID o NULL).
 */
function columnasExistencias(marcador: number): string {
  return `
    (SELECT x.cantidad FROM existencias_sucursal x
      WHERE x.calzado_id = c.id AND x.sucursal_id = $${marcador}::uuid) AS existencia_sucursal,
    (SELECT COALESCE(sum(x.cantidad), 0)::int FROM existencias_sucursal x
      WHERE x.calzado_id = c.id) AS existencia_total,
    COALESCE((SELECT json_agg(json_build_object('sucursal_id', x.sucursal_id, 'sucursal_nombre', s.nombre,
                                                'cantidad', x.cantidad) ORDER BY s.nombre)
                FROM existencias_sucursal x JOIN sucursales s ON s.id = x.sucursal_id
               WHERE x.calzado_id = c.id), '[]'::json) AS existencias`;
}

// ─────────────────────────────── Utilidades ───────────────────────────────

/** Centavos enteros → texto decimal exacto para NUMERIC(10,2): 129950 → "1299.50". */
function centavosATexto(centavos: Centavos): string {
  const entero = Math.round(centavos);
  const signo = entero < 0 ? '-' : '';
  const absoluto = Math.abs(entero);
  return `${signo}${Math.trunc(absoluto / 100)}.${String(absoluto % 100).padStart(2, '0')}`;
}

/** Patrón `%texto%` para ILIKE con los comodines del usuario escapados. */
function patronContiene(texto: string): string {
  return `%${texto.trim().replace(/[\\%_]/g, (caracter) => `\\${caracter}`)}%`;
}

function desplazamiento(paginacion: Paginacion): number {
  return (paginacion.pagina - 1) * paginacion.por_pagina;
}

function totalDe(filas: readonly Record<string, unknown>[]): number {
  const primera = filas[0];
  return primera ? leerEntero(primera, 'total', 'Paginación') : 0;
}

/** Acumula condiciones `WHERE` con sus parámetros numerados. */
class Condiciones {
  readonly valores: unknown[] = [];
  readonly #fragmentos: string[] = [];

  /** Registra un valor y devuelve su marcador (`$n`). */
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

/** Restricciones únicas → 409 con el campo afectado. */
const CONFLICTOS_UNICOS: Readonly<Record<string, { campo: string; mensaje: string }>> = {
  uq_sucursales_clave: { campo: 'clave', mensaje: 'Ya existe una sucursal con esa clave.' },
  uq_sucursales_nombre: { campo: 'nombre', mensaje: 'Ya existe una sucursal con ese nombre.' },
  uq_empleados_correo: { campo: 'correo', mensaje: 'Este correo ya está registrado.' },
  uq_calzado_sku: { campo: 'talla', mensaje: 'Ya existe un calzado con esa marca, modelo, color y talla.' },
};

/** Restricciones CHECK con un mensaje de campo útil. */
const VALIDACIONES_CHECK: Readonly<Record<string, { campo: string; mensaje: string }>> = {
  ck_empleados_sucursal: { campo: 'sucursal_id', mensaje: 'Selecciona la sucursal asignada: es obligatoria para este rol.' },
  ck_calzado_minimo_publico: { campo: 'precio_minimo', mensaje: 'El precio mínimo no puede ser mayor que el precio al público.' },
  ck_historial_minimo_nuevo: { campo: 'precio_minimo', mensaje: 'El precio mínimo no puede ser mayor que el precio al público.' },
  ck_config_pct_descuento: { campo: 'pct_max_descuento', mensaje: 'El porcentaje máximo de rebaja debe estar entre 0 y 100.' },
  ck_config_pct_anticipo: { campo: 'pct_anticipo_minimo', mensaje: 'El anticipo mínimo debe ser mayor a 0 y menor o igual a 100.' },
};

function traducirErrorPg(error: unknown): never {
  if (esErrorPg(error)) {
    const restriccion = error.constraint ?? '';
    if (error.code === '23505') {
      const conflicto = CONFLICTOS_UNICOS[restriccion];
      if (conflicto) throw new ErrorConflictoNegocio(conflicto.mensaje, { [conflicto.campo]: [conflicto.mensaje] });
      throw new ErrorConflictoNegocio('El registro ya existe.');
    }
    if (error.code === '23503') {
      throw new ErrorValidacion('Uno de los registros relacionados no existe (sucursal, empleado o calzado).');
    }
    if (error.code === '23514') {
      const validacion = VALIDACIONES_CHECK[restriccion];
      if (validacion) throw new ErrorValidacion('Revisa los campos marcados.', { [validacion.campo]: [validacion.mensaje] });
      throw new ErrorValidacion('Los datos no cumplen las reglas del sistema.');
    }
    if (error.code === '22P02') {
      throw new ErrorValidacion('Uno de los identificadores no tiene un formato válido.');
    }
  }
  throw error;
}

/** Ejecuta la consulta y traduce las violaciones de restricciones. */
async function ejecutar(consultor: Consultor, texto: string, valores: readonly unknown[]) {
  try {
    return await consultor.query(texto, valores as unknown[]);
  } catch (error) {
    return traducirErrorPg(error);
  }
}

// ─────────────────────────────── Normalizadores de filas ───────────────────────────────

function normalizarSucursalConResumen(fila: unknown): SucursalConResumen {
  const r = comoRegistro(fila, 'SucursalConResumen');
  return {
    ...normalizarSucursal(r),
    personal_activo: leerEntero(r, 'personal_activo', 'SucursalConResumen'),
    pares_en_stock: leerEntero(r, 'pares_en_stock', 'SucursalConResumen'),
  };
}

function normalizarClienteConResumen(fila: unknown): ClienteConResumen {
  const r = comoRegistro(fila, 'ClienteConResumen');
  return {
    ...normalizarCliente(r),
    apartados_vigentes: leerEntero(r, 'apartados_vigentes', 'ClienteConResumen'),
    saldo_pendiente_total: leerDinero(r, 'saldo_pendiente_total', 'ClienteConResumen'),
  };
}

function normalizarExistenciaDesglose(valor: unknown): CalzadoConExistencias['existencias'][number] {
  const r = comoRegistro(valor, 'ExistenciaSucursal');
  return {
    sucursal_id: leerTexto(r, 'sucursal_id', 'ExistenciaSucursal'),
    sucursal_nombre: leerTexto(r, 'sucursal_nombre', 'ExistenciaSucursal'),
    cantidad: leerEntero(r, 'cantidad', 'ExistenciaSucursal'),
  };
}

function normalizarCalzadoConExistencias(fila: unknown): CalzadoConExistencias {
  const r = comoRegistro(fila, 'CalzadoConExistencias');
  return {
    ...normalizarCalzado(r),
    existencia_sucursal: leerEnteroOpcional(r, 'existencia_sucursal', 'CalzadoConExistencias'),
    existencia_total: leerEntero(r, 'existencia_total', 'CalzadoConExistencias'),
    existencias: leerArreglo(r, 'existencias', 'CalzadoConExistencias', normalizarExistenciaDesglose),
  };
}

function normalizarHistorialDetallado(fila: unknown): HistorialPrecioDetallado {
  const r = comoRegistro(fila, 'HistorialPrecio');
  return {
    ...normalizarHistorialPrecio(r),
    usuario_nombre: leerTexto(r, 'usuario_nombre', 'HistorialPrecio'),
    sucursal_nombre: leerTextoOpcional(r, 'sucursal_nombre', 'HistorialPrecio'),
  };
}

function primeraFila<T>(filas: readonly unknown[], normalizar: (fila: unknown) => T, mensaje404: string): T {
  const fila = filas[0];
  if (fila === undefined) throw new ErrorRecursoNoEncontrado(mensaje404);
  return normalizar(fila);
}

// ─────────────────────────────── Repositorio ───────────────────────────────

export class PgRepositorioCatalogos implements RepositorioCatalogos {
  readonly #consultor: Consultor | null;

  /** `consultor` opcional para pruebas; por omisión, el pool compartido (perezoso). */
  constructor(consultor?: Consultor | Pool) {
    this.#consultor = consultor ?? null;
  }

  #lector(): Consultor {
    return this.#consultor ?? obtenerPool();
  }

  // ─────────────── Sucursales ───────────────

  #condicionesSucursal(filtros: FiltrosSucursales): Condiciones {
    const condiciones = new Condiciones();
    if (filtros.sucursal_id) condiciones.agregar(`s.id = ${condiciones.parametro(filtros.sucursal_id)}::uuid`);
    if (filtros.solo_activas) condiciones.agregar('s.activa');
    return condiciones;
  }

  async listarSucursales(filtros: FiltrosSucursales): Promise<Sucursal[]> {
    const condiciones = this.#condicionesSucursal(filtros);
    const { rows } = await ejecutar(
      this.#lector(),
      `SELECT ${COLUMNAS_SUCURSAL} FROM sucursales s ${condiciones.where} ORDER BY s.nombre`,
      condiciones.valores,
    );
    return rows.map(normalizarSucursal);
  }

  async listarSucursalesConResumen(filtros: FiltrosSucursales): Promise<SucursalConResumen[]> {
    const condiciones = this.#condicionesSucursal(filtros);
    const { rows } = await ejecutar(
      this.#lector(),
      `SELECT ${COLUMNAS_SUCURSAL},
              (SELECT count(*)::int FROM empleados e WHERE e.sucursal_id = s.id AND e.activo) AS personal_activo,
              (SELECT COALESCE(sum(x.cantidad), 0)::int FROM existencias_sucursal x
                WHERE x.sucursal_id = s.id) AS pares_en_stock
         FROM sucursales s ${condiciones.where}
        ORDER BY s.nombre`,
      condiciones.valores,
    );
    return rows.map(normalizarSucursalConResumen);
  }

  async buscarSucursalPorId(sucursalId: string): Promise<Sucursal | null> {
    const { rows } = await ejecutar(this.#lector(), `SELECT ${COLUMNAS_SUCURSAL} FROM sucursales s WHERE s.id = $1`, [
      sucursalId,
    ]);
    return rows[0] ? normalizarSucursal(rows[0]) : null;
  }

  async existeClaveSucursal(clave: string, excluirId?: string): Promise<boolean> {
    const { rows } = await ejecutar(
      this.#lector(),
      `SELECT EXISTS (SELECT 1 FROM sucursales WHERE clave = upper(btrim($1))
                        AND ($2::uuid IS NULL OR id <> $2::uuid)) AS existe`,
      [clave, excluirId ?? null],
    );
    return rows[0]?.['existe'] === true;
  }

  async existeNombreSucursal(nombre: string, excluirId?: string): Promise<boolean> {
    const { rows } = await ejecutar(
      this.#lector(),
      `SELECT EXISTS (SELECT 1 FROM sucursales WHERE lower(nombre) = lower(btrim($1))
                        AND ($2::uuid IS NULL OR id <> $2::uuid)) AS existe`,
      [nombre, excluirId ?? null],
    );
    return rows[0]?.['existe'] === true;
  }

  async crearSucursal(
    contexto: ContextoTransaccional,
    sucursal: Sucursal,
    configuracion: ConfiguracionSucursal,
  ): Promise<Sucursal> {
    const cliente = clienteDeContexto(contexto);
    const { rows } = await ejecutar(
      cliente,
      `INSERT INTO sucursales AS s (id, clave, nombre, domicilio, telefono, whatsapp, horario, activa, creado_en)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING ${COLUMNAS_SUCURSAL}`,
      [
        sucursal.id,
        sucursal.clave,
        sucursal.nombre,
        sucursal.domicilio,
        sucursal.telefono,
        sucursal.whatsapp,
        sucursal.horario,
        sucursal.activa,
        sucursal.creado_en,
      ],
    );
    await this.guardarConfiguracion(contexto, configuracion);
    // Cada SKU del catálogo maestro arranca con 0 pares en la nueva tienda.
    await ejecutar(
      cliente,
      `INSERT INTO existencias_sucursal (sucursal_id, calzado_id, cantidad)
       SELECT $1, c.id, 0 FROM calzado c
       ON CONFLICT ON CONSTRAINT uq_existencias_sucursal_sku DO NOTHING`,
      [sucursal.id],
    );
    return primeraFila(rows, normalizarSucursal, 'La sucursal no existe.');
  }

  async actualizarSucursal(contexto: ContextoTransaccional, sucursal: Sucursal): Promise<Sucursal> {
    const { rows } = await ejecutar(
      clienteDeContexto(contexto),
      `UPDATE sucursales AS s
          SET clave = $2, nombre = $3, domicilio = $4, telefono = $5, whatsapp = $6, horario = $7, activa = $8
        WHERE s.id = $1
       RETURNING ${COLUMNAS_SUCURSAL}`,
      [
        sucursal.id,
        sucursal.clave,
        sucursal.nombre,
        sucursal.domicilio,
        sucursal.telefono,
        sucursal.whatsapp,
        sucursal.horario,
        sucursal.activa,
      ],
    );
    return primeraFila(rows, normalizarSucursal, 'La sucursal no existe.');
  }

  // ─────────────── Configuración comercial ───────────────

  async obtenerConfiguracion(sucursalId: string): Promise<ConfiguracionSucursal | null> {
    const { rows } = await ejecutar(
      this.#lector(),
      `SELECT ${COLUMNAS_CONFIGURACION} FROM configuracion_sucursal WHERE sucursal_id = $1`,
      [sucursalId],
    );
    return rows[0] ? normalizarConfiguracionSucursal(rows[0]) : null;
  }

  async guardarConfiguracion(
    contexto: ContextoTransaccional,
    configuracion: ConfiguracionSucursal,
  ): Promise<ConfiguracionSucursal> {
    const { rows } = await ejecutar(
      clienteDeContexto(contexto),
      `INSERT INTO configuracion_sucursal (${COLUMNAS_CONFIGURACION})
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (sucursal_id) DO UPDATE
          SET pct_max_descuento = EXCLUDED.pct_max_descuento,
              pct_anticipo_minimo = EXCLUDED.pct_anticipo_minimo,
              actualizado_por = EXCLUDED.actualizado_por
       RETURNING ${COLUMNAS_CONFIGURACION}`,
      [
        configuracion.sucursal_id,
        configuracion.pct_max_descuento,
        configuracion.pct_anticipo_minimo,
        configuracion.actualizado_por,
        configuracion.actualizado_en,
      ],
    );
    return primeraFila(rows, normalizarConfiguracionSucursal, 'La sucursal no existe.');
  }

  // ─────────────── Empleados ───────────────

  async listarEmpleados(filtros: FiltrosEmpleados, paginacion: Paginacion): Promise<ResultadoPaginado<Empleado>> {
    const condiciones = new Condiciones();
    if (filtros.alcance) condiciones.agregar(`e.sucursal_id = ${condiciones.parametro(filtros.alcance)}::uuid`);
    if (filtros.rol) condiciones.agregar(`e.rol = ${condiciones.parametro(filtros.rol)}`);
    if (filtros.activo !== undefined) condiciones.agregar(`e.activo = ${condiciones.parametro(filtros.activo)}`);
    if (filtros.busqueda?.trim()) {
      const patron = condiciones.parametro(patronContiene(filtros.busqueda));
      condiciones.agregar(`(e.nombre_completo ILIKE ${patron} ESCAPE '\\' OR e.correo ILIKE ${patron} ESCAPE '\\')`);
    }
    const limite = condiciones.parametro(paginacion.por_pagina);
    const salto = condiciones.parametro(desplazamiento(paginacion));
    const { rows } = await ejecutar(
      this.#lector(),
      `SELECT ${COLUMNAS_EMPLEADO}, count(*) OVER ()::int AS total
         FROM empleados e ${condiciones.where}
        ORDER BY e.nombre_completo, e.id
        LIMIT ${limite} OFFSET ${salto}`,
      condiciones.valores,
    );
    return { elementos: rows.map(normalizarEmpleado), total: totalDe(rows) };
  }

  async buscarEmpleadoPorId(empleadoId: string): Promise<Empleado | null> {
    const { rows } = await ejecutar(this.#lector(), `SELECT ${COLUMNAS_EMPLEADO} FROM empleados e WHERE e.id = $1`, [
      empleadoId,
    ]);
    return rows[0] ? normalizarEmpleado(rows[0]) : null;
  }

  async actualizarEmpleado(
    contexto: ContextoTransaccional,
    empleadoId: string,
    cambios: CambiosEmpleado,
  ): Promise<Empleado> {
    const { rows } = await ejecutar(
      clienteDeContexto(contexto),
      `UPDATE empleados AS e
          SET nombre_completo = $2, correo = $3, telefono = $4, rol = $5, sucursal_id = $6
        WHERE e.id = $1
       RETURNING ${COLUMNAS_EMPLEADO}`,
      [empleadoId, cambios.nombre_completo, cambios.correo, cambios.telefono, cambios.rol, cambios.sucursal_id],
    );
    return primeraFila(rows, normalizarEmpleado, 'El empleado no existe.');
  }

  async cambiarEstadoEmpleado(contexto: ContextoTransaccional, empleadoId: string, activo: boolean): Promise<Empleado> {
    const { rows } = await ejecutar(
      clienteDeContexto(contexto),
      `UPDATE empleados AS e SET activo = $2 WHERE e.id = $1 RETURNING ${COLUMNAS_EMPLEADO}`,
      [empleadoId, activo],
    );
    return primeraFila(rows, normalizarEmpleado, 'El empleado no existe.');
  }

  // ─────────────── Clientes ───────────────

  async listarClientes(
    filtros: FiltrosClientes,
    paginacion: Paginacion,
  ): Promise<ResultadoPaginado<ClienteConResumen>> {
    const condiciones = new Condiciones();
    const alcance = condiciones.parametro(filtros.alcance ?? null);
    const busqueda = filtros.busqueda?.trim();
    if (busqueda) {
      const nombre = condiciones.parametro(patronContiene(busqueda));
      const digitos = busqueda.replace(/\D/g, '');
      if (digitos.length > 0) {
        const telefono = condiciones.parametro(`%${digitos}%`);
        condiciones.agregar(`(c.nombre_completo ILIKE ${nombre} ESCAPE '\\' OR c.telefono LIKE ${telefono})`);
      } else {
        condiciones.agregar(`c.nombre_completo ILIKE ${nombre} ESCAPE '\\'`);
      }
    }
    const limite = condiciones.parametro(paginacion.por_pagina);
    const salto = condiciones.parametro(desplazamiento(paginacion));
    const { rows } = await ejecutar(
      this.#lector(),
      `SELECT ${COLUMNAS_CLIENTE},
              resumen.apartados_vigentes, resumen.saldo_pendiente_total,
              count(*) OVER ()::int AS total
         FROM clientes c
         CROSS JOIN LATERAL (
           SELECT count(*)::int AS apartados_vigentes,
                  COALESCE(sum(a.saldo_restante), 0)::numeric(12,2)::text AS saldo_pendiente_total
             FROM apartados a
            WHERE a.cliente_id = c.id AND a.estado = 'VIGENTE'
              AND (${alcance}::uuid IS NULL OR a.sucursal_id = ${alcance}::uuid)
         ) AS resumen
         ${condiciones.where}
        ORDER BY c.nombre_completo, c.id
        LIMIT ${limite} OFFSET ${salto}`,
      condiciones.valores,
    );
    return { elementos: rows.map(normalizarClienteConResumen), total: totalDe(rows) };
  }

  async buscarClientePorId(clienteId: string): Promise<Cliente | null> {
    const { rows } = await ejecutar(this.#lector(), `SELECT ${COLUMNAS_CLIENTE} FROM clientes c WHERE c.id = $1`, [
      clienteId,
    ]);
    return rows[0] ? normalizarCliente(rows[0]) : null;
  }

  async buscarClienteConApartados(clienteId: string, alcance: AlcanceSucursal): Promise<ClienteConApartados | null> {
    const cliente = await this.buscarClientePorId(clienteId);
    if (!cliente) return null;
    const { rows } = await ejecutar(
      this.#lector(),
      `SELECT ${COLUMNAS_APARTADO},
              COALESCE((SELECT json_agg(json_build_object(
                          'id', b.id, 'apartado_id', b.apartado_id, 'monto', b.monto::text,
                          'metodo_pago', b.metodo_pago, 'usuario_id', b.usuario_id, 'fecha', b.fecha,
                          'operacion_offline_uuid', b.operacion_offline_uuid) ORDER BY b.fecha)
                          FROM abonos_apartado b WHERE b.apartado_id = a.id), '[]'::json) AS abonos
         FROM apartados a
        WHERE a.cliente_id = $1 AND ($2::uuid IS NULL OR a.sucursal_id = $2::uuid)
        ORDER BY a.fecha_creacion DESC`,
      [clienteId, alcance],
    );
    const apartados = rows.map(normalizarApartado);
    const saldo = apartados
      .filter((apartado) => apartado.estado === 'VIGENTE')
      .reduce((suma, apartado) => suma + apartado.saldo_restante, 0);
    return { ...cliente, apartados, saldo_pendiente_total: saldo };
  }

  async crearCliente(contexto: ContextoTransaccional, cliente: Cliente): Promise<Cliente> {
    const { rows } = await ejecutar(
      clienteDeContexto(contexto),
      `INSERT INTO clientes AS c (id, nombre_completo, telefono, observaciones, creado_en)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING ${COLUMNAS_CLIENTE}`,
      [cliente.id, cliente.nombre_completo, cliente.telefono, cliente.observaciones, cliente.creado_en],
    );
    return primeraFila(rows, normalizarCliente, 'El cliente no existe.');
  }

  async actualizarCliente(contexto: ContextoTransaccional, clienteId: string, cambios: CambiosCliente): Promise<Cliente> {
    const { rows } = await ejecutar(
      clienteDeContexto(contexto),
      `UPDATE clientes AS c SET nombre_completo = $2, telefono = $3, observaciones = $4
        WHERE c.id = $1
       RETURNING ${COLUMNAS_CLIENTE}`,
      [clienteId, cambios.nombre_completo, cambios.telefono, cambios.observaciones],
    );
    return primeraFila(rows, normalizarCliente, 'El cliente no existe.');
  }

  // ─────────────── Inventario ───────────────

  async listarInventario(
    filtros: FiltrosInventario,
    paginacion: Paginacion,
  ): Promise<ResultadoPaginado<CalzadoConExistencias>> {
    const condiciones = new Condiciones();
    const alcance = condiciones.parametro(filtros.alcance);
    for (const campo of ['marca', 'modelo', 'color'] as const) {
      const valor = filtros[campo]?.trim();
      if (valor) condiciones.agregar(`c.${campo} ILIKE ${condiciones.parametro(patronContiene(valor))} ESCAPE '\\'`);
    }
    if (filtros.talla !== undefined) condiciones.agregar(`c.talla = ${condiciones.parametro(filtros.talla)}`);
    if (filtros.activo !== undefined) condiciones.agregar(`c.activo = ${condiciones.parametro(filtros.activo)}`);
    if (filtros.visible_catalogo !== undefined) {
      condiciones.agregar(`c.visible_catalogo = ${condiciones.parametro(filtros.visible_catalogo)}`);
    }
    if (filtros.busqueda?.trim()) {
      const patron = condiciones.parametro(patronContiene(filtros.busqueda));
      condiciones.agregar(
        `(c.marca ILIKE ${patron} ESCAPE '\\' OR c.modelo ILIKE ${patron} ESCAPE '\\'
          OR c.color ILIKE ${patron} ESCAPE '\\' OR c.descripcion ILIKE ${patron} ESCAPE '\\')`,
      );
    }
    if (filtros.con_stock !== undefined) {
      const hayStock = `EXISTS (SELECT 1 FROM existencias_sucursal x WHERE x.calzado_id = c.id AND x.cantidad > 0
                          AND (${alcance}::uuid IS NULL OR x.sucursal_id = ${alcance}::uuid))`;
      condiciones.agregar(filtros.con_stock ? hayStock : `NOT ${hayStock}`);
    }
    const limite = condiciones.parametro(paginacion.por_pagina);
    const salto = condiciones.parametro(desplazamiento(paginacion));
    const { rows } = await ejecutar(
      this.#lector(),
      `SELECT ${COLUMNAS_CALZADO}, ${columnasExistencias(1)}, count(*) OVER ()::int AS total
         FROM calzado c ${condiciones.where}
        ORDER BY c.marca, c.modelo, c.color, c.talla, c.id
        LIMIT ${limite} OFFSET ${salto}`,
      condiciones.valores,
    );
    return { elementos: rows.map(normalizarCalzadoConExistencias), total: totalDe(rows) };
  }

  async #buscarConExistencias(
    consultor: Consultor,
    calzadoId: string,
    alcance: AlcanceSucursal,
  ): Promise<CalzadoConExistencias | null> {
    const { rows } = await ejecutar(
      consultor,
      `SELECT ${COLUMNAS_CALZADO}, ${columnasExistencias(2)} FROM calzado c WHERE c.id = $1`,
      [calzadoId, alcance],
    );
    return rows[0] ? normalizarCalzadoConExistencias(rows[0]) : null;
  }

  buscarCalzadoPorId(calzadoId: string, alcance: AlcanceSucursal = null): Promise<CalzadoConExistencias | null> {
    return this.#buscarConExistencias(this.#lector(), calzadoId, alcance);
  }

  async listarExistencias(filtros: FiltrosExistencias): Promise<ExistenciaConApartados[]> {
    const condiciones = new Condiciones();
    if (filtros.alcance) condiciones.agregar(`x.sucursal_id = ${condiciones.parametro(filtros.alcance)}::uuid`);
    if (filtros.calzado_id) condiciones.agregar(`x.calzado_id = ${condiciones.parametro(filtros.calzado_id)}::uuid`);
    if (filtros.solo_calzado_activo) condiciones.agregar('c.activo');
    // Cada apartado reserva una unidad (UNIDADES_POR_APARTADO) que ya salió de `cantidad`.
    const { rows } = await ejecutar(
      this.#lector(),
      `SELECT x.id, x.sucursal_id, x.calzado_id, x.cantidad,
              (SELECT count(*)::int FROM apartados a
                WHERE a.sucursal_id = x.sucursal_id AND a.calzado_id = x.calzado_id
                  AND a.estado = 'VIGENTE') AS cantidad_apartada
         FROM existencias_sucursal x
         JOIN calzado c ON c.id = x.calzado_id
         ${condiciones.where}
        ORDER BY x.sucursal_id, c.marca, c.modelo, c.color, c.talla, x.id`,
      condiciones.valores,
    );
    return rows.map((fila) => {
      const r = comoRegistro(fila, 'ExistenciaSucursal');
      return {
        id: leerTexto(r, 'id', 'ExistenciaSucursal'),
        sucursal_id: leerTexto(r, 'sucursal_id', 'ExistenciaSucursal'),
        calzado_id: leerTexto(r, 'calzado_id', 'ExistenciaSucursal'),
        cantidad: leerEntero(r, 'cantidad', 'ExistenciaSucursal'),
        cantidad_apartada: leerEntero(r, 'cantidad_apartada', 'ExistenciaSucursal'),
      };
    });
  }

  async bloquearCalzado(contexto: ContextoTransaccional, calzadoId: string): Promise<Calzado | null> {
    const { rows } = await ejecutar(
      clienteDeContexto(contexto),
      `SELECT ${COLUMNAS_CALZADO} FROM calzado c WHERE c.id = $1 FOR UPDATE`,
      [calzadoId],
    );
    return rows[0] ? normalizarCalzado(rows[0]) : null;
  }

  async existeCombinacionCalzado(
    combinacion: Pick<Calzado, 'marca' | 'modelo' | 'color' | 'talla'>,
    excluirId?: string,
  ): Promise<boolean> {
    const { rows } = await ejecutar(
      this.#lector(),
      `SELECT EXISTS (
         SELECT 1 FROM calzado
          WHERE lower(marca) = lower(btrim($1)) AND lower(modelo) = lower(btrim($2))
            AND lower(color) = lower(btrim($3)) AND talla = $4
            AND ($5::uuid IS NULL OR id <> $5::uuid)) AS existe`,
      [combinacion.marca, combinacion.modelo, combinacion.color, combinacion.talla, excluirId ?? null],
    );
    return rows[0]?.['existe'] === true;
  }

  async crearCalzado(
    contexto: ContextoTransaccional,
    calzado: Calzado,
    existenciasIniciales: Pick<ExistenciaSucursal, 'id' | 'sucursal_id' | 'cantidad'>[],
  ): Promise<CalzadoConExistencias> {
    const cliente = clienteDeContexto(contexto);
    await ejecutar(
      cliente,
      `INSERT INTO calzado (id, marca, modelo, color, talla, costo_adquisicion, precio_publico, precio_minimo,
                            precio_fijo, en_oferta, visible_catalogo, imagen_url, descripcion, activo,
                            creado_en, actualizado_en)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)`,
      [
        calzado.id,
        calzado.marca,
        calzado.modelo,
        calzado.color,
        calzado.talla,
        centavosATexto(calzado.costo_adquisicion),
        centavosATexto(calzado.precio_publico),
        centavosATexto(calzado.precio_minimo),
        calzado.precio_fijo,
        calzado.en_oferta,
        calzado.visible_catalogo,
        calzado.imagen_url,
        calzado.descripcion,
        calzado.activo,
        calzado.creado_en,
        calzado.actualizado_en,
      ],
    );
    if (existenciasIniciales.length > 0) {
      await ejecutar(
        cliente,
        `INSERT INTO existencias_sucursal (id, sucursal_id, calzado_id, cantidad)
         SELECT e.id, e.sucursal_id, $1, e.cantidad
           FROM unnest($2::uuid[], $3::uuid[], $4::int[]) AS e (id, sucursal_id, cantidad)`,
        [
          calzado.id,
          existenciasIniciales.map((existencia) => existencia.id),
          existenciasIniciales.map((existencia) => existencia.sucursal_id),
          existenciasIniciales.map((existencia) => existencia.cantidad),
        ],
      );
    }
    const creado = await this.#buscarConExistencias(cliente, calzado.id, null);
    if (!creado) throw new ErrorRecursoNoEncontrado('El calzado no existe.');
    return creado;
  }

  async actualizarDatosCalzado(
    contexto: ContextoTransaccional,
    calzadoId: string,
    cambios: CambiosDescriptivosCalzado,
  ): Promise<Calzado> {
    const { rows } = await ejecutar(
      clienteDeContexto(contexto),
      `UPDATE calzado AS c
          SET marca = $2, modelo = $3, color = $4, talla = $5, descripcion = $6, imagen_url = $7,
              visible_catalogo = $8
        WHERE c.id = $1
       RETURNING ${COLUMNAS_CALZADO}`,
      [
        calzadoId,
        cambios.marca,
        cambios.modelo,
        cambios.color,
        cambios.talla,
        cambios.descripcion,
        cambios.imagen_url,
        cambios.visible_catalogo,
      ],
    );
    return primeraFila(rows, normalizarCalzado, 'El calzado no existe.');
  }

  async cambiarEstadoCalzado(contexto: ContextoTransaccional, calzadoId: string, activo: boolean): Promise<Calzado> {
    const { rows } = await ejecutar(
      clienteDeContexto(contexto),
      `UPDATE calzado AS c SET activo = $2 WHERE c.id = $1 RETURNING ${COLUMNAS_CALZADO}`,
      [calzadoId, activo],
    );
    return primeraFila(rows, normalizarCalzado, 'El calzado no existe.');
  }

  async cambiarVisibilidadCalzado(
    contexto: ContextoTransaccional,
    calzadoId: string,
    visible: boolean,
  ): Promise<Calzado> {
    const { rows } = await ejecutar(
      clienteDeContexto(contexto),
      `UPDATE calzado AS c SET visible_catalogo = $2 WHERE c.id = $1 RETURNING ${COLUMNAS_CALZADO}`,
      [calzadoId, visible],
    );
    return primeraFila(rows, normalizarCalzado, 'El calzado no existe.');
  }

  async actualizarPreciosCalzado(
    contexto: ContextoTransaccional,
    calzadoId: string,
    precios: CambiosPreciosCalzado,
    historial: HistorialPrecio,
  ): Promise<Calzado> {
    const cliente = clienteDeContexto(contexto);
    const { rows } = await ejecutar(
      cliente,
      `UPDATE calzado AS c
          SET costo_adquisicion = $2, precio_publico = $3, precio_minimo = $4, precio_fijo = $5, en_oferta = $6
        WHERE c.id = $1
       RETURNING ${COLUMNAS_CALZADO}`,
      [
        calzadoId,
        centavosATexto(precios.costo_adquisicion),
        centavosATexto(precios.precio_publico),
        centavosATexto(precios.precio_minimo),
        precios.precio_fijo,
        precios.en_oferta,
      ],
    );
    const actualizado = primeraFila(rows, normalizarCalzado, 'El calzado no existe.');
    // Misma transacción: si la bitácora falla, el cambio de precio se revierte.
    await ejecutar(
      cliente,
      `INSERT INTO historial_precios (id, calzado_id, usuario_id, sucursal_id, precio_anterior, precio_nuevo,
                                      precio_minimo_anterior, precio_minimo_nuevo, motivo, fecha)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        historial.id,
        historial.calzado_id,
        historial.usuario_id,
        historial.sucursal_id,
        centavosATexto(historial.precio_anterior),
        centavosATexto(historial.precio_nuevo),
        historial.precio_minimo_anterior === null ? null : centavosATexto(historial.precio_minimo_anterior),
        centavosATexto(historial.precio_minimo_nuevo),
        historial.motivo,
        historial.fecha,
      ],
    );
    return actualizado;
  }

  async listarHistorialPrecios(
    calzadoId: string,
    paginacion: Paginacion,
  ): Promise<ResultadoPaginado<HistorialPrecioDetallado>> {
    const { rows } = await ejecutar(
      this.#lector(),
      `SELECT h.id, h.calzado_id, h.usuario_id, h.sucursal_id, h.precio_anterior, h.precio_nuevo,
              h.precio_minimo_anterior, h.precio_minimo_nuevo, h.motivo, h.fecha,
              e.nombre_completo AS usuario_nombre, s.nombre AS sucursal_nombre,
              count(*) OVER ()::int AS total
         FROM historial_precios h
         JOIN empleados e ON e.id = h.usuario_id
         LEFT JOIN sucursales s ON s.id = h.sucursal_id
        WHERE h.calzado_id = $1
        ORDER BY h.fecha DESC, h.id
        LIMIT $2 OFFSET $3`,
      [calzadoId, paginacion.por_pagina, desplazamiento(paginacion)],
    );
    return { elementos: rows.map(normalizarHistorialDetallado), total: totalDe(rows) };
  }
}

/** Fábrica para `FabricasInfraestructura.repositorios.catalogos`. */
export function crearPgRepositorioCatalogos(consultor?: Consultor | Pool): RepositorioCatalogos {
  return new PgRepositorioCatalogos(consultor);
}
