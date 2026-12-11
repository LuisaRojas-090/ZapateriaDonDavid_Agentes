import { comoRegistro, leerEnum, leerFecha, leerTexto } from '../comunes/normalizacion.js';
import type { RolUsuario } from './rol_usuario.js';

/** Operaciones que la cola offline del frontend puede enviar a `/api/sincronizacion/lote`. */
export const TIPOS_OPERACION_OFFLINE = ['VENTA', 'APARTADO', 'ABONO_APARTADO', 'MOVIMIENTO_ALMACEN'] as const;
export type TipoOperacionOffline = (typeof TIPOS_OPERACION_OFFLINE)[number];

/** Roles que pueden enviar cada tipo de operación (el mismo permiso que su endpoint en línea). */
export const ROLES_POR_OPERACION_OFFLINE: Readonly<Record<TipoOperacionOffline, readonly RolUsuario[]>> = {
  VENTA: ['DUENO', 'GERENTE', 'VENDEDOR'],
  APARTADO: ['DUENO', 'GERENTE', 'VENDEDOR'],
  ABONO_APARTADO: ['DUENO', 'GERENTE', 'VENDEDOR'],
  MOVIMIENTO_ALMACEN: ['DUENO', 'GERENTE', 'ALMACENISTA'],
};

/**
 * Operación capturada sin conexión. Es idempotente por `operacion_offline_uuid`:
 * si ya se procesó, el servidor devuelve el resultado previo sin repetirla.
 */
export interface OperacionOffline {
  operacion_offline_uuid: string;
  tipo: TipoOperacionOffline;
  /** Mismo cuerpo que el endpoint en línea (POST /api/ventas, /api/apartados…). */
  payload: Readonly<Record<string, unknown>>;
  capturada_en: Date;
}

export function normalizarOperacionOffline(valor: unknown): OperacionOffline {
  const r = comoRegistro(valor, 'OperacionOffline');
  return {
    operacion_offline_uuid: leerTexto(r, 'operacion_offline_uuid', 'OperacionOffline'),
    tipo: leerEnum(r, 'tipo', TIPOS_OPERACION_OFFLINE, 'OperacionOffline'),
    payload: comoRegistro(r['payload'], 'OperacionOffline.payload'),
    capturada_en: leerFecha(r, 'capturada_en', 'OperacionOffline'),
  };
}
