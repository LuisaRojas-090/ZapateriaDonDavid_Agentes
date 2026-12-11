import { tieneMaxDosDecimales } from '../comun/dinero';
import { REGLAS_NEGOCIO } from '../reglas/constantes';

/** Expresiones y validadores de formato compartidos por los esquemas. */

export const REGEX_CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const REGEX_USUARIO = /^[A-Za-z0-9._]+$/;
export const REGEX_NOMBRE_PERSONA = /^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ.' ]+$/;
export const REGEX_TELEFONO_MX = /^\d{10}$/;
export const REGEX_CODIGO_VERIFICACION = /^\d{6}$/;
export const REGEX_MODELO = /^[A-Za-z0-9ÁÉÍÓÚÜÑáéíóúüñ -]+$/;
export const REGEX_URL_IMAGEN = /^https:\/\/\S+\.(jpg|jpeg|png|webp)(\?\S*)?$/i;
export const REGEX_FECHA = /^\d{4}-\d{2}-\d{2}$/;

/** SUP-06: al menos una mayúscula, una minúscula y un número. */
export function esContrasenaSegura(valor: unknown): boolean {
  const t = String(valor);
  return /[A-ZÁÉÍÓÚÑ]/.test(t) && /[a-záéíóúñ]/.test(t) && /\d/.test(t);
}

/** F01: correo válido o usuario alfanumérico (letras, números, punto, guion bajo). */
export function esUsuarioOCorreo(valor: unknown): boolean {
  const t = String(valor);
  return t.includes('@') ? REGEX_CORREO.test(t) : REGEX_USUARIO.test(t);
}

/** SUP-09: montos con máximo 2 decimales. */
export function esMontoValido(valor: unknown): boolean {
  return typeof valor === 'number' && tieneMaxDosDecimales(valor);
}

export function esFechaValida(valor: unknown): boolean {
  const t = String(valor);
  if (!REGEX_FECHA.test(t)) return false;
  const [a, m, d] = t.split('-').map(Number);
  const fecha = new Date(a, m - 1, d);
  return fecha.getFullYear() === a && fecha.getMonth() === m - 1 && fecha.getDate() === d;
}

/** Límites de moneda (SUP-09) listos para propagar en las reglas. */
export const LIMITES_MONTO = { minimo: REGLAS_NEGOCIO.MONTO_MINIMO, maximo: REGLAS_NEGOCIO.MONTO_MAXIMO } as const;

/** Límites de talla (SUP-07). */
export const LIMITES_TALLA = {
  minimo: REGLAS_NEGOCIO.TALLA_MIN,
  maximo: REGLAS_NEGOCIO.TALLA_MAX,
  paso: REGLAS_NEGOCIO.TALLA_PASO,
} as const;

export const MENSAJE_MONTO = 'Captura un monto con máximo 2 decimales.';
export const MENSAJE_TELEFONO = 'Escribe exactamente 10 dígitos, sin espacios ni lada internacional.';
export const MENSAJE_CONTRASENA = 'La contraseña debe tener entre 8 y 64 caracteres, con al menos una mayúscula, una minúscula y un número.';
export const MENSAJE_CORREO = 'Escribe un correo electrónico válido (ej. correo@ejemplo.com).';
export const MENSAJE_NOMBRE_PERSONA = 'Usa solo letras, espacios, punto y apóstrofo.';
export const MENSAJE_TALLA = 'La talla va de 12 a 32, en medios números (ej. 25 o 25.5).';
