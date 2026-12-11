import { aCentavos, redondearMoneda, textoMoneda } from '../comun/dinero';
import { sumarDias } from '../comun/fechas';
import type { FechaISO } from '../comun/tipos';
import type { Apartado, EstadoApartado } from '../entidades/Apartado';
import { REGLAS_NEGOCIO } from './constantes';

/** SUP-01: anticipo mínimo = 20 % del precio total, redondeado hacia arriba al centavo. */
export function calcularAnticipoMinimo(precioTotal: number): number {
  return Math.ceil((aCentavos(precioTotal) * REGLAS_NEGOCIO.PORCENTAJE_ANTICIPO_MINIMO) / 100) / 100;
}

export function calcularSaldoRestante(precioTotal: number, totalAbonado: number): number {
  return Math.max(0, redondearMoneda(precioTotal - totalAbonado));
}

/** SUP-02: fecha límite = creación + 30 días naturales. */
export function calcularFechaLimite(fechaCreacion: FechaISO): FechaISO {
  return sumarDias(fechaCreacion, REGLAS_NEGOCIO.DIAS_VIGENCIA_APARTADO);
}

export function estadoSegunSaldo(saldoRestante: number): EstadoApartado {
  return aCentavos(saldoRestante) === 0 ? 'LIQUIDADO' : 'VIGENTE';
}

export function estaVencido(apartado: Pick<Apartado, 'estado' | 'fecha_limite'>, ahora: Date = new Date()): boolean {
  return apartado.estado === 'VIGENTE' && new Date(apartado.fecha_limite).getTime() < ahora.getTime();
}

/** Regla cruzada F13: anticipo entre el 20 % y el 100 % del precio. */
export function validarAnticipo(anticipo: number, precioTotal: number): string | null {
  const minimo = calcularAnticipoMinimo(precioTotal);
  if (aCentavos(anticipo) < aCentavos(minimo)) {
    return `El anticipo mínimo es de ${textoMoneda(minimo)} (${REGLAS_NEGOCIO.PORCENTAJE_ANTICIPO_MINIMO} % del precio).`;
  }
  if (aCentavos(anticipo) > aCentavos(precioTotal)) {
    return `El anticipo no puede ser mayor que el precio del apartado (${textoMoneda(precioTotal)}).`;
  }
  return null;
}

/** Regla cruzada F14: solo apartados VIGENTE y sin exceder el saldo. */
export function validarAbono(apartado: Pick<Apartado, 'estado' | 'saldo_restante'>, monto: number): string | null {
  if (apartado.estado !== 'VIGENTE') return 'Solo se pueden registrar abonos en apartados vigentes.';
  if (aCentavos(monto) > aCentavos(apartado.saldo_restante)) {
    return `El abono no puede superar el saldo restante (${textoMoneda(apartado.saldo_restante)}).`;
  }
  return null;
}
