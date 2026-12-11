import type { FechaCorta, FechaISO, Id } from '../comun/tipos';

/** Informes operativos: siempre tabulares, sin gráficas (sección 1.4 del PDF). */
export const TIPOS_INFORME = ['VENTAS_PERIODO', 'VENTAS_SUCURSAL', 'VENTAS_VENDEDOR', 'VENTAS_PRODUCTO', 'ROTACION'] as const;
export type TipoInforme = (typeof TIPOS_INFORME)[number];

export const ETIQUETAS_INFORME: Record<TipoInforme, string> = {
  VENTAS_PERIODO: 'Ventas por día',
  VENTAS_SUCURSAL: 'Ventas por sucursal',
  VENTAS_VENDEDOR: 'Ventas por vendedor',
  VENTAS_PRODUCTO: 'Ventas por producto',
  ROTACION: 'Rotación de artículos (mayor y menor)',
};

export type TipoColumnaInforme = 'texto' | 'entero' | 'moneda' | 'fecha' | 'porcentaje';

export interface ColumnaInforme {
  clave: string;
  etiqueta: string;
  tipo: TipoColumnaInforme;
}

export type FilaInforme = Record<string, string | number>;

export interface FiltrosInforme {
  tipo_informe: TipoInforme;
  fecha_inicio: FechaCorta;
  fecha_fin: FechaCorta;
  /** `null` = todas las sucursales (solo Dueño). */
  sucursal_id: Id | null;
  vendedor_id: Id | null;
}

export interface InformeTabular {
  tipo: TipoInforme;
  titulo: string;
  filtros: FiltrosInforme;
  columnas: ColumnaInforme[];
  filas: FilaInforme[];
  totales: FilaInforme | null;
  generado_en: FechaISO;
}
