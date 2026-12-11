/** Casos de uso de Punto de Venta, apartados y sincronización offline (agente 06). */
import { GestionApartados } from './apartados.js';
import type { DependenciasPos } from './dependencias.js';
import { SincronizarLote, type ProcesadorMovimientoOffline } from './sincronizacion.js';
import { GestionVentas } from './ventas.js';

export * from './dependencias.js';
export * from './dtos.js';
export * from './ventas.js';
export * from './apartados.js';
export * from './sincronizacion.js';

export interface CasosUsoPos {
  ventas: GestionVentas;
  apartados: GestionApartados;
  sincronizacion: SincronizarLote;
}

/**
 * Fábrica para el contenedor. `movimientosOffline` lo aporta el agente 07; sin él, las
 * operaciones MOVIMIENTO_ALMACEN de un lote se rechazan sin afectar a las demás.
 */
export function crearCasosUsoPos(
  deps: DependenciasPos,
  movimientosOffline: ProcesadorMovimientoOffline | null = null,
): CasosUsoPos {
  const ventas = new GestionVentas(deps);
  const apartados = new GestionApartados(deps);
  return { ventas, apartados, sincronizacion: new SincronizarLote(ventas, apartados, movimientosOffline) };
}
