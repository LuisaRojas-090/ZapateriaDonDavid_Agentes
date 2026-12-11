/**
 * Envoltorios JSON del contrato REST (encargo §6.1). Son tipos puros: no dependen de Express.
 * Las entidades viajan en snake_case, los montos en pesos con 2 decimales y las fechas en ISO 8601 UTC.
 */
import type { CodigoErrorNegocio, ErroresPorCampo } from '../errores/errores.js';

export interface MetaPaginacion {
  pagina: number;
  por_pagina: number;
  total: number;
}

export interface RespuestaExito<T> {
  exito: true;
  datos: T;
  meta?: MetaPaginacion;
}

/** `ERROR_INTERNO` (500) nunca lleva stack traces ni mensajes crudos de PostgreSQL. */
export type CodigoErrorRespuesta = CodigoErrorNegocio | 'ERROR_INTERNO';

export interface RespuestaError {
  exito: false;
  codigo: CodigoErrorRespuesta;
  mensaje: string;
  erroresPorCampo?: ErroresPorCampo;
}

export type Respuesta<T> = RespuestaExito<T> | RespuestaError;

export const PAGINACION = { paginaPorDefecto: 1, porPaginaPorDefecto: 20, porPaginaMaximo: 100 } as const;

/** Normaliza `?pagina=&por_pagina=` aplicando los valores por defecto y el máximo de 100. */
export function normalizarPaginacion(pagina: unknown, porPagina: unknown): { pagina: number; por_pagina: number } {
  const entero = (valor: unknown, defecto: number): number => {
    const numero = typeof valor === 'string' ? Number(valor) : valor;
    return typeof numero === 'number' && Number.isInteger(numero) && numero > 0 ? numero : defecto;
  };
  return {
    pagina: entero(pagina, PAGINACION.paginaPorDefecto),
    por_pagina: Math.min(entero(porPagina, PAGINACION.porPaginaPorDefecto), PAGINACION.porPaginaMaximo),
  };
}

export const CABECERA_SUCURSAL_ACTIVA = 'X-Sucursal-Activa';
