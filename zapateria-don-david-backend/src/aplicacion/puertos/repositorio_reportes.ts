/**
 * Puerto del territorio del agente 08: panel, corte de caja e informes TABULARES
 * (sin gráficas, exclusión §8.4). Montos en centavos.
 */
import type { Centavos, CorteCaja, FechaCalendario } from '../../dominio/index.js';
import type { AlcanceSucursal, RangoFechas } from './comunes.js';
import type { ContextoTransaccional } from './transaccion.js';

export interface ResumenDashboard {
  fecha: FechaCalendario;
  ventas_del_dia: number;
  importe_ventas_del_dia: Centavos;
  apartados_vigentes: number;
  traspasos_pendientes: number;
  articulos_sin_stock: number;
}

/** Totales calculados del día, antes de cerrar el corte. */
export type CalculoCorte = Omit<CorteCaja, 'id' | 'usuario_id' | 'cerrado_en'>;

export interface FiltrosInforme {
  alcance: AlcanceSucursal;
  rango: RangoFechas;
}

export interface FilaVentasPeriodo {
  fecha: FechaCalendario;
  sucursal_id: string;
  numero_ventas: number;
  subtotal: Centavos;
  descuento: Centavos;
  total: Centavos;
}

export interface FilaVentasVendedor {
  vendedor_id: string;
  nombre_vendedor: string;
  numero_ventas: number;
  total: Centavos;
}

export interface FilaVentasProducto {
  calzado_id: string;
  marca: string;
  modelo: string;
  color: string;
  talla: number;
  unidades: number;
  total: Centavos;
  /** Solo DUENO y GERENTE consultan informes; el margen se incluye para ellos. */
  margen_utilidad: Centavos;
}

export interface FilaRotacionInventario {
  calzado_id: string;
  marca: string;
  modelo: string;
  color: string;
  talla: number;
  existencia_actual: number;
  unidades_vendidas: number;
  /** unidades_vendidas / existencia promedio del periodo. */
  indice_rotacion: number;
}

export interface RepositorioReportes {
  resumenDashboard(alcance: AlcanceSucursal, dia: FechaCalendario): Promise<ResumenDashboard>;

  /** Calcula los totales del día de negocio (America/Mexico_City). */
  calcularCorte(sucursalId: string, dia: FechaCalendario): Promise<CalculoCorte>;
  buscarCorteCerrado(sucursalId: string, dia: FechaCalendario): Promise<CorteCaja | null>;
  /** Un corte por sucursal y día: el duplicado se traduce a `ErrorConflictoNegocio`. */
  guardarCorte(contexto: ContextoTransaccional, corte: CorteCaja): Promise<CorteCaja>;

  ventasPorPeriodo(filtros: FiltrosInforme): Promise<FilaVentasPeriodo[]>;
  ventasPorVendedor(filtros: FiltrosInforme): Promise<FilaVentasVendedor[]>;
  ventasPorProducto(filtros: FiltrosInforme): Promise<FilaVentasProducto[]>;
  rotacionInventario(filtros: FiltrosInforme): Promise<FilaRotacionInventario[]>;
}
