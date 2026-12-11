/**
 * Puerto de la cola offline (agente 06): idempotencia por `operacion_offline_uuid`.
 * Las tablas ventas, apartados, abonos_apartado y movimientos_almacen tienen
 * `operacion_offline_uuid UNIQUE`; este puerto consulta todas ellas.
 */
import type { TipoOperacionOffline } from '../../dominio/index.js';
import type { ContextoTransaccional } from './transaccion.js';

export type EstadoOperacionOffline = 'PROCESADA' | 'DUPLICADA' | 'RECHAZADA';

export interface OperacionYaProcesada {
  operacion_offline_uuid: string;
  tipo: TipoOperacionOffline;
  /** Id de la venta, apartado, abono o movimiento creado originalmente. */
  entidad_id: string;
  folio: string | null;
}

/** Resultado por operación del lote que se devuelve al frontend. */
export interface ResultadoOperacionOffline {
  operacion_offline_uuid: string;
  estado: EstadoOperacionOffline;
  entidad_id: string | null;
  folio: string | null;
  /** Solo en RECHAZADA: mismo `codigo`/`mensaje`/`erroresPorCampo` que el endpoint en línea. */
  error: { codigo: string; mensaje: string; erroresPorCampo?: Record<string, string[]> } | null;
}

export interface RepositorioSincronizacion {
  buscarOperacionProcesada(operacionOfflineUuid: string): Promise<OperacionYaProcesada | null>;
  /** Variante con bloqueo para evitar carreras entre dos lotes con la misma operación. */
  buscarOperacionProcesadaParaActualizar(
    contexto: ContextoTransaccional,
    operacionOfflineUuid: string,
  ): Promise<OperacionYaProcesada | null>;
}
