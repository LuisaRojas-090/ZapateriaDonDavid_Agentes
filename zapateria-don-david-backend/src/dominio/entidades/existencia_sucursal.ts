import { comoRegistro, leerEntero, leerFecha, leerTexto } from '../comunes/normalizacion.js';

/** Unidades de un calzado en una sucursal. `cantidad >= 0` (CHECK en BD, agente 03). */
export interface ExistenciaSucursal {
  id: string;
  sucursal_id: string;
  calzado_id: string;
  cantidad: number;
  actualizado_en: Date | null;
}

export function normalizarExistenciaSucursal(valor: unknown): ExistenciaSucursal {
  const r = comoRegistro(valor, 'ExistenciaSucursal');
  return {
    id: leerTexto(r, 'id', 'ExistenciaSucursal'),
    sucursal_id: leerTexto(r, 'sucursal_id', 'ExistenciaSucursal'),
    calzado_id: leerTexto(r, 'calzado_id', 'ExistenciaSucursal'),
    cantidad: leerEntero(r, 'cantidad', 'ExistenciaSucursal'),
    actualizado_en: r['actualizado_en'] ? leerFecha(r, 'actualizado_en', 'ExistenciaSucursal') : null,
  };
}
