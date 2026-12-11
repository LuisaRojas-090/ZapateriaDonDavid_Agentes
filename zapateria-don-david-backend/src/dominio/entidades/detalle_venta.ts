import type { Centavos } from '../comunes/dinero.js';
import { comoRegistro, leerDinero, leerEntero, leerTexto } from '../comunes/normalizacion.js';

/** Línea de una venta. `precio_publico` es el precio de lista vigente al vender. */
export interface DetalleVenta {
  id: string;
  venta_id: string;
  calzado_id: string;
  cantidad: number;
  precio_publico: Centavos;
  /** Precio unitario cobrado tras la rebaja (igual a `precio_publico` si no hubo). */
  precio_final: Centavos;
  /** `precio_final × cantidad`. */
  importe: Centavos;
}

export function normalizarDetalleVenta(valor: unknown): DetalleVenta {
  const r = comoRegistro(valor, 'DetalleVenta');
  const cantidad = leerEntero(r, 'cantidad', 'DetalleVenta');
  const precioFinal = leerDinero(r, 'precio_final', 'DetalleVenta');
  return {
    id: leerTexto(r, 'id', 'DetalleVenta'),
    venta_id: leerTexto(r, 'venta_id', 'DetalleVenta'),
    calzado_id: leerTexto(r, 'calzado_id', 'DetalleVenta'),
    cantidad,
    precio_publico: leerDinero(r, 'precio_publico', 'DetalleVenta'),
    precio_final: precioFinal,
    importe: r['importe'] !== undefined && r['importe'] !== null
      ? leerDinero(r, 'importe', 'DetalleVenta')
      : precioFinal * cantidad,
  };
}
