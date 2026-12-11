/**
 * Utilidades HTTP compartidas por los controladores de catálogos (agente 05): lectura
 * tipada del query string, parámetros de ruta, paginación y envoltorio de respuesta.
 */
import type { Request, Response } from 'express';
import {
  ErrorValidacion,
  FORMATOS,
  PAGINACION,
  normalizarPaginacion,
  type RespuestaExito,
} from '../../dominio/index.js';
import type { ContextoOperacion, ListadoPaginado } from '../../aplicacion/casos-uso/catalogos/index.js';
import type { Paginacion } from '../../aplicacion/puertos/index.js';
import { usuarioDe } from '../middlewares/contexto_peticion.js';

export function responder<T>(res: Response, estado: 200 | 201, datos: T): void {
  const cuerpo: RespuestaExito<T> = { exito: true, datos };
  res.status(estado).json(cuerpo);
}

export function responderListado<T>(res: Response, listado: ListadoPaginado<T>): void {
  const cuerpo: RespuestaExito<T[]> = {
    exito: true,
    datos: listado.elementos,
    meta: { pagina: listado.pagina, por_pagina: listado.por_pagina, total: listado.total },
  };
  res.status(200).json(cuerpo);
}

/** Actor + sucursal activa resueltos por `verificarAutenticacion` / `validarAlcanceSucursal`. */
export function contextoDe(req: Request): ContextoOperacion {
  const usuario = usuarioDe(req);
  return {
    actor: { empleado_id: usuario.empleado_id, rol: usuario.rol, sucursal_id: usuario.sucursal_id },
    sucursalActiva: req.sucursalActiva ?? usuario.sucursal_id,
  };
}

/** `:id` de la ruta; 400 si no es un UUID (evita consultas con identificadores basura). */
export function idDe(req: Request, nombre = 'id'): string {
  const valor = (req.params as Record<string, unknown>)[nombre];
  if (typeof valor !== 'string' || !FORMATOS.uuid.test(valor)) {
    throw new ErrorValidacion('El identificador de la ruta no es válido.', { [nombre]: ['Identificador inválido.'] });
  }
  return valor;
}

function valorConsulta(req: Request, clave: string): string | undefined {
  const query = (req.query ?? {}) as Record<string, unknown>;
  const valor = query[clave];
  const primero = Array.isArray(valor) ? valor[0] : valor;
  return typeof primero === 'string' && primero.trim() !== '' ? primero.trim() : undefined;
}

export function textoConsulta(req: Request, clave: string): string | undefined {
  return valorConsulta(req, clave);
}

export function booleanoConsulta(req: Request, clave: string): boolean | undefined {
  const valor = valorConsulta(req, clave)?.toLowerCase();
  if (valor === undefined) return undefined;
  if (valor === 'true' || valor === '1') return true;
  if (valor === 'false' || valor === '0') return false;
  throw new ErrorValidacion('Revisa los filtros.', { [clave]: ['Debe ser true o false.'] });
}

export function numeroConsulta(req: Request, clave: string): number | undefined {
  const valor = valorConsulta(req, clave);
  if (valor === undefined) return undefined;
  const numero = Number(valor);
  if (!Number.isFinite(numero)) throw new ErrorValidacion('Revisa los filtros.', { [clave]: ['Debe ser un número.'] });
  return numero;
}

export function uuidConsulta(req: Request, clave: string): string | undefined {
  const valor = valorConsulta(req, clave);
  if (valor !== undefined && !FORMATOS.uuid.test(valor)) {
    throw new ErrorValidacion('Revisa los filtros.', { [clave]: ['Identificador inválido.'] });
  }
  return valor;
}

/** Fecha ISO 8601 del query string (`AAAA-MM-DD` o instante completo). */
export function fechaConsulta(req: Request, clave: string): Date | undefined {
  const valor = valorConsulta(req, clave);
  if (valor === undefined) return undefined;
  const fecha = new Date(valor);
  if (Number.isNaN(fecha.getTime())) {
    throw new ErrorValidacion('Revisa los filtros.', { [clave]: ['Debe ser una fecha válida (AAAA-MM-DD).'] });
  }
  return fecha;
}

/**
 * Recorre todas las páginas de un listado. Lo usan los endpoints que consume el frontend
 * (`docs/CONTRATOS.md` §8), que esperan la lista completa en `datos` en lugar de una página.
 */
export async function todasLasPaginas<T>(
  obtener: (paginacion: Paginacion) => Promise<ListadoPaginado<T>>,
  maximo = 10_000,
): Promise<T[]> {
  const elementos: T[] = [];
  for (let pagina = 1; ; pagina += 1) {
    const listado = await obtener({ pagina, por_pagina: PAGINACION.porPaginaMaximo });
    elementos.push(...listado.elementos);
    if (listado.elementos.length === 0 || elementos.length >= listado.total || elementos.length >= maximo) {
      return elementos;
    }
  }
}

export function paginacionDe(req: Request): Paginacion {
  return normalizarPaginacion(valorConsulta(req, 'pagina'), valorConsulta(req, 'por_pagina'));
}

/** Copia sin claves `undefined` (compatible con `exactOptionalPropertyTypes`). */
export function sinIndefinidos<T extends object>(objeto: T): { [K in keyof T]?: Exclude<T[K], undefined> } {
  return Object.fromEntries(Object.entries(objeto).filter(([, valor]) => valor !== undefined)) as {
    [K in keyof T]?: Exclude<T[K], undefined>;
  };
}
