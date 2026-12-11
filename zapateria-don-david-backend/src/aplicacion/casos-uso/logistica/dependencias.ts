/**
 * Dependencias y utilidades de los casos de uso de logística (agente 07): movimientos de
 * almacén y traspasos entre sucursales. Solo dependen del dominio y de los puertos.
 */
import {
  ErrorValidacion,
  asegurarAccesoSucursal,
  tieneAlcanceGlobal,
} from '../../../dominio/index.js';
import type {
  AlcanceSucursal,
  EjecutorTransaccional,
  GeneradorUuid,
  RangoFechas,
  Reloj,
  RepositorioLogistica,
  RepositorioSincronizacion,
} from '../../puertos/index.js';
import type { ContextoOperacion } from '../catalogos/dependencias.js';

export type { Actor, ContextoOperacion, ListadoPaginado } from '../catalogos/dependencias.js';
export { paginado, texto, textoOpcional, existeOFalla } from '../catalogos/dependencias.js';

export interface DependenciasLogistica {
  logistica: RepositorioLogistica;
  /** Idempotencia de los movimientos que llegan desde la cola offline. */
  sincronizacion: Pick<RepositorioSincronizacion, 'buscarOperacionProcesada' | 'buscarOperacionProcesadaParaActualizar'>;
  uuid: GeneradorUuid;
  reloj: Reloj;
  transacciones: EjecutorTransaccional;
}

/** Opciones de un movimiento que llega desde la cola offline. */
export interface OpcionesMovimiento {
  /** Instante en que se capturó sin conexión. */
  capturadaEn?: Date;
}

/** Instante de la operación: el de captura offline si es pasado (nunca futuro), o el del servidor. */
export function instanteOperacion(deps: Pick<DependenciasLogistica, 'reloj'>, opciones: OpcionesMovimiento): Date {
  const ahora = deps.reloj.ahora();
  const capturada = opciones.capturadaEn;
  return capturada && capturada.getTime() < ahora.getTime() ? capturada : ahora;
}

/**
 * Sucursal de una consulta: el Dueño puede pedir cualquiera (`?sucursal_id=` o
 * `X-Sucursal-Activa`; `null` = vista consolidada); los demás roles, solo la suya (403 si
 * piden otra).
 */
export function alcanceConsulta(contexto: ContextoOperacion, sucursalSolicitada: string | undefined): AlcanceSucursal {
  const { actor } = contexto;
  if (tieneAlcanceGlobal(actor.rol)) return sucursalSolicitada ?? contexto.sucursalActiva;
  if (sucursalSolicitada) asegurarAccesoSucursal(actor, sucursalSolicitada);
  if (!actor.sucursal_id) throw new ErrorValidacion('Tu cuenta no tiene una sucursal asignada.');
  return actor.sucursal_id;
}

/** Rango de fechas de los filtros (400 si está invertido). */
export function rangoConsulta(
  deps: Pick<DependenciasLogistica, 'reloj'>,
  desde: Date | undefined,
  hasta: Date | undefined,
): RangoFechas | undefined {
  if (!desde && !hasta) return undefined;
  const rango: RangoFechas = { desde: desde ?? new Date(0), hasta: hasta ?? deps.reloj.ahora() };
  if (rango.desde > rango.hasta) {
    throw new ErrorValidacion('Revisa los filtros.', { desde: ['La fecha inicial debe ser anterior a la final.'] });
  }
  return rango;
}

/** Valida un filtro de enumeración del query string (400 si no es uno de los valores). */
export function enumConsulta<T extends string>(
  valor: string | undefined,
  valores: readonly T[],
  campo: string,
): T | undefined {
  if (valor === undefined) return undefined;
  if (!(valores as readonly string[]).includes(valor)) {
    throw new ErrorValidacion('Revisa los filtros.', { [campo]: [`Debe ser uno de: ${valores.join(', ')}.`] });
  }
  return valor as T;
}
