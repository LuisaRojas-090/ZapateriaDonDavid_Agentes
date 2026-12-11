/** Reglas puras de inventario y movimientos de almacén (encargo §4.4). */
import { ErrorConflictoNegocio } from '../errores/errores.js';
import { type Calzado, claveModeloSinTalla } from '../entidades/calzado.js';
import type { TipoMovimiento } from '../entidades/movimiento_almacen.js';

/** Tipos de movimiento que restan stock de la sucursal (requieren existencia suficiente). */
export const TIPOS_MOVIMIENTO_QUE_RESTAN: readonly TipoMovimiento[] = ['MERMA', 'DANADO', 'CAMBIO_TALLA'];

export function movimientoRestaStock(tipo: TipoMovimiento): boolean {
  return TIPOS_MOVIMIENTO_QUE_RESTAN.includes(tipo);
}

export interface EfectoEnStock {
  /** Variación de unidades del calzado de origen. */
  origen: number;
  /** Variación de unidades del calzado destino (solo CAMBIO_TALLA). */
  destino: number;
}

/** ENTRADA suma; MERMA y DANADO restan; CAMBIO_TALLA resta en origen y suma en destino. */
export function efectoMovimientoEnStock(tipo: TipoMovimiento, cantidad: number): EfectoEnStock {
  switch (tipo) {
    case 'ENTRADA':
      return { origen: cantidad, destino: 0 };
    case 'MERMA':
    case 'DANADO':
      return { origen: -cantidad, destino: 0 };
    case 'CAMBIO_TALLA':
      return { origen: -cantidad, destino: cantidad };
  }
}

/**
 * Lanza 409 si el stock disponible no alcanza. Se usa al vender, apartar, registrar
 * MERMA/DANADO/CAMBIO_TALLA y autorizar traspasos.
 */
export function asegurarStockSuficiente(
  disponible: number,
  requerido: number,
  contexto: { campo?: string; descripcion?: string } = {},
): void {
  if (requerido > disponible) {
    const articulo = contexto.descripcion ? ` de ${contexto.descripcion}` : '';
    const mensaje = `Stock insuficiente${articulo}: hay ${disponible} y se requieren ${requerido}.`;
    throw new ErrorConflictoNegocio(mensaje, contexto.campo ? { [contexto.campo]: [mensaje] } : undefined);
  }
}

/** CAMBIO_TALLA: el destino debe ser el mismo modelo y color con OTRA talla. Devuelve error o `null`. */
export function validarCambioTalla(
  origen: Pick<Calzado, 'id' | 'marca' | 'modelo' | 'color' | 'talla'>,
  destino: Pick<Calzado, 'id' | 'marca' | 'modelo' | 'color' | 'talla'>,
): string | null {
  if (origen.id === destino.id || origen.talla === destino.talla) {
    return 'La talla destino debe ser diferente de la talla de origen.';
  }
  if (claveModeloSinTalla(origen) !== claveModeloSinTalla(destino)) {
    return 'El calzado destino debe ser de la misma marca, modelo y color que el de origen.';
  }
  return null;
}

/** Descripción legible de un SKU para mensajes: "Flexi 1201 Negro talla 25.5". */
export function describirCalzado(calzado: Pick<Calzado, 'marca' | 'modelo' | 'color' | 'talla'>): string {
  return `${calzado.marca} ${calzado.modelo} ${calzado.color} talla ${calzado.talla}`;
}
