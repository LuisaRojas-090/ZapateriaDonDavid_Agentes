/**
 * Contenedor único de inyección de dependencias (encargo §5.6, hallazgo 7.15).
 *
 * - `construirContenedor(fabricas, opciones)`: recibe las implementaciones por parámetro
 *   (pruebas con dobles) e instancia cada dependencia UNA sola vez (singletons). Después
 *   arma los casos de uso de todos los territorios con sus dependencias cruzadas.
 * - `fabricasPg()`: implementaciones reales sobre PostgreSQL, bcrypt, JWT y `crypto`.
 * - `crearContenedorPg()`: atajo que usa `servidor.ts`.
 *
 * Este archivo no importa `express`, `pg`, `bcrypt` ni `jsonwebtoken` directamente: solo las
 * fábricas de infraestructura. Ninguna fábrica abre conexiones al importarse (pool perezoso).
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
import {
  crearCasosUsoAutenticacion,
  type CasosUsoAutenticacion,
} from './aplicacion/casos-uso/autenticacion/index.js';
import { crearCasosUsoCatalogos, type CasosUsoCatalogos } from './aplicacion/casos-uso/catalogos/index.js';
import { crearCasosUsoLogistica, type CasosUsoLogistica } from './aplicacion/casos-uso/logistica/index.js';
import { crearCasosUsoPos, type CasosUsoPos } from './aplicacion/casos-uso/pos/index.js';
import { crearCasosUsoPublico, type CasosUsoPublico } from './aplicacion/casos-uso/publico/index.js';
import { crearCasosUsoReportes, type CasosUsoReportes } from './aplicacion/casos-uso/reportes/index.js';
import { crearEjecutorTransaccionalPg } from './infraestructura/bd/transaccion.js';
import { crearGeneradorFolioPg } from './infraestructura/repositorios/GeneradorFolioPg.js';
import { crearPgRepositorioAuth } from './infraestructura/repositorios/PgRepositorioAuth.js';
import { crearPgRepositorioCatalogos } from './infraestructura/repositorios/PgRepositorioCatalogos.js';
import { crearPgRepositorioLogistica } from './infraestructura/repositorios/PgRepositorioLogistica.js';
import { crearPgRepositorioPosApartados } from './infraestructura/repositorios/PgRepositorioPosApartados.js';
import { crearPgRepositorioPublico } from './infraestructura/repositorios/PgRepositorioPublico.js';
import { crearRepositorioReportesPg } from './infraestructura/repositorios/PgRepositorioReportes.js';
import { crearPgRepositorioSincronizacion } from './infraestructura/repositorios/PgRepositorioSincronizacion.js';
import { crearServicioHashBcrypt } from './infraestructura/seguridad/ServicioHashBcrypt.js';
import { crearServicioTokenJwt } from './infraestructura/seguridad/ServicioTokenJwt.js';
import { crearGeneradorUuidCrypto } from './infraestructura/servicios/GeneradorUuidCrypto.js';
import { crearRelojSistema } from './infraestructura/servicios/RelojSistema.js';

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

/** Casos de uso de todos los territorios, ya cableados. */
export interface CasosUso {
  autenticacion: CasosUsoAutenticacion;
  catalogos: CasosUsoCatalogos;
  pos: CasosUsoPos;
  logistica: CasosUsoLogistica;
  reportes: CasosUsoReportes;
  publico: CasosUsoPublico;
}

/** Configuración no técnica que el contenedor reparte a los casos de uso. */
export interface OpcionesContenedor {
  /** WhatsApp general de la tienda para el catálogo público (`null` = el de una sucursal). */
  whatsappTienda?: string | null;
}

export interface Contenedor {
  readonly repositorios: Readonly<Repositorios>;
  readonly servicios: Readonly<ServiciosTecnicos>;
  readonly transacciones: EjecutorTransaccional;
  readonly casosUso: Readonly<CasosUso>;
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

/** Cableado de los casos de uso con sus dependencias cruzadas entre territorios. */
function construirCasosUso(
  repositorios: Readonly<Repositorios>,
  servicios: Readonly<ServiciosTecnicos>,
  transacciones: EjecutorTransaccional,
  opciones: OpcionesContenedor,
): Readonly<CasosUso> {
  const { reloj, uuid } = servicios;

  const autenticacion = crearCasosUsoAutenticacion({
    repositorioAuth: repositorios.auth,
    sucursales: repositorios.catalogos,
    hash: servicios.hash,
    token: servicios.token,
    reloj,
    uuid,
    transacciones,
  });

  const catalogos = crearCasosUsoCatalogos({
    catalogos: repositorios.catalogos,
    sesiones: repositorios.auth,
    uuid,
    reloj,
    transacciones,
  });

  // Logística antes que POS: su procesador de movimientos alimenta la cola offline.
  const logistica = crearCasosUsoLogistica({
    logistica: repositorios.logistica,
    sincronizacion: repositorios.sincronizacion,
    uuid,
    reloj,
    transacciones,
  });

  const pos = crearCasosUsoPos(
    {
      pos: repositorios.posApartados,
      sincronizacion: repositorios.sincronizacion,
      clientes: repositorios.catalogos,
      folios: servicios.folios,
      uuid,
      reloj,
      transacciones,
    },
    logistica.movimientosOffline,
  );

  const reportes = crearCasosUsoReportes({ reportes: repositorios.reportes, uuid, reloj, transacciones });

  const publico = crearCasosUsoPublico({
    publico: repositorios.publico,
    reloj,
    whatsappTienda: opciones.whatsappTienda ?? null,
  });

  return Object.freeze({ autenticacion, catalogos, pos, logistica, reportes, publico });
}

/** Instancia cada dependencia una sola vez (singletons) y devuelve el contenedor inmutable. */
export function construirContenedor(
  fabricas: FabricasInfraestructura,
  opciones: OpcionesContenedor = {},
): Contenedor {
  const repositorios = instanciar<Repositorios>(fabricas.repositorios, 'repositorios');
  const servicios = instanciar<ServiciosTecnicos>(fabricas.servicios, 'servicios');
  const transacciones = fabricas.transacciones();
  return Object.freeze({
    repositorios,
    servicios,
    transacciones,
    casosUso: construirCasosUso(repositorios, servicios, transacciones, opciones),
  });
}

/** Fábricas reales: PostgreSQL (pool compartido), bcrypt, JWT y `crypto.randomUUID()`. */
export function fabricasPg(): FabricasInfraestructura {
  return {
    repositorios: {
      auth: () => crearPgRepositorioAuth(),
      catalogos: () => crearPgRepositorioCatalogos(),
      posApartados: () => crearPgRepositorioPosApartados(),
      logistica: () => crearPgRepositorioLogistica(),
      reportes: () => crearRepositorioReportesPg(),
      publico: () => crearPgRepositorioPublico(),
      sincronizacion: () => crearPgRepositorioSincronizacion(),
    },
    servicios: {
      hash: crearServicioHashBcrypt,
      token: crearServicioTokenJwt,
      reloj: crearRelojSistema,
      folios: crearGeneradorFolioPg,
      uuid: crearGeneradorUuidCrypto,
    },
    transacciones: () => crearEjecutorTransaccionalPg(),
  };
}

/** Contenedor de producción. Lanza si falta configuración obligatoria (p. ej. `JWT_SECRETO`). */
export function crearContenedorPg(opciones: OpcionesContenedor = {}): Contenedor {
  return construirContenedor(fabricasPg(), opciones);
}
