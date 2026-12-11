import type { FechaISO, Id } from '../comun/tipos';
import type { NuevoAbono, NuevoApartado } from './Apartado';
import type { NuevoMovimiento } from './MovimientoAlmacen';
import type { NuevaVenta } from './Venta';

/** Operaciones que pueden registrarse sin conexión y sincronizarse después (sección 2.3 del PDF). */
export type OperacionOffline =
  | { tipo: 'VENTA'; carga: NuevaVenta }
  | { tipo: 'APARTADO'; carga: NuevoApartado }
  | { tipo: 'ABONO'; carga: NuevoAbono }
  | { tipo: 'MOVIMIENTO'; carga: NuevoMovimiento };

export type TipoOperacionOffline = OperacionOffline['tipo'];

export type EstadoOperacionPendiente = 'PENDIENTE' | 'ERROR' | 'CONFLICTO';

/**
 * Operación en la cola local. Su `id` es el mismo `operacion_offline_uuid` de la carga,
 * así el servidor puede descartar duplicados (idempotencia).
 */
export type OperacionPendiente = OperacionOffline & {
  id: string;
  sucursal_id: Id;
  creada_en: FechaISO;
  intentos: number;
  estado: EstadoOperacionPendiente;
  ultimo_error: string | null;
};

export interface EstadoSincronizacion {
  en_linea: boolean;
  pendientes: number;
  con_conflicto: number;
  ultima_sincronizacion: FechaISO | null;
}

export interface ResultadoSincronizacion {
  sincronizadas: number;
  con_conflicto: number;
  pendientes: number;
  /** `true` si se detuvo porque volvió a caer la conexión. */
  interrumpida: boolean;
}

/** Resultado de una operación elegible para modo offline. */
export interface ResultadoOperacion<T> {
  dato: T;
  /** `true` si quedó en la cola local y aún no llega al servidor. */
  en_cola: boolean;
}
