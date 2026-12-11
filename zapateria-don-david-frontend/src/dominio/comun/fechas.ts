import type { FechaCorta, FechaISO } from './tipos';

const dosDigitos = (n: number) => String(n).padStart(2, '0');

/** Fecha local `AAAA-MM-DD` de un instante. */
export function aFechaCorta(fecha: Date | FechaISO): FechaCorta {
  const d = typeof fecha === 'string' ? new Date(fecha) : fecha;
  return `${d.getFullYear()}-${dosDigitos(d.getMonth() + 1)}-${dosDigitos(d.getDate())}`;
}

export function hoy(ahora: Date = new Date()): FechaCorta {
  return aFechaCorta(ahora);
}

export function sumarDias(fecha: FechaISO, dias: number): FechaISO {
  const d = new Date(fecha);
  d.setDate(d.getDate() + dias);
  return d.toISOString();
}

/** Días naturales entre dos fechas cortas (fin − inicio). */
export function diasEntre(inicio: FechaCorta, fin: FechaCorta): number {
  const a = Date.UTC(+inicio.slice(0, 4), +inicio.slice(5, 7) - 1, +inicio.slice(8, 10));
  const b = Date.UTC(+fin.slice(0, 4), +fin.slice(5, 7) - 1, +fin.slice(8, 10));
  return Math.round((b - a) / 86_400_000);
}

/** ¿El instante ISO cae dentro del rango de fechas cortas (inclusivo)? */
export function estaEnRango(fecha: FechaISO, desde?: FechaCorta | null, hasta?: FechaCorta | null): boolean {
  const corta = aFechaCorta(fecha);
  if (desde && corta < desde) return false;
  if (hasta && corta > hasta) return false;
  return true;
}
