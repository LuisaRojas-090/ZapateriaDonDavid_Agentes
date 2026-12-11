import {
  booleano,
  comoObjeto,
  entero,
  fechaISO,
  lista,
  moneda,
  monedaONula,
  numero,
  texto,
  textoONulo,
  unoDe,
} from '../comun/normalizadores';
import type { FechaISO, Id } from '../comun/tipos';
import { normalizarFormaPago, type FormaPago } from './FormaPago';

export const ESTADOS_VENTA = ['COMPLETADA', 'DEVUELTA'] as const;
export type EstadoVenta = (typeof ESTADOS_VENTA)[number];

export interface DetalleVenta {
  id: Id;
  venta_id: Id;
  calzado_id: Id;
  /** Descripción congelada al vender ("Flexi 402901 · Negro · T25.5"). */
  descripcion: string;
  cantidad: number;
  precio_unitario: number;
  porcentaje_rebaja: number;
  precio_final_unitario: number;
  importe: number;
  cantidad_devuelta: number;
}

export interface Venta {
  id: Id;
  folio: string;
  sucursal_id: Id;
  vendedor_id: Id;
  cliente_id: Id | null;
  forma_pago: FormaPago;
  subtotal: number;
  descuento: number;
  total: number;
  monto_recibido: number | null;
  cambio: number | null;
  estado: EstadoVenta;
  operacion_offline_uuid: string | null;
  /** `true` mientras la venta solo existe en la cola local de sincronización. */
  pendiente_sincronizacion: boolean;
  fecha: FechaISO;
  detalles: DetalleVenta[];
}

export interface RenglonNuevaVenta {
  calzado_id: Id;
  cantidad: number;
  porcentaje_rebaja: number;
}

/** Comando para registrar una venta (F11). Los importes los recalcula el repositorio con las reglas del dominio. */
export interface NuevaVenta {
  operacion_offline_uuid: string;
  sucursal_id: Id;
  vendedor_id: Id;
  cliente_id: Id | null;
  forma_pago: FormaPago;
  monto_recibido: number | null;
  renglones: RenglonNuevaVenta[];
  fecha: FechaISO;
}

export function normalizarDetalleVenta(crudo: unknown): DetalleVenta {
  const o = comoObjeto(crudo, 'detalle de venta');
  return {
    id: texto(o.id),
    venta_id: texto(o.venta_id),
    calzado_id: texto(o.calzado_id),
    descripcion: texto(o.descripcion),
    cantidad: entero(o.cantidad),
    precio_unitario: moneda(o.precio_unitario),
    porcentaje_rebaja: numero(o.porcentaje_rebaja),
    precio_final_unitario: moneda(o.precio_final_unitario),
    importe: moneda(o.importe),
    cantidad_devuelta: entero(o.cantidad_devuelta),
  };
}

export function normalizarVenta(crudo: unknown): Venta {
  const o = comoObjeto(crudo, 'venta');
  return {
    id: texto(o.id),
    folio: texto(o.folio),
    sucursal_id: texto(o.sucursal_id),
    vendedor_id: texto(o.vendedor_id),
    cliente_id: textoONulo(o.cliente_id),
    forma_pago: normalizarFormaPago(o.forma_pago ?? o.metodo_pago),
    subtotal: moneda(o.subtotal),
    descuento: moneda(o.descuento),
    total: moneda(o.total),
    monto_recibido: monedaONula(o.monto_recibido),
    cambio: monedaONula(o.cambio),
    estado: unoDe(o.estado, ESTADOS_VENTA, 'COMPLETADA'),
    operacion_offline_uuid: textoONulo(o.operacion_offline_uuid),
    pendiente_sincronizacion: booleano(o.pendiente_sincronizacion),
    fecha: fechaISO(o.fecha),
    detalles: lista(o.detalles, normalizarDetalleVenta),
  };
}
