/** Casos de uso de corte de caja e informes tabulares (agente 08). */
import { GestionCaja } from './caja.js';
import type { DependenciasReportes } from './dependencias.js';
import { GestionInformes } from './informes.js';

export * from './dependencias.js';
export * from './dtos.js';
export * from './caja.js';
export * from './informes.js';

export interface CasosUsoReportes {
  caja: GestionCaja;
  informes: GestionInformes;
}

/** Fábrica para el contenedor: `crearCasosUsoReportes({ reportes, uuid, reloj, transacciones })`. */
export function crearCasosUsoReportes(deps: DependenciasReportes): CasosUsoReportes {
  return { caja: new GestionCaja(deps), informes: new GestionInformes(deps) };
}
