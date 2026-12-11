/**
 * Dependencias y utilidades compartidas por los casos de uso de catálogos (agente 05).
 *
 * Solo dependen del dominio y de los puertos: nada de `express` ni `pg`.
 */
import { ErrorRecursoNoEncontrado, type ActorAutenticado } from '../../../dominio/index.js';
import type {
  AlcanceSucursal,
  EjecutorTransaccional,
  GeneradorUuid,
  Paginacion,
  Reloj,
  RepositorioAuth,
  RepositorioCatalogos,
  ResultadoPaginado,
} from '../../puertos/index.js';

export interface DependenciasCatalogos {
  catalogos: RepositorioCatalogos;
  /** Del territorio de autenticación: al suspender o cambiar rol/sucursal se revocan sesiones. */
  sesiones: Pick<RepositorioAuth, 'revocarSesionesDeEmpleado'>;
  uuid: GeneradorUuid;
  reloj: Reloj;
  transacciones: EjecutorTransaccional;
}

/** Quién opera: lo que el middleware de autenticación deja en `req.usuario`. */
export type Actor = Pick<ActorAutenticado, 'empleado_id' | 'rol' | 'sucursal_id'>;

/**
 * Actor + sucursal con la que opera la petición (`req.sucursalActiva`): para GERENTE,
 * VENDEDOR y ALMACENISTA es siempre la del token; para el DUENO, la de `X-Sucursal-Activa`
 * o `null` (vista consolidada).
 */
export interface ContextoOperacion {
  actor: Actor;
  sucursalActiva: AlcanceSucursal;
}

/** Listado paginado tal como lo envuelve el controlador (`datos` + `meta`). */
export interface ListadoPaginado<T> extends ResultadoPaginado<T> {
  pagina: number;
  por_pagina: number;
}

export function paginado<T, U>(
  resultado: ResultadoPaginado<T>,
  paginacion: Paginacion,
  transformar: (elemento: T) => U,
): ListadoPaginado<U> {
  return {
    elementos: resultado.elementos.map(transformar),
    total: resultado.total,
    pagina: paginacion.pagina,
    por_pagina: paginacion.por_pagina,
  };
}

/** Texto recortado o `null` si viene vacío o no es texto. */
export function textoOpcional(valor: unknown): string | null {
  return typeof valor === 'string' && valor.trim() !== '' ? valor.trim() : null;
}

export function texto(valor: unknown): string {
  return typeof valor === 'string' ? valor.trim() : '';
}

export function booleanoOpcional(valor: unknown): boolean | undefined {
  return typeof valor === 'boolean' ? valor : undefined;
}

export function existeOFalla<T>(valor: T | null, mensaje: string): T {
  if (valor === null) throw new ErrorRecursoNoEncontrado(mensaje);
  return valor;
}
