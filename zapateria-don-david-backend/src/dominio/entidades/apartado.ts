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
import { type AbonoApartado, normalizarAbonoApartado } from './abono_apartado.js';

/** Transiciones válidas: VIGENTE → LIQUIDADO y VIGENTE → CANCELADO. */
export const ESTADOS_APARTADO = ['VIGENTE', 'LIQUIDADO', 'CANCELADO'] as const;
export type EstadoApartado = (typeof ESTADOS_APARTADO)[number];

/** Apartado: reserva 1 unidad de un calzado en la sucursal. */
export interface Apartado {
  id: string;
  folio: string;
  cliente_id: string;
  sucursal_id: string;
  calzado_id: string;
  vendedor_id: string;
  precio_total: Centavos;
  anticipo_minimo: Centavos;
  total_abonado: Centavos;
  /** `precio_total − total_abonado`, siempre `>= 0`. */
  saldo_restante: Centavos;
  estado: EstadoApartado;
  fecha_creacion: Date;
  fecha_limite: Date | null;
  cancelado_en: Date | null;
  motivo_cancelacion: string | null;
  operacion_offline_uuid: string | null;
  abonos: AbonoApartado[];
}

export function normalizarApartado(valor: unknown): Apartado {
  const r = comoRegistro(valor, 'Apartado');
  return {
    id: leerTexto(r, 'id', 'Apartado'),
    folio: leerTexto(r, 'folio', 'Apartado'),
    cliente_id: leerTexto(r, 'cliente_id', 'Apartado'),
    sucursal_id: leerTexto(r, 'sucursal_id', 'Apartado'),
    calzado_id: leerTexto(r, 'calzado_id', 'Apartado'),
    vendedor_id: leerTexto(r, 'vendedor_id', 'Apartado'),
    precio_total: leerDinero(r, 'precio_total', 'Apartado'),
    anticipo_minimo: leerDinero(r, 'anticipo_minimo', 'Apartado'),
    total_abonado: leerDinero(r, 'total_abonado', 'Apartado'),
    saldo_restante: leerDinero(r, 'saldo_restante', 'Apartado'),
    estado: leerEnum(r, 'estado', ESTADOS_APARTADO, 'Apartado'),
    fecha_creacion: leerFecha(r, 'fecha_creacion', 'Apartado'),
    fecha_limite: leerFechaOpcional(r, 'fecha_limite', 'Apartado'),
    cancelado_en: leerFechaOpcional(r, 'cancelado_en', 'Apartado'),
    motivo_cancelacion: leerTextoOpcional(r, 'motivo_cancelacion', 'Apartado'),
    operacion_offline_uuid: leerTextoOpcional(r, 'operacion_offline_uuid', 'Apartado'),
    abonos: leerArreglo(r, 'abonos', 'Apartado', normalizarAbonoApartado),
  };
}
