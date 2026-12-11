/**
 * Serializadores de salida del territorio de catálogos (agente 05).
 *
 * - Dentro del sistema los montos viven en CENTAVOS; en el JSON viajan en PESOS con 2
 *   decimales (`centavosAPesos`). La conversión se hace aquí, una sola vez.
 * - El calzado se sanitiza por rol con `sanitizarCalzadoPorRol`: VENDEDOR y ALMACENISTA
 *   nunca reciben `costo_adquisicion` ni `margen_utilidad`. El interceptor HTTP
 *   `interceptorSanitizacionCostos` es la segunda barrera, no la primera.
 */
import {
  calcularMargenUtilidad,
  centavosAPesos,
  sanitizarCalzadoPorRol,
  type AbonoApartado,
  type Apartado,
  type Calzado,
  type CalzadoSegunRol,
  type RolUsuario,
} from '../../../dominio/index.js';
import type {
  ClienteConApartados,
  ClienteConResumen,
  HistorialPrecioDetallado,
} from '../../puertos/index.js';

/** Calzado con montos en pesos y el margen calculado (antes de sanitizar). */
export type CalzadoEnPesos<T extends Calzado> = T & { margen_utilidad: number };

export type CalzadoDto<T extends Calzado = Calzado> = CalzadoSegunRol<CalzadoEnPesos<T>>;

function calzadoEnPesos<T extends Calzado>(calzado: T): CalzadoEnPesos<T> {
  return {
    ...calzado,
    costo_adquisicion: centavosAPesos(calzado.costo_adquisicion),
    precio_publico: centavosAPesos(calzado.precio_publico),
    precio_minimo: centavosAPesos(calzado.precio_minimo),
    margen_utilidad: centavosAPesos(calcularMargenUtilidad(calzado)),
  };
}

/** Vista de un calzado para el rol: completa (DUENO, GERENTE) o sin costos ni margen. */
export function calzadoParaRol<T extends Calzado>(calzado: T, rol: RolUsuario): CalzadoDto<T> {
  return sanitizarCalzadoPorRol(calzadoEnPesos(calzado), rol);
}

export function historialADto(registro: HistorialPrecioDetallado): HistorialPrecioDetallado {
  return {
    ...registro,
    precio_anterior: centavosAPesos(registro.precio_anterior),
    precio_nuevo: centavosAPesos(registro.precio_nuevo),
    precio_minimo_anterior:
      registro.precio_minimo_anterior === null ? null : centavosAPesos(registro.precio_minimo_anterior),
    precio_minimo_nuevo: centavosAPesos(registro.precio_minimo_nuevo),
  };
}

export function clienteConResumenADto(cliente: ClienteConResumen): ClienteConResumen {
  return { ...cliente, saldo_pendiente_total: centavosAPesos(cliente.saldo_pendiente_total) };
}

function abonoADto(abono: AbonoApartado): AbonoApartado {
  return { ...abono, monto: centavosAPesos(abono.monto) };
}

function apartadoADto(apartado: Apartado & { abonos: AbonoApartado[] }): Apartado & { abonos: AbonoApartado[] } {
  return {
    ...apartado,
    precio_total: centavosAPesos(apartado.precio_total),
    anticipo_minimo: centavosAPesos(apartado.anticipo_minimo),
    total_abonado: centavosAPesos(apartado.total_abonado),
    saldo_restante: centavosAPesos(apartado.saldo_restante),
    abonos: apartado.abonos.map(abonoADto),
  };
}

export function clienteConApartadosADto(cliente: ClienteConApartados): ClienteConApartados {
  return {
    ...cliente,
    apartados: cliente.apartados.map(apartadoADto),
    saldo_pendiente_total: centavosAPesos(cliente.saldo_pendiente_total),
  };
}
