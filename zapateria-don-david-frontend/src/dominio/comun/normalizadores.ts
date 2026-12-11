import { ErrorValidacion } from '../errores';
import { redondearMoneda } from './dinero';
import { aFechaCorta } from './fechas';
import type { FechaCorta, FechaISO } from './tipos';

/**
 * Conversores tolerantes usados por los normalizadores de entidades.
 * Aceptan lo que llegue de la API, de los mocks o del almacenamiento local
 * (números como texto, booleanos como 0/1, nulos) y devuelven tipos limpios.
 */

export type Crudo = Record<string, unknown>;

export function comoObjeto(valor: unknown, entidad: string): Crudo {
  if (valor !== null && typeof valor === 'object' && !Array.isArray(valor)) return valor as Crudo;
  throw new ErrorValidacion(`Los datos recibidos de ${entidad} no son válidos.`);
}

export function texto(valor: unknown, porDefecto = ''): string {
  if (valor === null || valor === undefined) return porDefecto;
  return String(valor).trim();
}

export function textoONulo(valor: unknown): string | null {
  const t = texto(valor);
  return t === '' ? null : t;
}

export function numero(valor: unknown, porDefecto = 0): number {
  const n =
    typeof valor === 'number' ? valor : typeof valor === 'string' && valor.trim() !== '' ? Number(valor) : NaN;
  return Number.isFinite(n) ? n : porDefecto;
}

export function numeroONulo(valor: unknown): number | null {
  if (valor === null || valor === undefined || valor === '') return null;
  const n = numero(valor, NaN);
  return Number.isFinite(n) ? n : null;
}

export function entero(valor: unknown, porDefecto = 0): number {
  return Math.trunc(numero(valor, porDefecto));
}

export function moneda(valor: unknown, porDefecto = 0): number {
  return redondearMoneda(numero(valor, porDefecto));
}

export function monedaONula(valor: unknown): number | null {
  const n = numeroONulo(valor);
  return n === null ? null : redondearMoneda(n);
}

export function booleano(valor: unknown, porDefecto = false): boolean {
  if (typeof valor === 'boolean') return valor;
  if (valor === 'true' || valor === 1 || valor === '1') return true;
  if (valor === 'false' || valor === 0 || valor === '0') return false;
  return porDefecto;
}

export function fechaISO(valor: unknown, porDefecto?: FechaISO): FechaISO {
  const t = texto(valor);
  const d = t ? new Date(t) : null;
  if (d && !Number.isNaN(d.getTime())) return d.toISOString();
  return porDefecto ?? new Date().toISOString();
}

export function fechaISOONula(valor: unknown): FechaISO | null {
  const t = texto(valor);
  if (!t) return null;
  const d = new Date(t);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function fechaCorta(valor: unknown): FechaCorta {
  const t = texto(valor);
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
  return aFechaCorta(fechaISO(t));
}

/** Devuelve `valor` si es una de las opciones permitidas; si no, `porDefecto`. */
export function unoDe<T extends string>(valor: unknown, opciones: readonly T[], porDefecto: T): T {
  const t = texto(valor).toUpperCase();
  return (opciones as readonly string[]).includes(t) ? (t as T) : porDefecto;
}

/** Como `unoDe`, pero lanza `ErrorValidacion` si el valor no es una opción permitida. */
export function unoDeEstricto<T extends string>(valor: unknown, opciones: readonly T[], campo: string): T {
  const t = texto(valor).toUpperCase();
  if ((opciones as readonly string[]).includes(t)) return t as T;
  throw new ErrorValidacion(`Valor no permitido en ${campo}.`, { [campo]: `Valor no permitido: «${t}».` });
}

export function lista<T>(valor: unknown, normalizar: (elemento: unknown) => T): T[] {
  return Array.isArray(valor) ? valor.map(normalizar) : [];
}

/** "flexi" → "Flexi"; "andrea shoes" → "Andrea shoes". */
export function mayusculaInicial(valor: string): string {
  const t = valor.trim();
  return t ? t.charAt(0).toLocaleUpperCase('es-MX') + t.slice(1) : t;
}

/** Deja solo dígitos (teléfonos). */
export function soloDigitos(valor: unknown): string {
  return texto(valor).replace(/\D/g, '');
}
