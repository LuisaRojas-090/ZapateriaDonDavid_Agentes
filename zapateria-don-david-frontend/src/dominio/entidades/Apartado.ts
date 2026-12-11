import {
  booleano,
  comoObjeto,
  fechaISO,
  fechaISOONula,
  moneda,
  texto,
  textoONulo,
  unoDe,
} from '../comun/normalizadores';
import type { FechaISO, Id } from '../comun/tipos';
import { normalizarFormaPago, type FormaPago } from './FormaPago';

export const ESTADOS_APARTADO = ['VIGENTE', 'LIQUIDADO', 'CANCELADO'] as const;
export type EstadoApartado = (typeof ESTADOS_APARTADO)[number];

/** Apartado de un par de calzado (F13–F15). El precio se congela al abrirlo. */
export interface Apartado {
  id: Id;
  folio: string;
  cliente_id: Id;
  sucursal_id: Id;
  calzado_id: Id;
  vendedor_id: Id;
  precio_total: number;
  anticipo_minimo: number;
  total_abonado: number;
  saldo_restante: number;
  estado: EstadoApartado;
  fecha_creacion: FechaISO;
  fecha_limite: FechaISO;
  fecha_liquidacion: FechaISO | null;
  fecha_cancelacion: FechaISO | null;
  motivo_cancelacion: string | null;
  operacion_offline_uuid: string | null;
  pendiente_sincronizacion: boolean;
}

export interface AbonoApartado {
  id: Id;
  apartado_id: Id;
  sucursal_id: Id;
  usuario_id: Id;
  monto: number;
  forma_pago: FormaPago;
  /** `true` para el anticipo con el que se abrió el apartado. */
  es_anticipo: boolean;
  fecha: FechaISO;
  operacion_offline_uuid: string | null;
}

export interface NuevoApartado {
  operacion_offline_uuid: string;
  cliente_id: Id;
  sucursal_id: Id;
  calzado_id: Id;
  vendedor_id: Id;
  anticipo: number;
  forma_pago: FormaPago;
  fecha: FechaISO;
}

export interface NuevoAbono {
  operacion_offline_uuid: string;
  apartado_id: Id;
  usuario_id: Id;
  monto: number;
  forma_pago: FormaPago;
  fecha: FechaISO;
}

export interface CancelacionApartado {
  apartado_id: Id;
  usuario_id: Id;
  motivo: string;
}

export function normalizarApartado(crudo: unknown): Apartado {
  const o = comoObjeto(crudo, 'apartado');
  return {
    id: texto(o.id),
    folio: texto(o.folio),
    cliente_id: texto(o.cliente_id),
    sucursal_id: texto(o.sucursal_id),
    calzado_id: texto(o.calzado_id),
    vendedor_id: texto(o.vendedor_id),
    precio_total: moneda(o.precio_total),
    anticipo_minimo: moneda(o.anticipo_minimo),
    total_abonado: moneda(o.total_abonado),
    saldo_restante: moneda(o.saldo_restante),
    estado: unoDe(o.estado, ESTADOS_APARTADO, 'VIGENTE'),
    fecha_creacion: fechaISO(o.fecha_creacion),
    fecha_limite: fechaISO(o.fecha_limite),
    fecha_liquidacion: fechaISOONula(o.fecha_liquidacion),
    fecha_cancelacion: fechaISOONula(o.fecha_cancelacion),
    motivo_cancelacion: textoONulo(o.motivo_cancelacion),
    operacion_offline_uuid: textoONulo(o.operacion_offline_uuid),
    pendiente_sincronizacion: booleano(o.pendiente_sincronizacion),
  };
}

export function normalizarAbonoApartado(crudo: unknown): AbonoApartado {
  const o = comoObjeto(crudo, 'abono');
  return {
    id: texto(o.id),
    apartado_id: texto(o.apartado_id),
    sucursal_id: texto(o.sucursal_id),
    usuario_id: texto(o.usuario_id),
    monto: moneda(o.monto),
    forma_pago: normalizarFormaPago(o.forma_pago),
    es_anticipo: booleano(o.es_anticipo),
    fecha: fechaISO(o.fecha),
    operacion_offline_uuid: textoONulo(o.operacion_offline_uuid),
  };
}
