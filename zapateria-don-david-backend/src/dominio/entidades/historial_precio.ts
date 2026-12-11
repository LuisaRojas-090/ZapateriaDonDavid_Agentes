import type { Centavos } from '../comunes/dinero.js';
import {
  comoRegistro,
  leerDinero,
  leerDineroOpcional,
  leerFecha,
  leerTexto,
  leerTextoOpcional,
} from '../comunes/normalizacion.js';

/** Bitácora de cambios de precio con auditoría de usuario y sucursal (hallazgo 7.12). */
export interface HistorialPrecio {
  id: string;
  calzado_id: string;
  usuario_id: string;
  /** Sucursal desde la que se hizo el cambio (la del token o la activa del Dueño). */
  sucursal_id: string | null;
  precio_anterior: Centavos;
  precio_nuevo: Centavos;
  precio_minimo_anterior: Centavos | null;
  precio_minimo_nuevo: Centavos;
  motivo: string;
  fecha: Date;
}

export function normalizarHistorialPrecio(valor: unknown): HistorialPrecio {
  const r = comoRegistro(valor, 'HistorialPrecio');
  return {
    id: leerTexto(r, 'id', 'HistorialPrecio'),
    calzado_id: leerTexto(r, 'calzado_id', 'HistorialPrecio'),
    usuario_id: leerTexto(r, 'usuario_id', 'HistorialPrecio'),
    sucursal_id: leerTextoOpcional(r, 'sucursal_id', 'HistorialPrecio'),
    precio_anterior: leerDinero(r, 'precio_anterior', 'HistorialPrecio'),
    precio_nuevo: leerDinero(r, 'precio_nuevo', 'HistorialPrecio'),
    precio_minimo_anterior: leerDineroOpcional(r, 'precio_minimo_anterior', 'HistorialPrecio'),
    precio_minimo_nuevo: leerDinero(r, 'precio_minimo_nuevo', 'HistorialPrecio'),
    motivo: leerTexto(r, 'motivo', 'HistorialPrecio'),
    fecha: leerFecha(r, 'fecha', 'HistorialPrecio'),
  };
}
