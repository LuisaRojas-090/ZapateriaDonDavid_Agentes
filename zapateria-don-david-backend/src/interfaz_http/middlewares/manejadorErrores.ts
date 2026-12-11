/**
 * Manejador global de errores (agente 09). Se monta al FINAL de la aplicación Express.
 *
 * - `ErrorAplicacion` (400, 401, 403, 404, 409) → su código HTTP y el envoltorio uniforme
 *   `{ exito: false, codigo, mensaje, erroresPorCampo? }`.
 * - Errores del parser de JSON de Express (cuerpo mal formado o demasiado grande) → 400 / 413
 *   con código `VALIDACION`.
 * - Cualquier otro error (SQL, `TypeError` de normalizadores, bugs) → 500 `ERROR_INTERNO`
 *   con un mensaje genérico. El detalle (mensaje de PostgreSQL, stack) solo va al log del
 *   servidor, nunca a la respuesta.
 *
 * `rutaNoEncontrada` responde 404 `NO_ENCONTRADO` a cualquier ruta no declarada.
 */
import type { ErrorRequestHandler, RequestHandler } from 'express';
import { esErrorAplicacion, type RespuestaError } from '../../dominio/index.js';

/** Errores que lanza `express.json()` (body-parser) con su estado HTTP. */
interface ErrorParser {
  type: string;
  status: number;
}

function esErrorParser(error: unknown): error is ErrorParser {
  return (
    typeof error === 'object' &&
    error !== null &&
    typeof (error as { type?: unknown }).type === 'string' &&
    typeof (error as { status?: unknown }).status === 'number'
  );
}

function errorParserARespuesta(error: ErrorParser): { estado: number; cuerpo: RespuestaError } | null {
  if (error.type === 'entity.parse.failed') {
    return {
      estado: 400,
      cuerpo: { exito: false, codigo: 'VALIDACION', mensaje: 'El cuerpo de la solicitud no es un JSON válido.' },
    };
  }
  if (error.type === 'entity.too.large') {
    return {
      estado: 413,
      cuerpo: { exito: false, codigo: 'VALIDACION', mensaje: 'El cuerpo de la solicitud es demasiado grande.' },
    };
  }
  if (error.status >= 400 && error.status < 500) {
    return {
      estado: 400,
      cuerpo: { exito: false, codigo: 'VALIDACION', mensaje: 'La solicitud no tiene un formato válido.' },
    };
  }
  return null;
}

export const rutaNoEncontrada: RequestHandler = (req, res) => {
  const cuerpo: RespuestaError = {
    exito: false,
    codigo: 'NO_ENCONTRADO',
    mensaje: `La ruta ${req.method} ${req.path} no existe.`,
  };
  res.status(404).json(cuerpo);
};

export const manejadorErrores: ErrorRequestHandler = (error: unknown, req, res, next) => {
  // Si la respuesta ya empezó a enviarse, Express debe cerrar la conexión.
  if (res.headersSent) {
    next(error);
    return;
  }

  if (esErrorAplicacion(error)) {
    const cuerpo: RespuestaError = { exito: false, codigo: error.codigo, mensaje: error.mensaje };
    if (error.erroresPorCampo) cuerpo.erroresPorCampo = error.erroresPorCampo;
    res.status(error.codigoHttp).json(cuerpo);
    return;
  }

  if (esErrorParser(error)) {
    const traducido = errorParserARespuesta(error);
    if (traducido) {
      res.status(traducido.estado).json(traducido.cuerpo);
      return;
    }
  }

  console.error(`[http] Error inesperado en ${req.method} ${req.originalUrl}:`, error);
  const cuerpo: RespuestaError = {
    exito: false,
    codigo: 'ERROR_INTERNO',
    mensaje: 'Ocurrió un error inesperado. Inténtalo de nuevo más tarde.',
  };
  res.status(500).json(cuerpo);
};
