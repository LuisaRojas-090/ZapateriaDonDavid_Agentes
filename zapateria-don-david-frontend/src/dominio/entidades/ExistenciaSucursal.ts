import { comoObjeto, entero, texto } from '../comun/normalizadores';
import type { Id } from '../comun/tipos';

/**
 * Stock de un calzado en una sucursal.
 * - `cantidad`: pares disponibles para vender, apartar o traspasar (nunca negativa).
 * - `cantidad_apartada`: pares reservados por apartados VIGENTE (no se pueden vender).
 */
export interface ExistenciaSucursal {
  id: Id;
  sucursal_id: Id;
  calzado_id: Id;
  cantidad: number;
  cantidad_apartada: number;
}

export function normalizarExistenciaSucursal(crudo: unknown): ExistenciaSucursal {
  const o = comoObjeto(crudo, 'existencia');
  return {
    id: texto(o.id),
    sucursal_id: texto(o.sucursal_id),
    calzado_id: texto(o.calzado_id),
    cantidad: Math.max(0, entero(o.cantidad)),
    cantidad_apartada: Math.max(0, entero(o.cantidad_apartada)),
  };
}
