/**
 * Fechas del dominio (encargo §4.7).
 *
 * - En el JSON viajan como ISO 8601 en UTC.
 * - El "día de negocio" (corte de caja, folios) se calcula en la zona America/Mexico_City.
 */

export const ZONA_HORARIA_NEGOCIO = 'America/Mexico_City';

/** Fecha de calendario "AAAA-MM-DD". */
export type FechaCalendario = string;

export const PATRON_FECHA_CALENDARIO = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

const formateadorDiaNegocio = new Intl.DateTimeFormat('en-CA', {
  timeZone: ZONA_HORARIA_NEGOCIO,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Día de negocio (zona America/Mexico_City) de un instante, en formato "AAAA-MM-DD". */
export function diaDeNegocio(instante: Date): FechaCalendario {
  const partes = formateadorDiaNegocio.formatToParts(instante);
  const valor = (tipo: Intl.DateTimeFormatPartTypes): string =>
    partes.find((parte) => parte.type === tipo)?.value ?? '';
  return `${valor('year')}-${valor('month')}-${valor('day')}`;
}

/** Igual que `diaDeNegocio` pero sin guiones ("AAAAMMDD"), para los folios. */
export function diaDeNegocioCompacto(instante: Date): string {
  return diaDeNegocio(instante).replaceAll('-', '');
}

/** Serializa una fecha a ISO 8601 UTC. */
export function aIso(fecha: Date): string {
  return fecha.toISOString();
}

/** Indica si un texto es una fecha ISO 8601 interpretable. */
export function esFechaIsoValida(texto: string): boolean {
  return /^\d{4}-\d{2}-\d{2}(T[\d:.]+(Z|[+-]\d{2}:?\d{2})?)?$/.test(texto) && !Number.isNaN(Date.parse(texto));
}

/** Suma minutos a un instante sin mutarlo. */
export function sumarMinutos(instante: Date, minutos: number): Date {
  return new Date(instante.getTime() + minutos * 60_000);
}
