import type { TipoMovimiento } from '../entidades/MovimientoAlmacen';

/** Valida que haya existencia suficiente en la sucursal antes de vender, apartar, traspasar o dar de baja. */
export function validarStockDisponible(disponible: number, solicitada: number): string | null {
  if (solicitada <= disponible) return null;
  if (disponible <= 0) return 'No hay existencia disponible de este artículo en la sucursal.';
  return `Solo hay ${disponible} ${disponible === 1 ? 'par disponible' : 'pares disponibles'} en la sucursal.`;
}

/** Efecto de un movimiento de almacén sobre el stock de la talla de origen. */
export function efectoMovimiento(tipo: TipoMovimiento): 'SUMA' | 'RESTA' {
  return tipo === 'ENTRADA' ? 'SUMA' : 'RESTA';
}

/** ¿El movimiento necesita validar existencia suficiente? (merma, dañado y cambio de talla restan). */
export function movimientoRequiereExistencia(tipo: TipoMovimiento): boolean {
  return efectoMovimiento(tipo) === 'RESTA';
}
