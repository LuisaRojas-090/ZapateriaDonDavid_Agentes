import { aCentavos, redondearMoneda, textoMoneda } from '../comun/dinero';
import type { Calzado } from '../entidades/Calzado';

type PreciosCalzado = Pick<Calzado, 'precio_publico' | 'precio_minimo' | 'precio_fijo'>;

/** Regla cruzada F06/F07: `precio_minimo <= precio_publico`. */
export function validarRelacionPrecios(precioPublico: number, precioMinimo: number): string | null {
  return aCentavos(precioMinimo) > aCentavos(precioPublico)
    ? 'El precio mínimo no puede ser mayor que el precio al público.'
    : null;
}

export function precioConRebaja(precioPublico: number, porcentajeRebaja: number): number {
  return redondearMoneda(precioPublico * (1 - porcentajeRebaja / 100));
}

/**
 * Tope de rebaja aplicable a un artículo en una sucursal (SUP-03, SUP-04):
 * 0 si es precio fijo; si no, el menor entre el tope de la sucursal y el que
 * mantiene el precio resultante en o por encima de `precio_minimo`.
 */
export function porcentajeRebajaMaximo(calzado: PreciosCalzado, porcentajeSucursal: number): number {
  if (calzado.precio_fijo || calzado.precio_publico <= 0) return 0;
  const porMinimo = ((calzado.precio_publico - calzado.precio_minimo) / calzado.precio_publico) * 100;
  const tope = Math.min(porcentajeSucursal, Math.floor(porMinimo * 100) / 100);
  return Math.max(0, tope);
}

/** Valida una rebaja de punto de venta. Devuelve el mensaje de error o `null`. */
export function validarRebaja(calzado: PreciosCalzado, porcentajeRebaja: number, porcentajeSucursal: number): string | null {
  if (porcentajeRebaja < 0) return 'La rebaja no puede ser negativa.';
  if (porcentajeRebaja === 0) return null;
  if (calzado.precio_fijo) return 'Este artículo tiene precio fijo y no admite rebajas.';
  if (porcentajeRebaja > porcentajeSucursal) {
    return `La rebaja supera el máximo autorizado en esta sucursal (${porcentajeSucursal} %).`;
  }
  const resultante = precioConRebaja(calzado.precio_publico, porcentajeRebaja);
  if (aCentavos(resultante) < aCentavos(calzado.precio_minimo)) {
    return `Con esta rebaja el precio quedaría por debajo del mínimo permitido (${textoMoneda(calzado.precio_minimo)}).`;
  }
  return null;
}
