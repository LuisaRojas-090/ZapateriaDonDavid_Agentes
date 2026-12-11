/**
 * Dinero dentro del dominio (encargo §4.7).
 *
 * - Todos los montos se calculan en CENTAVOS ENTEROS para evitar errores de redondeo.
 * - En el JSON viajan como número decimal con 2 cifras (1299.50); la conversión la hacen
 *   los normalizadores (entrada) y los serializadores DTO (salida, con `centavosAPesos`).
 * - PostgreSQL `NUMERIC` llega desde `pg` como `string`: `textoACentavos` lo convierte sin
 *   pasar por coma flotante.
 */

/** Monto expresado en centavos enteros (MXN). */
export type Centavos = number;

const PATRON_DECIMAL = /^(-)?(\d+)(?:\.(\d{1,2}))?$/;

/** Convierte un texto decimal ("1299.50", "15", "-3.5") a centavos enteros sin coma flotante. */
export function textoACentavos(texto: string): Centavos | null {
  const coincidencia = PATRON_DECIMAL.exec(texto.trim());
  if (!coincidencia) return null;
  const negativo = coincidencia[1] === '-';
  const enteros = Number(coincidencia[2] ?? '0');
  const fraccion = Number((coincidencia[3] ?? '').padEnd(2, '0') || '0');
  const centavos = enteros * 100 + fraccion;
  return negativo ? -centavos : centavos;
}

/** Convierte pesos (número del JSON, máximo 2 decimales) a centavos enteros. */
export function pesosACentavos(pesos: number): Centavos {
  return Math.round(pesos * 100);
}

/** Convierte centavos a pesos para serializar en JSON (1299.5 → se muestra como 1299.50). */
export function centavosAPesos(centavos: Centavos): number {
  return Math.round(centavos) / 100;
}

/** Indica si un número de pesos tiene como máximo 2 cifras decimales. */
export function tieneMaximoDosDecimales(pesos: number): boolean {
  return Number.isFinite(pesos) && Math.abs(pesos * 100 - Math.round(pesos * 100)) < 1e-6;
}

/** Porcentaje de un monto, redondeado al centavo más cercano. */
export function porcentajeDe(centavos: Centavos, porcentaje: number): Centavos {
  return Math.round((centavos * porcentaje) / 100);
}

/** Suma una lista de montos en centavos. */
export function sumarCentavos(montos: readonly Centavos[]): Centavos {
  return montos.reduce((acumulado, monto) => acumulado + monto, 0);
}

/** Formato legible para mensajes de error en español: 1299.5 → "$1,299.50". */
export function formatearPesos(centavos: Centavos): string {
  const pesos = centavosAPesos(centavos);
  return `$${pesos.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
