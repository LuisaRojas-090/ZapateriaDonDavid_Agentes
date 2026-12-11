import {
  comoRegistro,
  leerBooleanoConDefecto,
  leerFecha,
  leerTexto,
  leerTextoOpcional,
} from '../comunes/normalizacion.js';
import { type RolUsuario, normalizarRolUsuario } from './rol_usuario.js';

/**
 * Sesión JWT verificable en el servidor (hallazgo 7.1): permite logout real y expiración
 * por inactividad con ventana deslizante de 15 minutos.
 */
export interface SesionActiva {
  /** Identificador único del JWT (claim `jti`). */
  jti: string;
  empleado_id: string;
  rol: RolUsuario;
  sucursal_id: string | null;
  ultimo_acceso: Date;
  expira_en: Date;
  revocada: boolean;
}

export function normalizarSesionActiva(valor: unknown): SesionActiva {
  const r = comoRegistro(valor, 'SesionActiva');
  return {
    jti: leerTexto(r, 'jti', 'SesionActiva'),
    empleado_id: leerTexto(r, 'empleado_id', 'SesionActiva'),
    rol: normalizarRolUsuario(r['rol']),
    sucursal_id: leerTextoOpcional(r, 'sucursal_id', 'SesionActiva'),
    ultimo_acceso: leerFecha(r, 'ultimo_acceso', 'SesionActiva'),
    expira_en: leerFecha(r, 'expira_en', 'SesionActiva'),
    revocada: leerBooleanoConDefecto(r, 'revocada', 'SesionActiva', false),
  };
}
