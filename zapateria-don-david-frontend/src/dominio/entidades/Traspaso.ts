import { comoObjeto, entero, fechaISO, fechaISOONula, texto, textoONulo, unoDe } from '../comun/normalizadores';
import type { FechaISO, Id } from '../comun/tipos';

export const ESTADOS_TRASPASO = ['PENDIENTE', 'AUTORIZADO', 'RECHAZADO'] as const;
export type EstadoTraspaso = (typeof ESTADOS_TRASPASO)[number];

/** Solicitud de traslado entre sucursales (F09/F10). No mueve inventario hasta ser AUTORIZADO. */
export interface Traspaso {
  id: Id;
  folio: string;
  sucursal_origen_id: Id;
  sucursal_destino_id: Id;
  calzado_id: Id;
  cantidad: number;
  observaciones: string | null;
  solicitante_id: Id;
  autorizador_id: Id | null;
  estado: EstadoTraspaso;
  motivo_rechazo: string | null;
  fecha_solicitud: FechaISO;
  fecha_resolucion: FechaISO | null;
}

export interface NuevoTraspaso {
  sucursal_origen_id: Id;
  sucursal_destino_id: Id;
  calzado_id: Id;
  cantidad: number;
  observaciones: string | null;
  solicitante_id: Id;
}

export interface ResolucionTraspaso {
  traspaso_id: Id;
  decision: 'AUTORIZADO' | 'RECHAZADO';
  autorizador_id: Id;
  motivo_rechazo: string | null;
}

export function normalizarTraspaso(crudo: unknown): Traspaso {
  const o = comoObjeto(crudo, 'traspaso');
  return {
    id: texto(o.id),
    folio: texto(o.folio),
    sucursal_origen_id: texto(o.sucursal_origen_id),
    sucursal_destino_id: texto(o.sucursal_destino_id),
    calzado_id: texto(o.calzado_id),
    cantidad: entero(o.cantidad),
    observaciones: textoONulo(o.observaciones),
    solicitante_id: texto(o.solicitante_id),
    autorizador_id: textoONulo(o.autorizador_id),
    estado: unoDe(o.estado, ESTADOS_TRASPASO, 'PENDIENTE'),
    motivo_rechazo: textoONulo(o.motivo_rechazo),
    fecha_solicitud: fechaISO(o.fecha_solicitud),
    fecha_resolucion: fechaISOONula(o.fecha_resolucion),
  };
}
