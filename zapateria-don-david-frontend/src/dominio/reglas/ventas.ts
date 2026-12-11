import { aCentavos, redondearMoneda, textoMoneda } from '../comun/dinero';
import type { Calzado } from '../entidades/Calzado';
import { describirCalzado } from '../entidades/Calzado';
import type { DetalleVenta } from '../entidades/Venta';
import { precioConRebaja } from './precios';

export interface CalculoRenglon {
  descripcion: string;
  cantidad: number;
  precio_unitario: number;
  porcentaje_rebaja: number;
  precio_final_unitario: number;
  importe_bruto: number;
  descuento: number;
  importe: number;
}

export interface TotalesVenta {
  subtotal: number;
  descuento: number;
  total: number;
  pares: number;
}

export function calcularRenglon(calzado: Calzado, cantidad: number, porcentajeRebaja: number): CalculoRenglon {
  const precioFinal = precioConRebaja(calzado.precio_publico, porcentajeRebaja);
  const importeBruto = redondearMoneda(calzado.precio_publico * cantidad);
  const importe = redondearMoneda(precioFinal * cantidad);
  return {
    descripcion: describirCalzado(calzado),
    cantidad,
    precio_unitario: calzado.precio_publico,
    porcentaje_rebaja: porcentajeRebaja,
    precio_final_unitario: precioFinal,
    importe_bruto: importeBruto,
    descuento: redondearMoneda(importeBruto - importe),
    importe,
  };
}

export function calcularTotalesVenta(renglones: Pick<CalculoRenglon, 'importe_bruto' | 'descuento' | 'importe' | 'cantidad'>[]): TotalesVenta {
  const subtotal = renglones.reduce((s, r) => s + aCentavos(r.importe_bruto), 0) / 100;
  const descuento = renglones.reduce((s, r) => s + aCentavos(r.descuento), 0) / 100;
  const total = renglones.reduce((s, r) => s + aCentavos(r.importe), 0) / 100;
  const pares = renglones.reduce((s, r) => s + r.cantidad, 0);
  return { subtotal, descuento, total, pares };
}

export function calcularCambio(total: number, montoRecibido: number): number {
  return Math.max(0, redondearMoneda(montoRecibido - total));
}

/** Regla cruzada F11: en efectivo, lo recibido debe cubrir el total. */
export function validarMontoRecibido(total: number, montoRecibido: number): string | null {
  return aCentavos(montoRecibido) < aCentavos(total)
    ? `El monto recibido debe cubrir el total de la venta (${textoMoneda(total)}).`
    : null;
}

export function cantidadDevolvible(detalle: Pick<DetalleVenta, 'cantidad' | 'cantidad_devuelta'>): number {
  return Math.max(0, detalle.cantidad - detalle.cantidad_devuelta);
}

export function montoDevolucion(detalle: Pick<DetalleVenta, 'precio_final_unitario'>, cantidad: number): number {
  return redondearMoneda(detalle.precio_final_unitario * cantidad);
}

/** Folio con prefijo y consecutivo a 6 dígitos: `V-000123`, `A-000045`, `T-000007`. */
export function formatearFolio(prefijo: 'V' | 'A' | 'T' | 'OFF', consecutivo: number): string {
  return `${prefijo}-${String(consecutivo).padStart(6, '0')}`;
}
