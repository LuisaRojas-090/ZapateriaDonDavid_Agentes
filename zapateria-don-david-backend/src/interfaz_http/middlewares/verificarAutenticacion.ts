/**
 * `verificarAutenticacion`: extrae el JWT de `Authorization: Bearer <jwt>`, lo valida contra
 * la sesión del servidor (revocación + inactividad de 15 min), renueva la ventana y adjunta
 * `req.usuario` (`id`, `rol`, `sucursalId`, `jti`). Si falta, es inválido, fue revocado o
 * expiró por inactividad → 401 inmediato (vía `next(error)` al manejador global).
 *
 * También expone el nuevo vencimiento en la cabecera `X-Sesion-Expira-En` (ISO 8601) para
 * que el temporizador del frontend se sincronice.
 *
 * `autenticacionOpcional`: igual, pero si no hay cabecera `Authorization` continúa como
 * visitante (lo usa `POST /api/auth/recuperar`). Un token presente pero inválido sí es 401.
 */
import type { Request, RequestHandler } from 'express';
import { CABECERA_SUCURSAL_ACTIVA, ErrorAutenticacion, resolverSucursalActiva } from '../../dominio/index.js';
import type { VerificarSesion } from '../../aplicacion/casos-uso/autenticacion/index.js';
import { CABECERA_EXPIRACION_SESION } from './contexto_peticion.js';

const PATRON_BEARER = /^Bearer\s+([A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+)$/i;

function extraerToken(req: Request): string | null | undefined {
  const cabecera = req.get('authorization');
  if (cabecera === undefined || cabecera.trim() === '') return undefined;
  return PATRON_BEARER.exec(cabecera.trim())?.[1] ?? null;
}

function crearMiddleware(verificarSesion: VerificarSesion, obligatoria: boolean): RequestHandler {
  return async (req, res, next) => {
    try {
      const token = extraerToken(req);
      if (token === undefined && !obligatoria) {
        next();
        return;
      }
      if (!token) throw new ErrorAutenticacion('Inicia sesión para continuar.');

      const sesion = await verificarSesion.ejecutar(token);
      req.usuario = {
        ...sesion,
        id: sesion.empleado_id,
        sucursalId: sesion.sucursal_id,
        sesion_expira_en: sesion.expira_en,
      };
      req.sucursalActiva = resolverSucursalActiva(sesion, req.get(CABECERA_SUCURSAL_ACTIVA));
      res.setHeader(CABECERA_EXPIRACION_SESION, sesion.expira_en.toISOString());
      next();
    } catch (error) {
      next(error);
    }
  };
}

export function verificarAutenticacion(verificarSesion: VerificarSesion): RequestHandler {
  return crearMiddleware(verificarSesion, true);
}

export function autenticacionOpcional(verificarSesion: VerificarSesion): RequestHandler {
  return crearMiddleware(verificarSesion, false);
}
