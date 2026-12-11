/**
 * Rutas que usa la capa de autenticación (agente 04).
 * El árbol definitivo de rutas lo publica el agente 10-navegacion en `AppRouter.tsx`.
 */
export const RUTAS_AUTENTICACION = {
  iniciarSesion: '/iniciar-sesion',
  recuperarContrasena: '/recuperar-contrasena',
  registroPersonal: '/registro-personal',
  /** Destino por defecto tras autenticar y al denegar acceso por rol. */
  panelPrincipal: '/panel-principal',
} as const;

/** Motivos que `/iniciar-sesion?motivo=` sabe explicar al usuario. */
export type MotivoCierreSesion = 'inactividad' | 'sesion-expirada' | 'cierre-manual';

/** Estado de navegación que guardan los guardianes al interceptar una ruta privada. */
export interface EstadoRutaInterceptada {
  desde?: string;
}

/** Estado de navegación al redirigir por permisos insuficientes. */
export interface EstadoAccesoDenegado {
  accesoDenegado?: string;
}

/** Solo se aceptan rutas internas relativas (evita redirecciones abiertas a otros dominios). */
export function rutaDestinoSegura(destino: unknown): string {
  if (typeof destino !== 'string' || !destino.startsWith('/') || destino.startsWith('//')) {
    return RUTAS_AUTENTICACION.panelPrincipal;
  }
  const soloRuta = destino.split('?')[0];
  if (soloRuta === RUTAS_AUTENTICACION.iniciarSesion || soloRuta === RUTAS_AUTENTICACION.recuperarContrasena) {
    return RUTAS_AUTENTICACION.panelPrincipal;
  }
  return destino;
}
