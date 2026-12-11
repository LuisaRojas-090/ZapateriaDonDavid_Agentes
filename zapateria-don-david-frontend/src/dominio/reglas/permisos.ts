import type { Id } from '../comun/tipos';
import type { Calzado } from '../entidades/Calzado';
import type { Empleado } from '../entidades/Empleado';
import type { RolUsuario } from '../entidades/RolUsuario';
import { ErrorPermisos } from '../errores';

/** Permisos de dominio (sección 2.1 del PDF y columna de roles de cada formulario). */
export const PERMISOS = [
  'panel.ver',
  'sucursales.ver',
  'sucursales.gestionar',
  'sucursales.editar_propia',
  'empleados.gestionar',
  'clientes.ver',
  'clientes.gestionar',
  'clientes.eliminar',
  'inventario.ver',
  'inventario.alta',
  'inventario.editar',
  'inventario.ver_costos',
  'precios.modificar',
  'precios.ver_historial',
  'movimientos.ver',
  'movimientos.registrar',
  'traspasos.ver',
  'traspasos.solicitar',
  'traspasos.resolver',
  'ventas.ver',
  'ventas.registrar',
  'devoluciones.capturar',
  'devoluciones.autorizar',
  'apartados.ver',
  'apartados.gestionar',
  'apartados.cancelar',
  'caja.corte',
  'informes.ver',
  'informes.todas_sucursales',
] as const;

export type Permiso = (typeof PERMISOS)[number];

export const MATRIZ_PERMISOS: Record<RolUsuario, readonly Permiso[]> = {
  DUENO: PERMISOS,
  GERENTE: [
    'panel.ver',
    'sucursales.ver',
    'sucursales.editar_propia',
    'clientes.ver',
    'clientes.gestionar',
    'clientes.eliminar',
    'inventario.ver',
    'inventario.alta',
    'inventario.editar',
    'inventario.ver_costos',
    'precios.modificar',
    'precios.ver_historial',
    'movimientos.ver',
    'movimientos.registrar',
    'traspasos.ver',
    'traspasos.solicitar',
    'traspasos.resolver',
    'ventas.ver',
    'ventas.registrar',
    'devoluciones.capturar',
    'devoluciones.autorizar',
    'apartados.ver',
    'apartados.gestionar',
    'apartados.cancelar',
    'caja.corte',
    'informes.ver',
  ],
  VENDEDOR: [
    'panel.ver',
    'sucursales.ver',
    'clientes.ver',
    'clientes.gestionar',
    'inventario.ver',
    'ventas.ver',
    'ventas.registrar',
    'devoluciones.capturar',
    'apartados.ver',
    'apartados.gestionar',
  ],
  ALMACENISTA: [
    'panel.ver',
    'sucursales.ver',
    'inventario.ver',
    'inventario.editar',
    'movimientos.ver',
    'movimientos.registrar',
    'traspasos.ver',
    'traspasos.solicitar',
  ],
};

/** Módulos de navegación interna y el permiso que los habilita (los consume el agente 10-navegacion). */
export const MODULOS_SISTEMA = [
  { clave: 'panel', etiqueta: 'Panel Principal', ruta: '/panel-principal', permiso: 'panel.ver' },
  { clave: 'punto-venta', etiqueta: 'Punto de Venta', ruta: '/punto-venta', permiso: 'ventas.registrar' },
  { clave: 'apartados', etiqueta: 'Gestión de Apartados', ruta: '/gestion-apartados', permiso: 'apartados.ver' },
  { clave: 'clientes', etiqueta: 'Directorio de Clientes', ruta: '/directorio-clientes', permiso: 'clientes.ver' },
  { clave: 'inventario', etiqueta: 'Inventario y Precios', ruta: '/inventario-precios', permiso: 'inventario.ver' },
  { clave: 'movimientos', etiqueta: 'Movimientos de Almacén', ruta: '/movimientos-almacen', permiso: 'movimientos.ver' },
  { clave: 'traspasos', etiqueta: 'Traspasos entre Sucursales', ruta: '/traspasos-sucursales', permiso: 'traspasos.ver' },
  { clave: 'caja', etiqueta: 'Corte de Caja e Informes', ruta: '/caja-informes', permiso: 'caja.corte' },
  { clave: 'empleados', etiqueta: 'Empleados y Roles', ruta: '/gestion-empleados', permiso: 'empleados.gestionar' },
  // Dueño (gestión total) y Gerente (su sucursal: rebaja máxima y horario · F04). Vendedor y Almacenista
  // conservan `sucursales.ver` solo para listas internas (sesión, destinos de traspaso), no para esta pantalla.
  { clave: 'sucursales', etiqueta: 'Gestión de Sucursales', ruta: '/gestion-sucursales', permiso: 'sucursales.editar_propia' },
  { clave: 'registro-personal', etiqueta: 'Registro de Personal', ruta: '/registro-personal', permiso: 'empleados.gestionar' },
] as const satisfies readonly { clave: string; etiqueta: string; ruta: string; permiso: Permiso }[];

export type ModuloSistema = (typeof MODULOS_SISTEMA)[number];

export function tienePermiso(rol: RolUsuario, permiso: Permiso): boolean {
  return MATRIZ_PERMISOS[rol].includes(permiso);
}

export function modulosVisibles(rol: RolUsuario): ModuloSistema[] {
  return MODULOS_SISTEMA.filter((m) => tienePermiso(rol, m.permiso));
}

/** Lanza `ErrorPermisos` si el actor no está activo o su rol no tiene el permiso. */
export function exigirPermiso(actor: Empleado, permiso: Permiso, mensaje?: string): void {
  if (!actor.activo) throw new ErrorPermisos('Tu cuenta está suspendida.');
  if (!tienePermiso(actor.rol, permiso)) throw new ErrorPermisos(mensaje);
}

/** El Dueño ve todas las sucursales; los demás solo la suya. */
export function tieneAccesoGlobal(rol: RolUsuario): boolean {
  return rol === 'DUENO';
}

export function puedeOperarSucursal(actor: Empleado, sucursalId: Id): boolean {
  return tieneAccesoGlobal(actor.rol) || actor.sucursal_id === sucursalId;
}

export function exigirAccesoSucursal(actor: Empleado, sucursalId: Id): void {
  if (!puedeOperarSucursal(actor, sucursalId)) {
    throw new ErrorPermisos('Solo puedes operar con la información de tu sucursal.');
  }
}

/** Sucursal a la que se restringe una consulta: `null` = todas (solo Dueño). */
export function sucursalDeConsulta(actor: Empleado, solicitada?: Id | null): Id | null {
  if (tieneAccesoGlobal(actor.rol)) return solicitada ?? null;
  return actor.sucursal_id;
}

/** Vendedor y Almacenista nunca ven el costo de compra (módulo 3, sección 1.3.2). */
export function puedeVerCostos(rol: RolUsuario): boolean {
  return tienePermiso(rol, 'inventario.ver_costos');
}

/** Devuelve una copia del calzado sin `costo_adquisicion` cuando el rol no puede verlo. */
export function sanitizarCalzado(calzado: Calzado, rol: RolUsuario): Calzado {
  if (puedeVerCostos(rol)) return calzado;
  const copia: Calzado = { ...calzado };
  delete copia.costo_adquisicion;
  return copia;
}

export function sanitizarListaCalzado(calzados: Calzado[], rol: RolUsuario): Calzado[] {
  return calzados.map((c) => sanitizarCalzado(c, rol));
}
