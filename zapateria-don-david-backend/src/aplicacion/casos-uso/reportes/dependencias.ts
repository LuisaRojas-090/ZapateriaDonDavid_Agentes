/**
 * Dependencias y utilidades de los casos de uso de caja e informes (agente 08).
 * Solo dependen del dominio y de los puertos.
 */
import {
  ErrorValidacion,
  PATRON_FECHA_CALENDARIO,
  diaDeNegocio,
  type FechaCalendario,
} from '../../../dominio/index.js';
import type { EjecutorTransaccional, GeneradorUuid, Reloj, RepositorioReportes } from '../../puertos/index.js';

export type { Actor, ContextoOperacion, ListadoPaginado } from '../catalogos/dependencias.js';
export { paginado, texto } from '../catalogos/dependencias.js';
export { alcanceConsulta, enumConsulta } from '../logistica/dependencias.js';

export interface DependenciasReportes {
  reportes: RepositorioReportes;
  uuid: GeneradorUuid;
  reloj: Reloj;
  transacciones: EjecutorTransaccional;
}

const MS_POR_DIA = 86_400_000;

/** Milisegundos UTC de la medianoche de un "AAAA-MM-DD" o `null` si el día no existe (p. ej. 2026-02-30). */
function instanteDeCalendario(fecha: string): number | null {
  if (!PATRON_FECHA_CALENDARIO.test(fecha)) return null;
  const [anio, mes, dia] = fecha.split('-').map(Number) as [number, number, number];
  const instante = Date.UTC(anio, mes - 1, dia);
  const comprobacion = new Date(instante);
  return comprobacion.getUTCFullYear() === anio && comprobacion.getUTCMonth() === mes - 1 && comprobacion.getUTCDate() === dia
    ? instante
    : null;
}

/** Valida un día de calendario recibido en un filtro (400 con el campo marcado). */
export function fechaCalendarioConsulta(valor: unknown, campo: string): FechaCalendario | undefined {
  if (valor === undefined || valor === null || valor === '') return undefined;
  if (typeof valor !== 'string' || instanteDeCalendario(valor.trim()) === null) {
    throw new ErrorValidacion('Revisa los filtros.', { [campo]: ['Debe ser una fecha válida con formato AAAA-MM-DD.'] });
  }
  return valor.trim();
}

/** Días naturales entre dos fechas de calendario válidas (`hasta − desde`). */
export function diasEntre(desde: FechaCalendario, hasta: FechaCalendario): number {
  return Math.round(((instanteDeCalendario(hasta) ?? 0) - (instanteDeCalendario(desde) ?? 0)) / MS_POR_DIA);
}

/** Día de negocio de hoy (America/Mexico_City) según el reloj inyectado. */
export function hoy(deps: Pick<DependenciasReportes, 'reloj'>): FechaCalendario {
  return diaDeNegocio(deps.reloj.ahora());
}
