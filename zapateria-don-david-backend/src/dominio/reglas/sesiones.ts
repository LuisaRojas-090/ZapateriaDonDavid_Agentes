/** Reglas puras de sesión: ventana deslizante de inactividad de 15 min (hallazgo 7.1). */
import { sumarMinutos } from '../comunes/fechas.js';
import { ErrorAutenticacion } from '../errores/errores.js';
import type { SesionActiva } from '../entidades/sesion_activa.js';

export const MINUTOS_INACTIVIDAD_SESION = 15;

export function calcularExpiracionSesion(ultimoAcceso: Date): Date {
  return sumarMinutos(ultimoAcceso, MINUTOS_INACTIVIDAD_SESION);
}

/** Lanza 401 si la sesión fue revocada (logout) o expiró por inactividad. */
export function asegurarSesionVigente(sesion: Pick<SesionActiva, 'revocada' | 'expira_en'>, ahora: Date): void {
  if (sesion.revocada) throw new ErrorAutenticacion('La sesión fue cerrada. Inicia sesión de nuevo.');
  if (sesion.expira_en.getTime() <= ahora.getTime()) {
    throw new ErrorAutenticacion('La sesión expiró por inactividad. Inicia sesión de nuevo.');
  }
}

/** Devuelve los nuevos valores de una sesión tras una petición válida (ventana deslizante). */
export function renovarSesion(ahora: Date): Pick<SesionActiva, 'ultimo_acceso' | 'expira_en'> {
  return { ultimo_acceso: ahora, expira_en: calcularExpiracionSesion(ahora) };
}
