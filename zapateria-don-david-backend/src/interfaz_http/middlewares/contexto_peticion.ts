/**
 * Datos que los middlewares de seguridad adjuntan a la petición Express (agente 04).
 *
 * `req.usuario` lo coloca `verificarAutenticacion`; `req.sucursalActiva` es la sucursal con
 * la que opera la petición: la del token para GERENTE/VENDEDOR/ALMACENISTA y, para el DUENO,
 * la de la cabecera `X-Sucursal-Activa` (o `null` = vista consolidada).
 */
import type { Request } from 'express';
import { ErrorAutenticacion, type ActorAutenticado } from '../../dominio/index.js';

export interface UsuarioAutenticado extends ActorAutenticado {
  /** Alias de `empleado_id`. */
  id: string;
  /** Alias de `sucursal_id` (null solo para el Dueño). */
  sucursalId: string | null;
  /** Nuevo vencimiento de la sesión tras renovar la ventana de inactividad. */
  sesion_expira_en: Date;
}

declare global {
  namespace Express {
    interface Request {
      usuario?: UsuarioAutenticado;
      sucursalActiva?: string | null;
    }
  }
}

/** Para controladores de rutas privadas: lanza 401 si el middleware no corrió. */
export function usuarioDe(req: Request): UsuarioAutenticado {
  if (!req.usuario) throw new ErrorAutenticacion('Inicia sesión para continuar.');
  return req.usuario;
}

export const CABECERA_EXPIRACION_SESION = 'X-Sesion-Expira-En';
