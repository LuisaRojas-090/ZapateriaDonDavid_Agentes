import type { Centavos } from '../comunes/dinero.js';
import {
  comoRegistro,
  leerArreglo,
  leerDinero,
  leerEnum,
  leerFecha,
  leerFechaOpcional,
  leerTexto,
  leerTextoOpcional,
} from '../comunes/normalizacion.js';
import { type DetalleVenta, normalizarDetalleVenta } from './detalle_venta.js';

/**
 * Métodos de pago. La tarjeta SOLO se registra como cobro hecho en una terminal física
 * externa (`TERMINAL_EXTERNA`); el sistema no procesa ningún pago.
 */
export const METODOS_PAGO = ['EFECTIVO', 'TRANSFERENCIA', 'TERMINAL_EXTERNA'] as const;
export type MetodoPago = (typeof METODOS_PAGO)[number];

/** v1: COMPLETADA → DEVUELTA (devolución total, una sola vez). */
export const ESTADOS_VENTA = ['COMPLETADA', 'DEVUELTA'] as const;
export type EstadoVenta = (typeof ESTADOS_VENTA)[number];

/** Venta. Su ticket es un comprobante interno NO fiscal. */
export interface Venta {
  id: string;
  folio: string;
  sucursal_id: string;
  vendedor_id: string;
  cliente_id: string | null;
  metodo_pago: MetodoPago;
  subtotal: Centavos;
  descuento: Centavos;
  total: Centavos;
  estado: EstadoVenta;
  operacion_offline_uuid: string | null;
  fecha: Date;
  devuelta_en: Date | null;
  devuelta_por: string | null;
  motivo_devolucion: string | null;
  detalles: DetalleVenta[];
}

export function normalizarVenta(valor: unknown): Venta {
  const r = comoRegistro(valor, 'Venta');
  return {
    id: leerTexto(r, 'id', 'Venta'),
    folio: leerTexto(r, 'folio', 'Venta'),
    sucursal_id: leerTexto(r, 'sucursal_id', 'Venta'),
    vendedor_id: leerTexto(r, 'vendedor_id', 'Venta'),
    cliente_id: leerTextoOpcional(r, 'cliente_id', 'Venta'),
    metodo_pago: leerEnum(r, 'metodo_pago', METODOS_PAGO, 'Venta'),
    subtotal: leerDinero(r, 'subtotal', 'Venta'),
    descuento: leerDinero(r, 'descuento', 'Venta'),
    total: leerDinero(r, 'total', 'Venta'),
    estado: leerEnum(r, 'estado', ESTADOS_VENTA, 'Venta'),
    operacion_offline_uuid: leerTextoOpcional(r, 'operacion_offline_uuid', 'Venta'),
    fecha: leerFecha(r, 'fecha', 'Venta'),
    devuelta_en: leerFechaOpcional(r, 'devuelta_en', 'Venta'),
    devuelta_por: leerTextoOpcional(r, 'devuelta_por', 'Venta'),
    motivo_devolucion: leerTextoOpcional(r, 'motivo_devolucion', 'Venta'),
    detalles: leerArreglo(r, 'detalles', 'Venta', normalizarDetalleVenta),
  };
}
