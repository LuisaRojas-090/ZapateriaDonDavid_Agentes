/**
 * Repositorio PostgreSQL del panel, el corte de caja y los informes tabulares (agente 08).
 *
 * Día de negocio: todos los filtros por día se traducen a un intervalo semiabierto de
 * instantes `[inicio, fin)` calculado en America/Mexico_City:
 *   inicio = ('AAAA-MM-DD'::date)::timestamp AT TIME ZONE 'America/Mexico_City'
 *   fin    = ('AAAA-MM-DD'::date + 1)::timestamp AT TIME ZONE 'America/Mexico_City'
 * Así las columnas `fecha` / `devuelta_en` se comparan directamente y se aprovechan los
 * índices `ix_ventas_sucursal_fecha`, `ix_ventas_devueltas` e `ix_abonos_fecha`.
 *
 * Los montos se suman en NUMERIC dentro de PostgreSQL y se leen como texto: `leerDinero`
 * los convierte a centavos sin pasar por coma flotante (el corte cuadra al centavo).
 */
import type { Pool } from 'pg';
import {
  ErrorConflictoNegocio,
  ErrorValidacion,
  ZONA_HORARIA_NEGOCIO,
  comoRegistro,
  leerDinero,
  leerEntero,
  leerFechaCalendario,
  leerFechaOpcional,
  leerNumero,
  leerTexto,
  normalizarCorteCaja,
  type CorteCaja,
  type FechaCalendario,
  type Registro,
} from '../../dominio/index.js';
import type {
  AlcanceSucursal,
  ContextoTransaccional,
  FilaRotacionInventario,
  FilaVentasPeriodo,
  FilaVentasProducto,
  FilaVentasVendedor,
  FiltrosInforme,
  FiltrosRotacion,
  ImportesPorMetodo,
  MovimientosCajaSucursal,
  Paginacion,
  RepositorioReportes,
  ResultadoPaginado,
  ResumenDashboard,
} from '../../aplicacion/puertos/index.js';
import { obtenerPool, type Consultor } from '../bd/conexion.js';
import { clienteDeContexto } from '../bd/transaccion.js';

const ZONA = `'${ZONA_HORARIA_NEGOCIO}'`;

/** Intervalo `[inicio, fin)` de los días de negocio `$desde` a `$hasta` (inclusivos). */
function cteLimites(desde: string, hasta: string): string {
  return `limites AS (
    SELECT (${desde}::date)::timestamp AT TIME ZONE ${ZONA} AS inicio,
           (${hasta}::date + 1)::timestamp AT TIME ZONE ${ZONA} AS fin
  )`;
}

const COLUMNAS_CORTE = `id, sucursal_id, usuario_id, fecha_corte, total_efectivo, total_transferencia, total_terminal,
  total_abonos, total_devoluciones, total_neto, numero_ventas, cerrado_en`;

/** Suma de una columna NUMERIC por método de pago (0 si no hay filas). */
function sumasPorMetodo(columna: string, prefijo: string): string {
  return `COALESCE(SUM(${columna}) FILTER (WHERE metodo_pago = 'EFECTIVO'), 0)         AS ${prefijo}_efectivo,
          COALESCE(SUM(${columna}) FILTER (WHERE metodo_pago = 'TRANSFERENCIA'), 0)    AS ${prefijo}_transferencia,
          COALESCE(SUM(${columna}) FILTER (WHERE metodo_pago = 'TERMINAL_EXTERNA'), 0) AS ${prefijo}_terminal`;
}

// ─────────────────────────────── Utilidades ───────────────────────────────

function desplazamiento(paginacion: Paginacion): number {
  return (paginacion.pagina - 1) * paginacion.por_pagina;
}

