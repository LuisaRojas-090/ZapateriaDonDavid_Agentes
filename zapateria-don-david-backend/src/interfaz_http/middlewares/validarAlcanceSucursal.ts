/**
 * `validarAlcanceSucursal`: GERENTE, VENDEDOR y ALMACENISTA solo consultan u operan sobre su
 * `sucursal_id` asignada; el DUENO puede operar sobre cualquier sucursal.
 *
 * Revisa toda sucursal que la petición intente usar —parámetros de ruta, query string y
 * cuerpo JSON— y responde 403 si alguna es distinta de la del token. Si la petición no
 * nombra ninguna, el caso de uso debe usar `req.sucursalActiva` (que para estos roles es
 * siempre la del token: la cabecera `X-Sucursal-Activa` se ignora).
 *
 * Uso (después de `verificarAutenticacion`):
 *   router.get('/inventario', autenticar, validarAlcanceSucursal, ...);            // ?sucursal_id=
 *   router.get('/sucursales/:id', autenticar, validarAlcanceSucursalEn({ parametros: ['id'] }), ...);
 *
 * Los traspasos (origen ≠ destino) necesitan una regla propia en su caso de uso (agente 07):
 * este middleware no se debe montar ahí con los campos de origen y destino a la vez.
 */
import type { Request, RequestHandler } from 'express';
import {
  CABECERA_SUCURSAL_ACTIVA,
  ErrorAutenticacion,
  ErrorPermisos,
  ErrorValidacion,
  tieneAlcanceGlobal,
} from '../../dominio/index.js';

export interface OpcionesAlcanceSucursal {
  /** Parámetros de ruta (`req.params`) que contienen un id de sucursal. */
  parametros?: readonly string[];
  /** Claves del query string. */
  consulta?: readonly string[];
  /** Claves del cuerpo JSON (solo si el cuerpo es un objeto). */
  cuerpo?: readonly string[];
}

const PREDETERMINADAS: Required<OpcionesAlcanceSucursal> = {
  parametros: ['sucursalId', 'sucursal_id'],
  consulta: ['sucursal_id'],
  cuerpo: ['sucursal_id'],
};

const PATRON_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function esObjetoPlano(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}

/** Valores (texto) que la petición usa como sucursal, en cualquiera de sus fuentes. */
function sucursalesSolicitadas(req: Request, opciones: Required<OpcionesAlcanceSucursal>): string[] {
  const valores: unknown[] = [];
  const params = req.params as Record<string, unknown>;
  for (const clave of opciones.parametros) valores.push(params[clave]);
  const query = esObjetoPlano(req.query) ? req.query : {};
  for (const clave of opciones.consulta) valores.push(query[clave]);
  if (esObjetoPlano(req.body)) {
    const cuerpo = req.body;
    for (const clave of opciones.cuerpo) valores.push(cuerpo[clave]);
  }
  return valores
    .flat()
    .filter((valor): valor is string | number => typeof valor === 'string' || typeof valor === 'number')
    .map((valor) => String(valor).trim())
    .filter((valor) => valor !== '');
}

export function validarAlcanceSucursalEn(opciones: OpcionesAlcanceSucursal = {}): RequestHandler {
  const configuracion: Required<OpcionesAlcanceSucursal> = { ...PREDETERMINADAS, ...opciones };

  return (req, _res, next) => {
    const usuario = req.usuario;
    if (!usuario) {
      next(new ErrorAutenticacion('Inicia sesión para continuar.'));
      return;
    }

    if (tieneAlcanceGlobal(usuario.rol)) {
      const cabecera = req.get(CABECERA_SUCURSAL_ACTIVA)?.trim();
      if (cabecera && !PATRON_UUID.test(cabecera)) {
        next(new ErrorValidacion(`La cabecera ${CABECERA_SUCURSAL_ACTIVA} debe ser un UUID de sucursal.`));
        return;
      }
      next();
      return;
    }

    if (!usuario.sucursal_id) {
      next(new ErrorPermisos('Tu cuenta no tiene una sucursal asignada.'));
      return;
    }
    const ajenas = sucursalesSolicitadas(req, configuracion).filter((id) => id !== usuario.sucursal_id);
    if (ajenas.length > 0) {
      next(new ErrorPermisos('Solo puedes consultar u operar sobre tu sucursal.'));
      return;
    }
    req.sucursalActiva = usuario.sucursal_id;
    next();
  };
}

/** Middleware listo con las claves predeterminadas (`sucursal_id` / `:sucursalId`). */
export const validarAlcanceSucursal: RequestHandler = validarAlcanceSucursalEn();
