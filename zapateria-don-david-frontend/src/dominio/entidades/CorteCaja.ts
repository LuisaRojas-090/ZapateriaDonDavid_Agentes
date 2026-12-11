import { comoObjeto, entero, fechaCorta, fechaISO, moneda, texto, textoONulo } from '../comun/normalizadores';
import type { FechaCorta, FechaISO, Id } from '../comun/tipos';

/** Desglose calculado de la caja de una sucursal en un día (F16). */
export interface DesgloseCaja {
  numero_ventas: number;
  ventas_efectivo: number;
  ventas_transferencia: number;
  ventas_terminal: number;
  abonos_efectivo: number;
  abonos_transferencia: number;
  abonos_terminal: number;
  total_abonos: number;
  total_devoluciones: number;
  /** Ventas en efectivo + abonos en efectivo − devoluciones (se reembolsan en efectivo). */
  efectivo_esperado: number;
  /** Todas las ventas + todos los abonos − devoluciones. */
  total_neto: number;
}

/** Corte de caja cerrado. Un solo corte por sucursal y fecha. */
export interface CorteCaja {
  id: Id;
  sucursal_id: Id;
  usuario_id: Id;
  fecha_corte: FechaCorta;
  numero_ventas: number;
  total_efectivo: number;
  total_transferencia: number;
  total_terminal: number;
  total_abonos: number;
  total_devoluciones: number;
  total_neto: number;
  efectivo_esperado: number;
  efectivo_contado: number;
  diferencia: number;
  observaciones: string | null;
  cerrado_en: FechaISO;
}

export interface NuevoCorte {
  sucursal_id: Id;
  usuario_id: Id;
  fecha_corte: FechaCorta;
  efectivo_contado: number;
  observaciones: string | null;
}

export function normalizarCorteCaja(crudo: unknown): CorteCaja {
  const o = comoObjeto(crudo, 'corte de caja');
  return {
    id: texto(o.id),
    sucursal_id: texto(o.sucursal_id),
    usuario_id: texto(o.usuario_id),
    fecha_corte: fechaCorta(o.fecha_corte),
    numero_ventas: entero(o.numero_ventas),
    total_efectivo: moneda(o.total_efectivo),
    total_transferencia: moneda(o.total_transferencia),
    total_terminal: moneda(o.total_terminal),
    total_abonos: moneda(o.total_abonos),
    total_devoluciones: moneda(o.total_devoluciones),
    total_neto: moneda(o.total_neto),
    efectivo_esperado: moneda(o.efectivo_esperado),
    efectivo_contado: moneda(o.efectivo_contado),
    diferencia: moneda(o.diferencia),
    observaciones: textoONulo(o.observaciones),
    cerrado_en: fechaISO(o.cerrado_en),
  };
}