/** `COUNT(*) OVER ()` viaja en cada fila como `total_filas`. */
function totalDe(filas: readonly Record<string, unknown>[]): number {
  const primera = filas[0];
  return primera ? leerEntero(primera, 'total_filas', 'Paginación') : 0;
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
    if (error.code === '23505' && error.constraint === 'uq_cortes_sucursal_dia') {
      throw new ErrorConflictoNegocio('El corte de caja de esta sucursal para ese día ya fue cerrado.');
    }
    if (error.code === '23503') {
      throw new ErrorValidacion('La sucursal o el empleado del corte no existen.');
    }
    if (error.code === '23514') {
      throw new ErrorValidacion('Los totales del corte no cumplen las reglas del sistema.');
    }
    if (error.code === '22P02' || error.code === '22008' || error.code === '22007') {
      throw new ErrorValidacion('Uno de los filtros no tiene un formato válido.');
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

function leerImportes(r: Registro, prefijo: string, entidad: string): ImportesPorMetodo {
  return {
    efectivo: leerDinero(r, `${prefijo}_efectivo`, entidad),
    transferencia: leerDinero(r, `${prefijo}_transferencia`, entidad),
    terminal: leerDinero(r, `${prefijo}_terminal`, entidad),
  };
}

// ─────────────────────────────── Repositorio ───────────────────────────────

export class PgRepositorioReportes implements RepositorioReportes {
  readonly #consultor: Consultor | null;

  constructor(consultor?: Consultor | Pool) {
    this.#consultor = consultor ?? null;
  }

  #lector(): Consultor {
    return this.#consultor ?? obtenerPool();
  }

  // ─────────────── Panel principal ───────────────

  async resumenDashboard(alcance: AlcanceSucursal, dia: FechaCalendario): Promise<ResumenDashboard> {
    const { rows } = await ejecutar(
      this.#lector(),
      `WITH ${cteLimites('$1', '$1')},
       ventas_dia AS (
         SELECT COUNT(*) AS ventas_del_dia, COALESCE(SUM(v.total), 0) AS importe_ventas_del_dia
           FROM ventas v CROSS JOIN limites l
          WHERE v.estado = 'COMPLETADA' AND v.fecha >= l.inicio AND v.fecha < l.fin
            AND ($2::uuid IS NULL OR v.sucursal_id = $2::uuid)
       )
       SELECT vd.ventas_del_dia, vd.importe_ventas_del_dia,
              (SELECT COUNT(*) FROM apartados a
                WHERE a.estado = 'VIGENTE' AND ($2::uuid IS NULL OR a.sucursal_id = $2::uuid)) AS apartados_vigentes,
              (SELECT COUNT(*) FROM traspasos t
                WHERE t.estado = 'PENDIENTE'
                  AND ($2::uuid IS NULL OR t.sucursal_origen_id = $2::uuid OR t.sucursal_destino_id = $2::uuid))
                AS traspasos_pendientes,
              (SELECT COUNT(*) FROM existencias_sucursal e JOIN calzado c ON c.id = e.calzado_id
                WHERE c.activo AND e.cantidad = 0 AND ($2::uuid IS NULL OR e.sucursal_id = $2::uuid))
                AS articulos_sin_stock
         FROM ventas_dia vd`,
      [dia, alcance],
    );
    const r = comoRegistro(rows[0], 'ResumenDashboard');
    return {
      fecha: dia,
      ventas_del_dia: leerEntero(r, 'ventas_del_dia', 'ResumenDashboard'),
      importe_ventas_del_dia: leerDinero(r, 'importe_ventas_del_dia', 'ResumenDashboard'),
      apartados_vigentes: leerEntero(r, 'apartados_vigentes', 'ResumenDashboard'),
      traspasos_pendientes: leerEntero(r, 'traspasos_pendientes', 'ResumenDashboard'),
      articulos_sin_stock: leerEntero(r, 'articulos_sin_stock', 'ResumenDashboard'),
    };
  }

  async existeSucursal(sucursalId: string): Promise<boolean> {
    const { rows } = await ejecutar(this.#lector(), 'SELECT 1 FROM sucursales WHERE id = $1', [sucursalId]);
    return rows.length > 0;
  }

  // ─────────────── Corte de caja ───────────────

  /**
   * Tres agregados independientes por sucursal (ventas cobradas, abonos recibidos y
   * devoluciones del día) unidos a `sucursales`. Cada CTE agrupa por su propia tabla, así
   * que ningún importe se multiplica por un JOIN.
   */
  async calcularMovimientosCaja(
    alcance: AlcanceSucursal,
    dia: FechaCalendario,
    contexto?: ContextoTransaccional,
  ): Promise<MovimientosCajaSucursal[]> {
    const consultor = contexto ? clienteDeContexto(contexto) : this.#lector();
    const { rows } = await ejecutar(
      consultor,
      `WITH ${cteLimites('$1', '$1')},
       cobradas AS (
         SELECT v.sucursal_id, COUNT(*) AS numero, ${sumasPorMetodo('v.total', 'ventas')}
           FROM ventas v CROSS JOIN limites l
          WHERE v.fecha >= l.inicio AND v.fecha < l.fin
            AND ($2::uuid IS NULL OR v.sucursal_id = $2::uuid)
          GROUP BY v.sucursal_id
       ),
       abonos AS (
         SELECT a.sucursal_id, COUNT(*) AS numero, ${sumasPorMetodo('ab.monto', 'abonos')}
           FROM abonos_apartado ab
           JOIN apartados a ON a.id = ab.apartado_id
          CROSS JOIN limites l
          WHERE ab.fecha >= l.inicio AND ab.fecha < l.fin
            AND ($2::uuid IS NULL OR a.sucursal_id = $2::uuid)
          GROUP BY a.sucursal_id
       ),
       devueltas AS (
         SELECT v.sucursal_id, COUNT(*) AS numero, ${sumasPorMetodo('v.total', 'devoluciones')}
           FROM ventas v CROSS JOIN limites l
          WHERE v.estado = 'DEVUELTA' AND v.devuelta_en >= l.inicio AND v.devuelta_en < l.fin
            AND ($2::uuid IS NULL OR v.sucursal_id = $2::uuid)
          GROUP BY v.sucursal_id
       )
       SELECT s.id AS sucursal_id, s.clave AS clave_sucursal, s.nombre AS nombre_sucursal, $1::date AS fecha_corte,
              COALESCE(c.numero, 0) AS numero_ventas,
              COALESCE(c.ventas_efectivo, 0) AS ventas_efectivo,
              COALESCE(c.ventas_transferencia, 0) AS ventas_transferencia,
              COALESCE(c.ventas_terminal, 0) AS ventas_terminal,
              COALESCE(a.numero, 0) AS numero_abonos,
              COALESCE(a.abonos_efectivo, 0) AS abonos_efectivo,
              COALESCE(a.abonos_transferencia, 0) AS abonos_transferencia,
              COALESCE(a.abonos_terminal, 0) AS abonos_terminal,
              COALESCE(d.numero, 0) AS numero_devoluciones,
              COALESCE(d.devoluciones_efectivo, 0) AS devoluciones_efectivo,
              COALESCE(d.devoluciones_transferencia, 0) AS devoluciones_transferencia,
              COALESCE(d.devoluciones_terminal, 0) AS devoluciones_terminal
         FROM sucursales s
         LEFT JOIN cobradas c ON c.sucursal_id = s.id
         LEFT JOIN abonos a ON a.sucursal_id = s.id
         LEFT JOIN devueltas d ON d.sucursal_id = s.id
        WHERE ($2::uuid IS NULL OR s.id = $2::uuid)
          AND ($2::uuid IS NOT NULL OR s.activa
               OR c.sucursal_id IS NOT NULL OR a.sucursal_id IS NOT NULL OR d.sucursal_id IS NOT NULL)
        ORDER BY s.nombre`,
      [dia, alcance],
    );
    return rows.map((fila): MovimientosCajaSucursal => {
      const r = comoRegistro(fila, 'MovimientosCaja');
      return {
        sucursal_id: leerTexto(r, 'sucursal_id', 'MovimientosCaja'),
        clave_sucursal: leerTexto(r, 'clave_sucursal', 'MovimientosCaja'),
        nombre_sucursal: leerTexto(r, 'nombre_sucursal', 'MovimientosCaja'),
        fecha_corte: leerFechaCalendario(r, 'fecha_corte', 'MovimientosCaja'),
        ventas: leerImportes(r, 'ventas', 'MovimientosCaja'),
        abonos: leerImportes(r, 'abonos', 'MovimientosCaja'),
        devoluciones: leerImportes(r, 'devoluciones', 'MovimientosCaja'),
        numero_ventas: leerEntero(r, 'numero_ventas', 'MovimientosCaja'),
        numero_abonos: leerEntero(r, 'numero_abonos', 'MovimientosCaja'),
        numero_devoluciones: leerEntero(r, 'numero_devoluciones', 'MovimientosCaja'),
      };
    });
  }

  async listarCortesCerrados(alcance: AlcanceSucursal, dia: FechaCalendario): Promise<CorteCaja[]> {
    const { rows } = await ejecutar(
      this.#lector(),
      `SELECT ${COLUMNAS_CORTE} FROM cortes_caja
        WHERE fecha_corte = $1::date AND ($2::uuid IS NULL OR sucursal_id = $2::uuid)`,
      [dia, alcance],
    );
    return rows.map(normalizarCorteCaja);
  }

  async buscarCorteCerrado(sucursalId: string, dia: FechaCalendario): Promise<CorteCaja | null> {
    const { rows } = await ejecutar(
      this.#lector(),
      `SELECT ${COLUMNAS_CORTE} FROM cortes_caja WHERE sucursal_id = $1 AND fecha_corte = $2::date`,
      [sucursalId, dia],
    );
    return rows[0] ? normalizarCorteCaja(rows[0]) : null;
  }

  /** Montos en centavos → NUMERIC con `/ 100.0` exacto (texto decimal, sin coma flotante). */
  async guardarCorte(contexto: ContextoTransaccional, corte: CorteCaja): Promise<CorteCaja> {
    const pesos = (centavos: number): string => {
      const signo = centavos < 0 ? '-' : '';
      const absoluto = Math.abs(Math.trunc(centavos));
      return `${signo}${Math.trunc(absoluto / 100)}.${String(absoluto % 100).padStart(2, '0')}`;
    };
    const { rows } = await ejecutar(
      clienteDeContexto(contexto),
      `INSERT INTO cortes_caja (id, sucursal_id, usuario_id, fecha_corte, total_efectivo, total_transferencia,
                                total_terminal, total_abonos, total_devoluciones, total_neto, numero_ventas, cerrado_en)
       VALUES ($1, $2, $3, $4::date, $5, $6, $7, $8, $9, $10, $11, $12)
       RETURNING ${COLUMNAS_CORTE}`,
      [
        corte.id,
        corte.sucursal_id,
        corte.usuario_id,
        corte.fecha_corte,
        pesos(corte.total_efectivo),
        pesos(corte.total_transferencia),
        pesos(corte.total_terminal),
        pesos(corte.total_abonos),
        pesos(corte.total_devoluciones),
        pesos(corte.total_neto),
        corte.numero_ventas,
        corte.cerrado_en,
      ],
    );
    return normalizarCorteCaja(rows[0]);
  }

  // ─────────────── Informes tabulares ───────────────

  async ventasPorPeriodo(
    filtros: FiltrosInforme,
    paginacion: Paginacion,
  ): Promise<ResultadoPaginado<FilaVentasPeriodo>> {
    const { rows } = await ejecutar(
      this.#lector(),
      `WITH ${cteLimites('$1', '$2')}
       SELECT (v.fecha AT TIME ZONE ${ZONA})::date AS fecha, v.sucursal_id, s.nombre AS nombre_sucursal,
              COUNT(*) AS numero_ventas, COALESCE(SUM(p.pares), 0) AS pares_vendidos,
              SUM(v.subtotal) AS subtotal, SUM(v.descuento) AS descuento, SUM(v.total) AS total,
              COUNT(*) OVER () AS total_filas
         FROM ventas v
         JOIN sucursales s ON s.id = v.sucursal_id
        CROSS JOIN limites l
         LEFT JOIN LATERAL (SELECT SUM(d.cantidad) AS pares FROM detalle_ventas d WHERE d.venta_id = v.id) p ON TRUE
        WHERE v.estado = 'COMPLETADA' AND v.fecha >= l.inicio AND v.fecha < l.fin
          AND ($3::uuid IS NULL OR v.sucursal_id = $3::uuid)
        GROUP BY 1, v.sucursal_id, s.nombre
        ORDER BY 1 DESC, s.nombre
        LIMIT $4 OFFSET $5`,
      [filtros.desde, filtros.hasta, filtros.alcance, paginacion.por_pagina, desplazamiento(paginacion)],
    );
    return {
      total: totalDe(rows),
      elementos: rows.map((fila): FilaVentasPeriodo => {
        const r = comoRegistro(fila, 'InformeVentasPeriodo');
        return {
          fecha: leerFechaCalendario(r, 'fecha', 'InformeVentasPeriodo'),
          sucursal_id: leerTexto(r, 'sucursal_id', 'InformeVentasPeriodo'),
          nombre_sucursal: leerTexto(r, 'nombre_sucursal', 'InformeVentasPeriodo'),
          numero_ventas: leerEntero(r, 'numero_ventas', 'InformeVentasPeriodo'),
          pares_vendidos: leerEntero(r, 'pares_vendidos', 'InformeVentasPeriodo'),
          subtotal: leerDinero(r, 'subtotal', 'InformeVentasPeriodo'),
          descuento: leerDinero(r, 'descuento', 'InformeVentasPeriodo'),
          total: leerDinero(r, 'total', 'InformeVentasPeriodo'),
        };
      }),
    };
  }

  async ventasPorVendedor(
    filtros: FiltrosInforme,
    paginacion: Paginacion,
  ): Promise<ResultadoPaginado<FilaVentasVendedor>> {
    const { rows } = await ejecutar(
      this.#lector(),
      `WITH ${cteLimites('$1', '$2')}
       SELECT v.vendedor_id, e.nombre_completo AS nombre_vendedor, v.sucursal_id, s.nombre AS nombre_sucursal,
              COUNT(*) AS numero_ventas, COALESCE(SUM(p.pares), 0) AS pares_vendidos,
              SUM(v.total) AS total, ROUND(AVG(v.total), 2) AS ticket_promedio,
              COUNT(*) OVER () AS total_filas
         FROM ventas v
         JOIN empleados e ON e.id = v.vendedor_id
         JOIN sucursales s ON s.id = v.sucursal_id
        CROSS JOIN limites l
         LEFT JOIN LATERAL (SELECT SUM(d.cantidad) AS pares FROM detalle_ventas d WHERE d.venta_id = v.id) p ON TRUE
        WHERE v.estado = 'COMPLETADA' AND v.fecha >= l.inicio AND v.fecha < l.fin
          AND ($3::uuid IS NULL OR v.sucursal_id = $3::uuid)
        GROUP BY v.vendedor_id, e.nombre_completo, v.sucursal_id, s.nombre
        ORDER BY SUM(v.total) DESC, e.nombre_completo, s.nombre
        LIMIT $4 OFFSET $5`,
      [filtros.desde, filtros.hasta, filtros.alcance, paginacion.por_pagina, desplazamiento(paginacion)],
    );
    return {
      total: totalDe(rows),
      elementos: rows.map((fila): FilaVentasVendedor => {
        const r = comoRegistro(fila, 'InformeVentasVendedor');
        return {
          vendedor_id: leerTexto(r, 'vendedor_id', 'InformeVentasVendedor'),
          nombre_vendedor: leerTexto(r, 'nombre_vendedor', 'InformeVentasVendedor'),
          sucursal_id: leerTexto(r, 'sucursal_id', 'InformeVentasVendedor'),
          nombre_sucursal: leerTexto(r, 'nombre_sucursal', 'InformeVentasVendedor'),
          numero_ventas: leerEntero(r, 'numero_ventas', 'InformeVentasVendedor'),
          pares_vendidos: leerEntero(r, 'pares_vendidos', 'InformeVentasVendedor'),
          total: leerDinero(r, 'total', 'InformeVentasVendedor'),
          ticket_promedio: leerDinero(r, 'ticket_promedio', 'InformeVentasVendedor'),
        };
      }),
    };
  }

  async ventasPorProducto(
    filtros: FiltrosInforme,
    paginacion: Paginacion,
  ): Promise<ResultadoPaginado<FilaVentasProducto>> {
    const { rows } = await ejecutar(
      this.#lector(),
      `WITH ${cteLimites('$1', '$2')}
       SELECT c.id AS calzado_id, c.marca, c.modelo, c.color, c.talla,
              SUM(d.cantidad) AS unidades, SUM(d.importe) AS total,
              SUM(d.importe) - SUM(d.cantidad * c.costo_adquisicion) AS margen_utilidad,
              COUNT(*) OVER () AS total_filas
         FROM detalle_ventas d
         JOIN ventas v ON v.id = d.venta_id
         JOIN calzado c ON c.id = d.calzado_id
        CROSS JOIN limites l
        WHERE v.estado = 'COMPLETADA' AND v.fecha >= l.inicio AND v.fecha < l.fin
          AND ($3::uuid IS NULL OR v.sucursal_id = $3::uuid)
        GROUP BY c.id
        ORDER BY c.marca, c.modelo, c.color, c.talla
        LIMIT $4 OFFSET $5`,
      [filtros.desde, filtros.hasta, filtros.alcance, paginacion.por_pagina, desplazamiento(paginacion)],
    );
    return {
      total: totalDe(rows),
      elementos: rows.map((fila): FilaVentasProducto => {
        const r = comoRegistro(fila, 'InformeVentasProducto');
        return {
          calzado_id: leerTexto(r, 'calzado_id', 'InformeVentasProducto'),
          marca: leerTexto(r, 'marca', 'InformeVentasProducto'),
          modelo: leerTexto(r, 'modelo', 'InformeVentasProducto'),
          color: leerTexto(r, 'color', 'InformeVentasProducto'),
          talla: leerNumero(r, 'talla', 'InformeVentasProducto'),
          unidades: leerEntero(r, 'unidades', 'InformeVentasProducto'),
          total: leerDinero(r, 'total', 'InformeVentasProducto'),
          margen_utilidad: leerDinero(r, 'margen_utilidad', 'InformeVentasProducto'),
        };
      }),
    };
  }

  /**
   * - `vendidas`: pares vendidos (COMPLETADA) dentro del periodo y del alcance.
   * - `existencias`: existencia actual (suma de sucursales en la vista consolidada).
   * - `ultimas`: última venta del artículo hasta el fin del periodo.
   * MAYOR ordena por pares vendidos; MENOR toma solo artículos con existencia (stock
   * inmovilizado) y ordena por días sin venta, contando desde el alta si nunca se vendió.
   */
  async rotacionInventario(
    filtros: FiltrosRotacion,
    paginacion: Paginacion,
  ): Promise<ResultadoPaginado<FilaRotacionInventario>> {
    const clasificacion =
      filtros.clasificacion === 'MAYOR'
        ? `WHERE unidades_vendidas > 0
           ORDER BY unidades_vendidas DESC, indice_rotacion DESC, marca, modelo, color, talla`
        : `WHERE existencia_actual > 0
           ORDER BY dias_sin_venta DESC, unidades_vendidas ASC, existencia_actual DESC, marca, modelo, color, talla`;
    const { rows } = await ejecutar(
      this.#lector(),
      `WITH ${cteLimites('$1', '$2')},
       vendidas AS (
         SELECT d.calzado_id, SUM(d.cantidad) AS unidades
           FROM detalle_ventas d
           JOIN ventas v ON v.id = d.venta_id
          CROSS JOIN limites l
          WHERE v.estado = 'COMPLETADA' AND v.fecha >= l.inicio AND v.fecha < l.fin
            AND ($3::uuid IS NULL OR v.sucursal_id = $3::uuid)
          GROUP BY d.calzado_id
       ),
       ultimas AS (
         SELECT d.calzado_id, MAX(v.fecha) AS ultima_venta
           FROM detalle_ventas d
           JOIN ventas v ON v.id = d.venta_id
          CROSS JOIN limites l
          WHERE v.estado = 'COMPLETADA' AND v.fecha < l.fin
            AND ($3::uuid IS NULL OR v.sucursal_id = $3::uuid)
          GROUP BY d.calzado_id
       ),
       existencias AS (
         SELECT e.calzado_id, SUM(e.cantidad) AS cantidad
           FROM existencias_sucursal e
          WHERE ($3::uuid IS NULL OR e.sucursal_id = $3::uuid)
          GROUP BY e.calzado_id
       ),
       base AS (
         SELECT c.id AS calzado_id, c.marca, c.modelo, c.color, c.talla,
                COALESCE(ex.cantidad, 0)::integer AS existencia_actual,
                COALESCE(vd.unidades, 0)::integer AS unidades_vendidas,
                u.ultima_venta,
                GREATEST(0, $2::date - (COALESCE(u.ultima_venta, c.creado_en) AT TIME ZONE ${ZONA})::date)
                  AS dias_sin_venta
           FROM calzado c
          CROSS JOIN limites l
           LEFT JOIN existencias ex ON ex.calzado_id = c.id
           LEFT JOIN vendidas vd ON vd.calzado_id = c.id
           LEFT JOIN ultimas u ON u.calzado_id = c.id
          WHERE c.creado_en < l.fin
       ),
       clasificada AS (
         SELECT base.*,
                COALESCE(ROUND(unidades_vendidas / NULLIF(existencia_actual + unidades_vendidas / 2.0, 0), 4), 0)
                  AS indice_rotacion
           FROM base
       )
       SELECT clasificada.*, COUNT(*) OVER () AS total_filas
         FROM clasificada
       ${clasificacion}
        LIMIT $4 OFFSET $5`,
      [filtros.desde, filtros.hasta, filtros.alcance, paginacion.por_pagina, desplazamiento(paginacion)],
    );
    return {
      total: totalDe(rows),
      elementos: rows.map((fila): FilaRotacionInventario => {
        const r = comoRegistro(fila, 'InformeRotacion');
        return {
          calzado_id: leerTexto(r, 'calzado_id', 'InformeRotacion'),
          marca: leerTexto(r, 'marca', 'InformeRotacion'),
          modelo: leerTexto(r, 'modelo', 'InformeRotacion'),
          color: leerTexto(r, 'color', 'InformeRotacion'),
          talla: leerNumero(r, 'talla', 'InformeRotacion'),
          existencia_actual: leerEntero(r, 'existencia_actual', 'InformeRotacion'),
          unidades_vendidas: leerEntero(r, 'unidades_vendidas', 'InformeRotacion'),
          indice_rotacion: leerNumero(r, 'indice_rotacion', 'InformeRotacion'),
          ultima_venta: leerFechaOpcional(r, 'ultima_venta', 'InformeRotacion'),
          dias_sin_venta: leerEntero(r, 'dias_sin_venta', 'InformeRotacion'),
        };
      }),
    };
  }
}

/** Fábrica para `FabricasInfraestructura.repositorios.reportes` del contenedor. */
export function crearRepositorioReportesPg(): RepositorioReportes {
  return new PgRepositorioReportes();
}
