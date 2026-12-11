/**
 * RBAC por rol. Deben montarse DESPUÉS de `verificarAutenticacion`.
 *
 *   router.post('/registro', autenticar, autorizarRoles('DUENO'), controlador.registrar);
 *   router.get('/informes/...', autenticar, exigirPermiso('informes.consultar'), ...);
 *
 * Sin `req.usuario` → 401; rol no autorizado → 403.
 */
import type { RequestHandler } from 'express';
import {
  ErrorAutenticacion,
  ErrorPermisos,
  ROLES_USUARIO,
  tienePermiso,
  type Permiso,
  type RolUsuario,
} from '../../dominio/index.js';

export function autorizarRoles(...rolesPermitidos: RolUsuario[]): RequestHandler {
  const desconocidos = rolesPermitidos.filter((rol) => !ROLES_USUARIO.includes(rol));
  if (rolesPermitidos.length === 0 || desconocidos.length > 0) {
    throw new Error(`autorizarRoles: lista de roles inválida (${desconocidos.join(', ') || 'vacía'}).`);
  }
  const permitidos = new Set<RolUsuario>(rolesPermitidos);
  return (req, _res, next) => {
    if (!req.usuario) {
      next(new ErrorAutenticacion('Inicia sesión para continuar.'));
      return;
    }
    if (!permitidos.has(req.usuario.rol)) {
      next(new ErrorPermisos());
      return;
    }
    next();
  };
}

/** Variante basada en la matriz del dominio (`MATRIZ_PERMISOS`), la misma que usan los casos de uso. */
export function exigirPermiso(permiso: Permiso): RequestHandler {
  return (req, _res, next) => {
    if (!req.usuario) {
      next(new ErrorAutenticacion('Inicia sesión para continuar.'));
      return;
    }
    if (!tienePermiso(req.usuario.rol, permiso)) {
      next(new ErrorPermisos());
      return;
    }
    next();
  };
}
