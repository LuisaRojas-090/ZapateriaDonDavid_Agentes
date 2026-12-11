/**
 * Contenedor único de inyección de dependencias (encargo §5.6).
 *
 * Fase 1: define el tipo `Contenedor` y `construirContenedor(fabricas)`, que recibe las
 * implementaciones por parámetro. Así compila hoy aunque los repositorios Pg no existan.
 * Al cerrar la Fase 3, el arquitecto (único dueño de este archivo) agregará aquí las
 * fábricas Pg reales y el cableado de casos de uso y controladores (hallazgo 7.15).
 *
 * Este archivo no importa `express`, `pg`, `bcrypt` ni `jsonwebtoken`.
 */
import type {
  EjecutorTransaccional,
  GeneradorFolio,
  GeneradorUuid,
  Reloj,
  RepositorioAuth,
  RepositorioCatalogos,
  RepositorioLogistica,
  RepositorioPosApartados,
  RepositorioPublico,
  RepositorioReportes,
  RepositorioSincronizacion,
  ServicioHash,
  ServicioToken,
} from './aplicacion/puertos/index.js';

/** Un repositorio por territorio de la Fase 3. */
export interface Repositorios {
  auth: RepositorioAuth;
  catalogos: RepositorioCatalogos;
  posApartados: RepositorioPosApartados;
  logistica: RepositorioLogistica;
  reportes: RepositorioReportes;
  publico: RepositorioPublico;
  sincronizacion: RepositorioSincronizacion;
}

export interface ServiciosTecnicos {
  hash: ServicioHash;
  token: ServicioToken;
  reloj: Reloj;
  folios: GeneradorFolio;
  uuid: GeneradorUuid;
}

type Fabricas<T> = { readonly [K in keyof T]: () => T[K] };

/** Implementaciones concretas que la infraestructura entrega al contenedor. */
export interface FabricasInfraestructura {
  repositorios: Fabricas<Repositorios>;
  servicios: Fabricas<ServiciosTecnicos>;
  transacciones: () => EjecutorTransaccional;
}

export interface Contenedor {
  readonly repositorios: Readonly<Repositorios>;
  readonly servicios: Readonly<ServiciosTecnicos>;
  readonly transacciones: EjecutorTransaccional;
}

function instanciar<T extends object>(fabricas: Fabricas<T>, grupo: string): Readonly<T> {
  const instancias: Partial<T> = {};
  for (const clave of Object.keys(fabricas) as (keyof T)[]) {
    const instancia = fabricas[clave]();
    if (instancia === undefined || instancia === null) {
      throw new Error(`La fábrica ${grupo}.${String(clave)} no devolvió una implementación.`);
    }
    instancias[clave] = instancia;
  }
  return Object.freeze(instancias as T);
}

/** Instancia cada dependencia una sola vez (singletons) y devuelve el contenedor inmutable. */
export function construirContenedor(fabricas: FabricasInfraestructura): Contenedor {
  return Object.freeze({
    repositorios: instanciar<Repositorios>(fabricas.repositorios, 'repositorios'),
    servicios: instanciar<ServiciosTecnicos>(fabricas.servicios, 'servicios'),
    transacciones: fabricas.transacciones(),
  });
}
