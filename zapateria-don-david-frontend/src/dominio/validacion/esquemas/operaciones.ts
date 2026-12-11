import type { EstadoApartado } from '../../entidades/Apartado';
import type { Calzado } from '../../entidades/Calzado';
import { FORMAS_PAGO } from '../../entidades/FormaPago';
import { validarAbono, validarAnticipo } from '../../reglas/apartados';
import { REGLAS_NEGOCIO } from '../../reglas/constantes';
import { validarStockDisponible } from '../../reglas/inventario';
import { validarRebaja } from '../../reglas/precios';
import { validarMontoRecibido } from '../../reglas/ventas';
import { LIMITES_MONTO, MENSAJE_MONTO, esMontoValido } from '../formatos';
import { definirCampos } from '../motor';
import type { EsquemaFormulario } from '../tipos';

type Num = number | string | null;
const montoMensajes = { formato: MENSAJE_MONTO };

// ---------------------------------------------------------------------------
// F11 · Venta en mostrador — renglón del carrito
// ---------------------------------------------------------------------------

export type ValoresRenglonVenta = {
  calzado_id: string;
  cantidad: Num;
  porcentaje_rebaja?: Num;
};

export type ContextoRenglonVenta = {
  /** Existencia disponible en la sucursal activa (ya descontado lo que está en otros renglones). */
  existencia: number | null;
  calzado: Pick<Calzado, 'precio_publico' | 'precio_minimo' | 'precio_fijo'> | null;
  porcentaje_maximo_sucursal: number;
};

const f11r = definirCampos<ValoresRenglonVenta, ContextoRenglonVenta>();

export const ESQUEMA_RENGLON_VENTA: EsquemaFormulario<ValoresRenglonVenta, ContextoRenglonVenta> = {
  id: 'F11-renglon',
  nombre: 'Venta en mostrador · Renglón',
  campos: [
    f11r({
      identificador: 'calzado_id',
      etiqueta: 'Producto',
      tipo: 'string',
      control: 'buscador',
      obligatorio: true,
      placeholder: 'Busca por marca, modelo o talla',
      ayuda: 'Se muestra la existencia disponible en tu sucursal.',
      reglasCruzadas: [
        (_valor, _v, c) => (c.existencia !== null && c.existencia <= 0 ? 'Este artículo no tiene existencia en tu sucursal.' : null),
      ],
    }),
    f11r({
      identificador: 'cantidad',
      etiqueta: 'Cantidad',
      tipo: 'number',
      control: 'numero',
      obligatorio: true,
      entero: true,
      minimo: 1,
      maximo: 99,
      placeholder: '1',
      ayuda: 'Pares de este artículo.',
      reglasCruzadas: [(valor, _v, c) => (c.existencia !== null ? validarStockDisponible(c.existencia, valor as number) : null)],
    }),
    f11r({
      identificador: 'porcentaje_rebaja',
      etiqueta: 'Rebaja (%)',
      tipo: 'number',
      control: 'numero',
      obligatorio: false,
      minimo: 0,
      maximo: REGLAS_NEGOCIO.PORCENTAJE_REBAJA_TOPE,
      placeholder: '0',
      ayuda: 'Se indica el tope permitido para este artículo.',
      reglasCruzadas: [
        (valor, _v, c) => (c.calzado ? validarRebaja(c.calzado, valor as number, c.porcentaje_maximo_sucursal) : null),
      ],
    }),
  ],
};

// ---------------------------------------------------------------------------
// F11 · Venta en mostrador — datos de cobro
// ---------------------------------------------------------------------------

export type ValoresCobroVenta = {
  forma_pago: string;
  monto_recibido?: Num;
  cliente_id?: string | null;
};

export type ContextoCobroVenta = { total: number; renglones: number };

const f11c = definirCampos<ValoresCobroVenta, ContextoCobroVenta>();

