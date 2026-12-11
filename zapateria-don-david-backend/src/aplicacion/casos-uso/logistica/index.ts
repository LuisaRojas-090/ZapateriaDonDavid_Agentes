/** Casos de uso de logística: movimientos de almacén y traspasos (agente 07). */
import type { ProcesadorMovimientoOffline } from '../pos/sincronizacion.js';
import type { DependenciasLogistica } from './dependencias.js';
import { GestionMovimientos } from './movimientos.js';
import { GestionTraspasos } from './traspasos.js';

export * from './dependencias.js';
export * from './movimientos.js';
export * from './traspasos.js';

export interface CasosUsoLogistica {
  movimientos: GestionMovimientos;
  traspasos: GestionTraspasos;
  /** Se entrega a `crearCasosUsoPos(depsPos, casosLogistica.movimientosOffline)`. */
  movimientosOffline: ProcesadorMovimientoOffline;
}

/**
 * Procesador de las operaciones `MOVIMIENTO_ALMACEN` de la cola offline: aplica las mismas
 * reglas y la misma transacción que `POST /api/movimientos-almacen`, con la fecha de captura
 * y la idempotencia por `operacion_offline_uuid` (que `SincronizarLote` ya inyecta en el payload).
 */
export function crearProcesadorMovimientoOffline(movimientos: GestionMovimientos): ProcesadorMovimientoOffline {
  return async (contexto, operacion) => {
    const { datos, duplicada } = await movimientos.registrar(contexto, operacion.payload, {
      capturadaEn: operacion.capturada_en,
    });
    return { datos: { id: datos.id }, duplicada };
  };
}

/**
 * Fábrica para el contenedor:
 *   const logistica = crearCasosUsoLogistica(depsLogistica);
 *   const pos = crearCasosUsoPos(depsPos, logistica.movimientosOffline);
 */
export function crearCasosUsoLogistica(deps: DependenciasLogistica): CasosUsoLogistica {
  const movimientos = new GestionMovimientos(deps);
  return {
    movimientos,
    traspasos: new GestionTraspasos(deps),
    movimientosOffline: crearProcesadorMovimientoOffline(movimientos),
  };
}
