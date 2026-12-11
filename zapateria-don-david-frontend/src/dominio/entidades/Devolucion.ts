import { comoObjeto, entero, fechaISO, fechaISOONula, moneda, texto, textoONulo, unoDe } from '../comun/normalizadores';
import type { FechaISO, Id } from '../comun/tipos';

/**
 * Devolución de un renglón de venta (F12).
 * La captura el Vendedor en estado PENDIENTE y la autoriza el Gerente o Dueño;
 * si la captura el Gerente o Dueño nace AUTORIZADA. Solo al autorizarse reintegra stock.
 */
export const ESTADOS_DEVOLUCION = ['PENDIENTE', 'AUTORIZADA', 'RECHAZADA'] as const;
export type EstadoDevolucion = (typeof ESTADOS_DEVOLUCION)[number];

export interface Devolucion {
  id: Id;
  venta_id: Id;
  folio_venta: string;
  detalle_venta_id: Id;
  calzado_id: Id;
  sucursal_id: Id;
  cantidad: number;
  monto: number;
  motivo: string;
  capturada_por_id: Id;
  autorizada_por_id: Id | null;
  estado: EstadoDevolucion;
  motivo_rechazo: string | null;
  fecha: FechaISO;
  fecha_resolucion: FechaISO | null;
}

export interface NuevaDevolucion {
  folio_venta: string;
  detalle_venta_id: Id;
  cantidad: number;
  motivo: string;
  capturada_por_id: Id;
  /** Si es Gerente o Dueño, se autoriza en la misma operación. */
  autorizada_por_id: Id | null;
}

export interface ResolucionDevolucion {
  devolucion_id: Id;
  decision: 'AUTORIZADA' | 'RECHAZADA';
  autorizada_por_id: Id;
  motivo_rechazo: string | null;
}

export function normalizarDevolucion(crudo: unknown): Devolucion {
  const o = comoObjeto(crudo, 'devolución');
  return {
    id: texto(o.id),
    venta_id: texto(o.venta_id),
    folio_venta: texto(o.folio_venta),
    detalle_venta_id: texto(o.detalle_venta_id),
    calzado_id: texto(o.calzado_id),
    sucursal_id: texto(o.sucursal_id),
    cantidad: entero(o.cantidad),
    monto: moneda(o.monto),
    motivo: texto(o.motivo),
    capturada_por_id: texto(o.capturada_por_id),
    autorizada_por_id: textoONulo(o.autorizada_por_id),
    estado: unoDe(o.estado, ESTADOS_DEVOLUCION, 'PENDIENTE'),
    motivo_rechazo: textoONulo(o.motivo_rechazo),
    fecha: fechaISO(o.fecha),
    fecha_resolucion: fechaISOONula(o.fecha_resolucion),
  };
}