export const ESQUEMA_COBRO_VENTA: EsquemaFormulario<ValoresCobroVenta, ContextoCobroVenta> = {
  id: 'F11-cobro',
  nombre: 'Venta en mostrador · Cobro',
  campos: [
    f11c({
      identificador: 'forma_pago',
      etiqueta: 'Forma de pago',
      tipo: 'string',
      control: 'selector',
      obligatorio: true,
      opciones: FORMAS_PAGO,
      placeholder: 'Selecciona la forma de pago',
      ayuda: 'No se aceptan pagos en línea.',
    }),
    f11c({
      identificador: 'monto_recibido',
      etiqueta: 'Monto recibido',
      tipo: 'number',
      control: 'moneda',
      obligatorio: (v) => v.forma_pago === 'EFECTIVO',
      maximo: LIMITES_MONTO.maximo,
      formato: esMontoValido,
      placeholder: '0.00',
      ayuda: 'El cambio se calcula automáticamente.',
      mensajes: montoMensajes,
      reglasCruzadas: [(valor, v, c) => (v.forma_pago === 'EFECTIVO' ? validarMontoRecibido(c.total, valor as number) : null)],
    }),
    f11c({
      identificador: 'cliente_id',
      etiqueta: 'Cliente',
      tipo: 'string',
      control: 'buscador',
      obligatorio: false,
      placeholder: 'Busca por nombre o teléfono',
      ayuda: 'Opcional; sirve para su historial.',
    }),
  ],
  reglasGlobales: [(_v, c): Record<string, string> => (c.renglones > 0 ? {} : { _general: 'Agrega al menos un producto al carrito.' })],
};

// ---------------------------------------------------------------------------
// F12 · Devolución
// ---------------------------------------------------------------------------

export type ValoresDevolucion = {
  folio_venta: string;
  /** Renglón de la venta que se devuelve (aclaración: F12 dice "en ese renglón"). */
  detalle_venta_id: string;
  cantidad_devuelta: Num;
  motivo: string;
};

export type ContextoDevolucion = {
  /** Pares vendidos y aún no devueltos del renglón; `null` si no se ha elegido. */
  cantidad_devolvible: number | null;
};

const f12 = definirCampos<ValoresDevolucion, ContextoDevolucion>();

export const ESQUEMA_DEVOLUCION: EsquemaFormulario<ValoresDevolucion, ContextoDevolucion> = {
  id: 'F12',
  nombre: 'Devolución',
  campos: [
    f12({
      identificador: 'folio_venta',
      etiqueta: 'Folio de la venta',
      tipo: 'string',
      control: 'texto',
      obligatorio: true,
      minimo: 4,
      maximo: 20,
      formato: /^[A-Za-z0-9-]+$/,
      placeholder: 'Ej. V-000123',
      ayuda: 'Está impreso en el comprobante.',
      mensajes: { formato: 'El folio solo lleva letras, números y guiones (ej. V-000123).' },
    }),
    f12({
      identificador: 'detalle_venta_id',
      etiqueta: 'Producto a devolver',
      tipo: 'string',
      control: 'selector',
      obligatorio: true,
      placeholder: 'Selecciona el producto',
      ayuda: 'Renglón de la venta que regresa al inventario.',
    }),
    f12({
      identificador: 'cantidad_devuelta',
      etiqueta: 'Cantidad a devolver',
      tipo: 'number',
      control: 'numero',
      obligatorio: true,
      entero: true,
      minimo: 1,
      maximo: 99,
      placeholder: '1',
      ayuda: 'Pares que regresan al inventario.',
      reglasCruzadas: [
        (valor, _v, c) =>
          c.cantidad_devolvible !== null && (valor as number) > c.cantidad_devolvible
            ? c.cantidad_devolvible === 0
              ? 'Este producto ya fue devuelto por completo.'
              : `Solo puedes devolver hasta ${c.cantidad_devolvible} par(es) de este producto.`
            : null,
      ],
    }),
    f12({
      identificador: 'motivo',
      etiqueta: 'Motivo de la devolución',
      tipo: 'string',
      control: 'area',
      obligatorio: true,
      minimo: 5,
      maximo: 250,
      placeholder: 'Ej. Talla incorrecta',
      ayuda: 'Queda registrado para el corte de caja.',
    }),
  ],
};

// ---------------------------------------------------------------------------
// F13 · Apertura de apartado
// ---------------------------------------------------------------------------

export type ValoresApartado = {
  cliente_id: string;
  calzado_id: string;
  anticipo: Num;
  forma_pago: string;
  precio_total?: Num;
  saldo_restante?: Num;
  fecha_limite?: string;
};

export type ContextoApartado = {
  /** `precio_publico` vigente del calzado elegido; `null` si aún no se elige. */
  precio_total: number | null;
  existencia: number | null;
};

const f13 = definirCampos<ValoresApartado, ContextoApartado>();

