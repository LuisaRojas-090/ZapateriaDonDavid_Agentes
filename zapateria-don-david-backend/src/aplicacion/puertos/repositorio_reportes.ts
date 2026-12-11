/**
 * Puerto del territorio del agente 08: panel, corte de caja e informes TABULARES
 * (sin gráficas, exclusión §8.4). Montos en centavos.
 *
 * El "día de negocio" siempre se interpreta en America/Mexico_City: un `FechaCalendario`
 * "2026-12-11" abarca de 00:00 a 23:59:59.999 hora del centro de México.
 */
import type { Centavos, CorteCaja, FechaCalendario } from '../../dominio/index.js';
import type { AlcanceSucursal, Paginacion, ResultadoPaginado } from './comunes.js';
import type { ContextoTransaccional } from './transaccion.js';

// ─────────────────────────────── Panel principal ───────────────────────────────

export interface ResumenDashboard {
  fecha: FechaCalendario;
  ventas_del_dia: number;
  importe_ventas_del_dia: Centavos;
  apartados_vigentes: number;
  traspasos_pendientes: number;
  articulos_sin_stock: number;
}

// ─────────────────────────────── Corte de caja ───────────────────────────────

/** Importes desglosados por forma de pago (`METODOS_PAGO`). */
export interface ImportesPorMetodo {
  efectivo: Centavos;
  transferencia: Centavos;
  terminal: Centavos;
}

/**
 * Movimientos de dinero de UNA sucursal en un día de negocio, calculados en tiempo real:
 * - `ventas`: ventas REGISTRADAS ese día (cobradas), aunque después se hayan devuelto.
 * - `abonos`: anticipos y abonos de apartados recibidos ese día.
 * - `devoluciones`: importe de las ventas devueltas ese día (por `devuelta_en`), con el
 *   método de pago original de la venta (se reembolsa por la misma vía).
 * Así una venta cobrada y devuelta el mismo día suma 0 y el corte cuadra al centavo.
 */
export interface MovimientosCajaSucursal {
  sucursal_id: string;
  clave_sucursal: string;
  nombre_sucursal: string;
  fecha_corte: FechaCalendario;
  ventas: ImportesPorMetodo;
  abonos: ImportesPorMetodo;
  devoluciones: ImportesPorMetodo;
  numero_ventas: number;
  numero_abonos: number;
  numero_devoluciones: number;
}

// ─────────────────────────────── Informes tabulares ───────────────────────────────

/** Rango INCLUSIVO de días de negocio y alcance de sucursal (`null` = consolidado del Dueño). */
export interface FiltrosInforme {
  alcance: AlcanceSucursal;
  desde: FechaCalendario;
  hasta: FechaCalendario;
}

/** Ventas COMPLETADAS (las devueltas no cuentan como venta) agrupadas por día y sucursal. */
export interface FilaVentasPeriodo {
  fecha: FechaCalendario;
  sucursal_id: string;
  nombre_sucursal: string;
  numero_ventas: number;
  pares_vendidos: number;
  subtotal: Centavos;
  descuento: Centavos;
  total: Centavos;
}

/** Rendimiento por empleado y sucursal de venta. Sin costos ni utilidades. */
export interface FilaVentasVendedor {
  vendedor_id: string;
  nombre_vendedor: string;
  sucursal_id: string;
  nombre_sucursal: string;
  numero_ventas: number;
  pares_vendidos: number;
  total: Centavos;
  ticket_promedio: Centavos;
}

export interface FilaVentasProducto {
  calzado_id: string;
  marca: string;
  modelo: string;
  color: string;
  talla: number;
  unidades: number;
  total: Centavos;
  /**
   * Importe − unidades × costo de adquisición VIGENTE. Solo DUENO y GERENTE consultan
   * informes; además `interceptorSanitizacionCostos` lo elimina para cualquier otro rol.
   */
  margen_utilidad: Centavos;
}

export const CLASIFICACIONES_ROTACION = ['MAYOR', 'MENOR'] as const;
export type ClasificacionRotacion = (typeof CLASIFICACIONES_ROTACION)[number];

export interface FiltrosRotacion extends FiltrosInforme {
  /**
   * MAYOR: los más vendidos del periodo. MENOR: artículos con existencia y el mayor tiempo
   * sin venderse (primero los que nunca se han vendido).
   */
  clasificacion: ClasificacionRotacion;
}

export interface FilaRotacionInventario {
  calzado_id: string;
  marca: string;
  modelo: string;
  color: string;
  talla: number;
  existencia_actual: number;
  unidades_vendidas: number;
  /**
   * unidades_vendidas / existencia promedio del periodo, con la existencia promedio
   * aproximada como existencia_actual + unidades_vendidas / 2 (4 decimales).
   */
  indice_rotacion: number;
  /** Última venta COMPLETADA del artículo (en cualquier fecha) dentro del alcance. */
  ultima_venta: Date | null;
  /** Días desde la última venta (o desde el alta del artículo si nunca se ha vendido). */
  dias_sin_venta: number;
}

// ─────────────────────────────── Repositorio ───────────────────────────────

export interface RepositorioReportes {
  resumenDashboard(alcance: AlcanceSucursal, dia: FechaCalendario): Promise<ResumenDashboard>;

  existeSucursal(sucursalId: string): Promise<boolean>;

  /**
   * Movimientos de caja del día por sucursal. Con alcance `null` devuelve todas las
   * sucursales activas y las inactivas que tuvieron movimientos ese día. Con `contexto`
   * lee dentro de la transacción del cierre.
   */
  calcularMovimientosCaja(
    alcance: AlcanceSucursal,
    dia: FechaCalendario,
    contexto?: ContextoTransaccional,
  ): Promise<MovimientosCajaSucursal[]>;
  listarCortesCerrados(alcance: AlcanceSucursal, dia: FechaCalendario): Promise<CorteCaja[]>;
  buscarCorteCerrado(sucursalId: string, dia: FechaCalendario): Promise<CorteCaja | null>;
  /** Un corte por sucursal y día: el duplicado se traduce a `ErrorConflictoNegocio`. */
  guardarCorte(contexto: ContextoTransaccional, corte: CorteCaja): Promise<CorteCaja>;

  ventasPorPeriodo(filtros: FiltrosInforme, paginacion: Paginacion): Promise<ResultadoPaginado<FilaVentasPeriodo>>;
  ventasPorVendedor(filtros: FiltrosInforme, paginacion: Paginacion): Promise<ResultadoPaginado<FilaVentasVendedor>>;
  ventasPorProducto(filtros: FiltrosInforme, paginacion: Paginacion): Promise<ResultadoPaginado<FilaVentasProducto>>;
  rotacionInventario(
    filtros: FiltrosRotacion,
    paginacion: Paginacion,
  ): Promise<ResultadoPaginado<FilaRotacionInventario>>;
}
