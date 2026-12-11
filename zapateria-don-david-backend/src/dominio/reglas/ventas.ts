/** Reglas puras de ventas y devoluciones (encargo §4.2). */
import { type Centavos, sumarCentavos } from '../comunes/dinero.js';
import { ErrorConflictoNegocio } from '../errores/errores.js';
import type { EstadoVenta, Venta } from '../entidades/venta.js';

export interface LineaParaTotales {
  precio_publico: Centavos;
  precio_final: Centavos;
  cantidad: number;
}

export interface TotalesVenta {
  subtotal: Centavos;
  descuento: Centavos;
  total: Centavos;
}

/**
 * subtotal  = Σ(precio_publico × cantidad)
 * descuento = Σ((precio_publico − precio_final) × cantidad)
 * total     = subtotal − descuento
 */
export function calcularTotalesVenta(lineas: readonly LineaParaTotales[]): TotalesVenta {
  const subtotal = sumarCentavos(lineas.map((l) => l.precio_publico * l.cantidad));
  const descuento = sumarCentavos(lineas.map((l) => (l.precio_publico - l.precio_final) * l.cantidad));
  return { subtotal, descuento, total: subtotal - descuento };
}

const TRANSICIONES_VENTA: Readonly<Record<EstadoVenta, readonly EstadoVenta[]>> = {
  COMPLETADA: ['DEVUELTA'],
  DEVUELTA: [],
};

export function esTransicionVentaValida(actual: EstadoVenta, nuevo: EstadoVenta): boolean {
  return TRANSICIONES_VENTA[actual].includes(nuevo);
}

/** v1: devolución TOTAL y una sola vez. Lanza 409 si la venta ya fue devuelta. */
export function asegurarVentaDevolvible(venta: Pick<Venta, 'estado' | 'folio'>): void {
  if (!esTransicionVentaValida(venta.estado, 'DEVUELTA')) {
    throw new ErrorConflictoNegocio(`La venta ${venta.folio} ya fue devuelta y no admite otra devolución.`);
  }
}

/**
 * Agrupa las cantidades por calzado (una venta puede repetir un SKU en varias líneas), para
 * verificar el stock una sola vez por artículo.
 */
export function cantidadesPorCalzado(lineas: readonly { calzado_id: string; cantidad: number }[]): Map<string, number> {
  const mapa = new Map<string, number>();
  for (const linea of lineas) mapa.set(linea.calzado_id, (mapa.get(linea.calzado_id) ?? 0) + linea.cantidad);
  return mapa;
}
