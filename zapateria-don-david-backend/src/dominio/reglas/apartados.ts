/** Reglas puras de apartados y abonos (encargo §4.3). Montos en centavos. */
import { type Centavos, formatearPesos, porcentajeDe } from '../comunes/dinero.js';
import { ErrorConflictoNegocio, ErrorValidacion } from '../errores/errores.js';
import type { Apartado, EstadoApartado } from '../entidades/apartado.js';

/** Un apartado reserva exactamente 1 unidad. */
export const UNIDADES_POR_APARTADO = 1;

/** anticipo_minimo = redondear(precio_total × pct_anticipo_minimo / 100). */
export function calcularAnticipoMinimo(precioTotal: Centavos, pctAnticipoMinimo: number): Centavos {
  return porcentajeDe(precioTotal, pctAnticipoMinimo);
}

/** saldo_restante = precio_total − total_abonado (nunca negativo si las reglas se respetan). */
export function calcularSaldoRestante(precioTotal: Centavos, totalAbonado: Centavos): Centavos {
  return precioTotal - totalAbonado;
}

/** porcentaje_avance = total_abonado / precio_total × 100, con 2 decimales. */
export function calcularPorcentajeAvance(totalAbonado: Centavos, precioTotal: Centavos): number {
  if (precioTotal <= 0) return 0;
  return Math.round((totalAbonado / precioTotal) * 10_000) / 100;
}

/** Valida el anticipo inicial. Devuelve el mensaje de error o `null`. */
export function validarAnticipoInicial(
  precioTotal: Centavos,
  anticipo: Centavos,
  pctAnticipoMinimo: number,
): string | null {
  const minimo = calcularAnticipoMinimo(precioTotal, pctAnticipoMinimo);
  if (anticipo < minimo) {
    return `El anticipo debe ser de al menos ${formatearPesos(minimo)} (${pctAnticipoMinimo} % del precio).`;
  }
  if (anticipo > precioTotal) {
    return `El anticipo no puede ser mayor que el precio total (${formatearPesos(precioTotal)}).`;
  }
  return null;
}

const TRANSICIONES_APARTADO: Readonly<Record<EstadoApartado, readonly EstadoApartado[]>> = {
  VIGENTE: ['LIQUIDADO', 'CANCELADO'],
  LIQUIDADO: [],
  CANCELADO: [],
};

export function esTransicionApartadoValida(actual: EstadoApartado, nuevo: EstadoApartado): boolean {
  return TRANSICIONES_APARTADO[actual].includes(nuevo);
}

/** Lanza 409 si la transición no es VIGENTE → LIQUIDADO | CANCELADO. */
export function asegurarTransicionApartado(apartado: Pick<Apartado, 'estado' | 'folio'>, nuevo: EstadoApartado): void {
  if (!esTransicionApartadoValida(apartado.estado, nuevo)) {
    throw new ErrorConflictoNegocio(
      `El apartado ${apartado.folio} está ${apartado.estado} y no puede pasar a ${nuevo}.`,
    );
  }
}

export interface ResultadoAbono {
  total_abonado: Centavos;
  saldo_restante: Centavos;
  estado: EstadoApartado;
}

/**
 * Aplica un abono: exige estado VIGENTE (409) y `0 < monto <= saldo_restante` (400 en `monto`).
 * Si el saldo queda en 0, el estado pasa a LIQUIDADO automáticamente (hallazgo 7.7).
 */
export function aplicarAbono(
  apartado: Pick<Apartado, 'estado' | 'folio' | 'precio_total' | 'total_abonado' | 'saldo_restante'>,
  monto: Centavos,
): ResultadoAbono {
  if (apartado.estado !== 'VIGENTE') {
    throw new ErrorConflictoNegocio(
      `El apartado ${apartado.folio} está ${apartado.estado}: solo se aceptan abonos en apartados vigentes.`,
    );
  }
  if (monto <= 0) {
    throw new ErrorValidacion('Revisa los campos marcados.', { monto: ['El abono debe ser mayor a 0.'] });
  }
  if (monto > apartado.saldo_restante) {
    throw new ErrorValidacion('Revisa los campos marcados.', {
      monto: [`El abono no puede ser mayor al saldo restante (${formatearPesos(apartado.saldo_restante)}).`],
    });
  }
  const totalAbonado = apartado.total_abonado + monto;
  const saldo = calcularSaldoRestante(apartado.precio_total, totalAbonado);
  return { total_abonado: totalAbonado, saldo_restante: saldo, estado: saldo === 0 ? 'LIQUIDADO' : 'VIGENTE' };
}