export const ESQUEMA_APARTADO: EsquemaFormulario<ValoresApartado, ContextoApartado> = {
  id: 'F13',
  nombre: 'Apertura de apartado',
  campos: [
    f13({
      identificador: 'cliente_id',
      etiqueta: 'Cliente',
      tipo: 'string',
      control: 'buscador',
      obligatorio: true,
      placeholder: 'Busca por nombre o teléfono',
      ayuda: 'Si no existe, regístralo con nombre y teléfono.',
    }),
    f13({
      identificador: 'calzado_id',
      etiqueta: 'Calzado (modelo y talla)',
      tipo: 'string',
      control: 'buscador',
      obligatorio: true,
      placeholder: 'Busca por marca o modelo',
      ayuda: 'Se reserva 1 par en tu sucursal.',
      reglasCruzadas: [(_valor, _v, c) => (c.existencia !== null ? validarStockDisponible(c.existencia, 1) : null)],
    }),
    f13({
      identificador: 'precio_total',
      etiqueta: 'Precio del apartado',
      tipo: 'number',
      control: 'calculado',
      calculado: true,
      obligatorio: true,
      ayuda: 'Precio que se congela para este apartado.',
    }),
    f13({
      identificador: 'anticipo',
      etiqueta: 'Anticipo',
      tipo: 'number',
      control: 'moneda',
      obligatorio: true,
      ...LIMITES_MONTO,
      formato: esMontoValido,
      placeholder: '0.00',
      ayuda: `Mínimo el ${REGLAS_NEGOCIO.PORCENTAJE_ANTICIPO_MINIMO} % del precio.`,
      mensajes: montoMensajes,
      reglasCruzadas: [(valor, _v, c) => (c.precio_total !== null ? validarAnticipo(valor as number, c.precio_total) : null)],
    }),
    f13({
      identificador: 'forma_pago',
      etiqueta: 'Forma de pago del anticipo',
      tipo: 'string',
      control: 'selector',
      obligatorio: true,
      opciones: FORMAS_PAGO,
      placeholder: 'Selecciona la forma de pago',
      ayuda: 'Se suma al corte de caja del día.',
    }),
    f13({
      identificador: 'saldo_restante',
      etiqueta: 'Saldo restante',
      tipo: 'number',
      control: 'calculado',
      calculado: true,
      obligatorio: true,
      ayuda: 'Lo que falta pagar.',
    }),
    f13({
      identificador: 'fecha_limite',
      etiqueta: 'Fecha límite',
      tipo: 'string',
      control: 'calculado',
      calculado: true,
      obligatorio: true,
      ayuda: 'Fecha máxima para liquidar.',
    }),
  ],
};

// ---------------------------------------------------------------------------
// F14 · Abono o liquidación de apartado
// ---------------------------------------------------------------------------

export type ValoresAbono = {
  monto_abono: Num;
  forma_pago: string;
};

export type ContextoAbono = { estado: EstadoApartado; saldo_restante: number };

const f14 = definirCampos<ValoresAbono, ContextoAbono>();

export const ESQUEMA_ABONO: EsquemaFormulario<ValoresAbono, ContextoAbono> = {
  id: 'F14',
  nombre: 'Abono de apartado',
  campos: [
    f14({
      identificador: 'monto_abono',
      etiqueta: 'Monto del abono',
      tipo: 'number',
      control: 'moneda',
      obligatorio: true,
      ...LIMITES_MONTO,
      formato: esMontoValido,
      placeholder: '0.00',
      ayuda: 'Si cubre el saldo completo, el apartado se liquida y se entrega el producto.',
      mensajes: montoMensajes,
      reglasCruzadas: [(valor, _v, c) => validarAbono(c, valor as number)],
    }),
    f14({
      identificador: 'forma_pago',
      etiqueta: 'Forma de pago',
      tipo: 'string',
      control: 'selector',
      obligatorio: true,
      opciones: FORMAS_PAGO,
      placeholder: 'Selecciona la forma de pago',
      ayuda: 'Se suma al corte de caja del día.',
    }),
  ],
};

// ---------------------------------------------------------------------------
// F15 · Cancelación de apartado
// ---------------------------------------------------------------------------

export type ValoresCancelacionApartado = { motivo: string };
export type ContextoCancelacionApartado = { estado: EstadoApartado };

const f15 = definirCampos<ValoresCancelacionApartado, ContextoCancelacionApartado>();

export const ESQUEMA_CANCELACION_APARTADO: EsquemaFormulario<ValoresCancelacionApartado, ContextoCancelacionApartado> = {
  id: 'F15',
  nombre: 'Cancelación de apartado',
  campos: [
    f15({
      identificador: 'motivo',
      etiqueta: 'Motivo de cancelación',
      tipo: 'string',
      control: 'area',
      obligatorio: true,
      minimo: 5,
      maximo: 250,
      placeholder: 'Ej. Venció la fecha límite',
      ayuda: 'La unidad regresa al inventario de la sucursal.',
      reglasCruzadas: [(_valor, _v, c) => (c.estado === 'VIGENTE' ? null : 'Solo se pueden cancelar apartados vigentes.')],
    }),
  ],
};
