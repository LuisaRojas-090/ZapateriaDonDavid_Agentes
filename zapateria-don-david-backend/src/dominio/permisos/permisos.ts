/**
 * Matriz de permisos por rol y alcance de sucursal (encargo §3).
 * La comparten los casos de uso y el middleware RBAC del agente 04.
 */
import { ErrorPermisos } from '../errores/errores.js';
import type { RolUsuario } from '../entidades/rol_usuario.js';

/** Usuario autenticado tal como lo resuelve el middleware a partir del JWT y la sesión. */
export interface ActorAutenticado {
  empleado_id: string;
  rol: RolUsuario;
  /** Sucursal del token (null solo para el Dueño). */
  sucursal_id: string | null;
  jti: string;
}

const D: RolUsuario = 'DUENO';
const G: RolUsuario = 'GERENTE';
const V: RolUsuario = 'VENDEDOR';
const A: RolUsuario = 'ALMACENISTA';
const TODOS: readonly RolUsuario[] = [D, G, V, A];

export const MATRIZ_PERMISOS = {
  'dashboard.consultar': TODOS,
  'perfil.consultar': TODOS,
  'personal.registrar': [D],
  'sucursales.crear': [D],
  'sucursales.editar': [D],
  'sucursales.leer': [D, G],
  'reglas_comerciales.leer': [D, G, V],
  'reglas_comerciales.editar': [D, G],
  'empleados.gestionar': [D, G],
  'clientes.gestionar': [D, G, V],
  'inventario.leer': TODOS,
  'inventario.editar': [D, G, A],
  'inventario.visibilidad': [D, G, A],
  'inventario.baja': [D, G],
  'precios.gestionar': [D, G],
  'costos.ver': [D, G],
  'ventas.registrar': [D, G, V],
  'ventas.consultar': [D, G, V],
  'ventas.devolver': [D, G, V],
  'apartados.gestionar': [D, G, V],
  'movimientos.registrar': [D, G, A],
  'traspasos.solicitar': [D, G, A],
  'traspasos.resolver': [D, G],
  'caja.corte': [D, G],
  'informes.consultar': [D, G],
  'recuperacion.generar_codigo': [D, G],
  'sincronizacion.enviar': TODOS,
} as const satisfies Record<string, readonly RolUsuario[]>;

export type Permiso = keyof typeof MATRIZ_PERMISOS;

export function tienePermiso(rol: RolUsuario, permiso: Permiso): boolean {
  return (MATRIZ_PERMISOS[permiso] as readonly RolUsuario[]).includes(rol);
}

export function asegurarPermiso(actor: Pick<ActorAutenticado, 'rol'>, permiso: Permiso): void {
  if (!tienePermiso(actor.rol, permiso)) throw new ErrorPermisos();
}

/** DUENO y GERENTE pueden ver `costo_adquisicion` y márgenes. */
export function puedeVerCostos(rol: RolUsuario): boolean {
  return tienePermiso(rol, 'costos.ver');
}

/** El Dueño tiene alcance global; los demás roles, solo su `sucursal_id`. */
export function tieneAlcanceGlobal(rol: RolUsuario): boolean {
  return rol === 'DUENO';
}

/**
 * Sucursal con la que opera la petición. La cabecera `X-Sucursal-Activa` solo tiene efecto
 * para DUENO; para los demás roles se ignora y se usa la del token. Devuelve `null` cuando
 * el Dueño no eligió sucursal (vista consolidada).
 */
export function resolverSucursalActiva(
  actor: Pick<ActorAutenticado, 'rol' | 'sucursal_id'>,
  cabeceraSucursalActiva: string | null | undefined,
): string | null {
  if (tieneAlcanceGlobal(actor.rol)) {
    const cabecera = cabeceraSucursalActiva?.trim();
    return cabecera ? cabecera : actor.sucursal_id;
  }
  return actor.sucursal_id;
}

/** Lanza 403 si un rol con alcance de sucursal intenta operar sobre otra sucursal. */
export function asegurarAccesoSucursal(actor: Pick<ActorAutenticado, 'rol' | 'sucursal_id'>, sucursalId: string): void {
  if (!tieneAlcanceGlobal(actor.rol) && actor.sucursal_id !== sucursalId) {
    throw new ErrorPermisos('Solo puedes operar sobre tu sucursal.');
  }
}
