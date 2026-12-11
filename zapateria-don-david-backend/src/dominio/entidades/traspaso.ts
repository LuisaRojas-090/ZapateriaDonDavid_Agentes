import {
  comoRegistro,
  leerEntero,
  leerEnum,
  leerFecha,
  leerFechaOpcional,
  leerTexto,
  leerTextoOpcional,
} from '../comunes/normalizacion.js';

/** PENDIENTE → AUTORIZADO | RECHAZADO. El inventario solo cambia al autorizar. */
export const ESTADOS_TRASPASO = ['PENDIENTE', 'AUTORIZADO', 'RECHAZADO'] as const;
export type EstadoTraspaso = (typeof ESTADOS_TRASPASO)[number];

export interface Traspaso {
  id: string;
  sucursal_origen_id: string;
  sucursal_destino_id: string;
  calzado_id: string;
  cantidad: number;
  solicitante_id: string;
  autorizador_id: string | null;
  estado: EstadoTraspaso;
  motivo_rechazo: string | null;
  fecha_solicitud: Date;
  fecha_resolucion: Date | null;
}

export function normalizarTraspaso(valor: unknown): Traspaso {
  const r = comoRegistro(valor, 'Traspaso');
  return {
    id: leerTexto(r, 'id', 'Traspaso'),
    sucursal_origen_id: leerTexto(r, 'sucursal_origen_id', 'Traspaso'),
    sucursal_destino_id: leerTexto(r, 'sucursal_destino_id', 'Traspaso'),
    calzado_id: leerTexto(r, 'calzado_id', 'Traspaso'),
    cantidad: leerEntero(r, 'cantidad', 'Traspaso'),
    solicitante_id: leerTexto(r, 'solicitante_id', 'Traspaso'),
    autorizador_id: leerTextoOpcional(r, 'autorizador_id', 'Traspaso'),
    estado: leerEnum(r, 'estado', ESTADOS_TRASPASO, 'Traspaso'),
    motivo_rechazo: leerTextoOpcional(r, 'motivo_rechazo', 'Traspaso'),
    fecha_solicitud: leerFecha(r, 'fecha_solicitud', 'Traspaso'),
    fecha_resolucion: leerFechaOpcional(r, 'fecha_resolucion', 'Traspaso'),
  };
}
