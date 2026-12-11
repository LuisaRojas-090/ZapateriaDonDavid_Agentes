import { TIPOS_MOVIMIENTO } from '../../entidades/MovimientoAlmacen';
import type { EstadoTraspaso } from '../../entidades/Traspaso';
import { validarStockDisponible } from '../../reglas/inventario';
import { validarRelacionPrecios } from '../../reglas/precios';
import {
  LIMITES_MONTO,
  LIMITES_TALLA,
  MENSAJE_MONTO,
  MENSAJE_TALLA,
  REGEX_MODELO,
  REGEX_URL_IMAGEN,
  esMontoValido,
} from '../formatos';
import { convertirValor, definirCampos } from '../motor';
import type { EsquemaFormulario } from '../tipos';

type Num = number | string | null;

const comoNumero = (v: unknown): number | undefined => convertirValor({ tipo: 'number' }, v) as number | undefined;

/** Regla cruzada compartida: el precio mínimo no supera el precio público. */
const minimoVsPublico = (valor: unknown, v: { precio_publico?: Num }) => {
  const publico = comoNumero(v.precio_publico);
  return publico === undefined ? null : validarRelacionPrecios(publico, valor as number);
};

const montoMensajes = { formato: MENSAJE_MONTO };
const tallaMensajes = { minimo: MENSAJE_TALLA, maximo: MENSAJE_TALLA, formato: MENSAJE_TALLA };

// ---------------------------------------------------------------------------
// F06 · Calzado / Inventario
// ---------------------------------------------------------------------------

export type ValoresCalzado = {
  marca: string;
  modelo: string;
  color: string;
  talla: Num;
  costo_adquisicion?: Num;
  precio_publico?: Num;
  precio_minimo?: Num;
  precio_fijo?: boolean;
  en_oferta: boolean;
  visible_catalogo: boolean;
  imagen_url?: string | null;
  descripcion?: string | null;
};

export type ContextoCalzado = {
  /** En edición los precios no se capturan aquí: cambian con F07. */
  modo: 'crear' | 'editar';
  /** `false` para Vendedor y Almacenista: el costo está oculto y no es editable. */
  incluir_costo: boolean;
};

const f06 = definirCampos<ValoresCalzado, ContextoCalzado>();
const alCrear = (_v: ValoresCalzado, c: ContextoCalzado) => c.modo === 'crear';

export const ESQUEMA_CALZADO: EsquemaFormulario<ValoresCalzado, ContextoCalzado> = {
  id: 'F06',
  nombre: 'Calzado',
  campos: [
    f06({
      identificador: 'marca',
      etiqueta: 'Marca',
      tipo: 'string',
      control: 'texto',
      obligatorio: true,
      minimo: 2,
      maximo: 50,
      placeholder: 'Ej. Flexi',
      ayuda: 'Marca del fabricante.',
    }),
    f06({
      identificador: 'modelo',
      etiqueta: 'Modelo',
      tipo: 'string',
      control: 'texto',
      obligatorio: true,
      minimo: 1,
      maximo: 60,
      formato: REGEX_MODELO,
      placeholder: 'Ej. 402901',
      ayuda: 'Clave o nombre del modelo.',
      mensajes: { formato: 'Usa solo letras, números, espacios y guiones.' },
    }),
    f06({
      identificador: 'color',
      etiqueta: 'Color',
      tipo: 'string',
      control: 'texto',
      obligatorio: true,
      minimo: 3,
      maximo: 40,
      placeholder: 'Ej. Negro',
      ayuda: 'Color principal del calzado.',
    }),
    f06({
      identificador: 'talla',
      etiqueta: 'Talla (MX)',
      tipo: 'number',
      control: 'numero',
      obligatorio: true,
      ...LIMITES_TALLA,
      placeholder: 'Ej. 25.5',
      ayuda: 'Numeración mexicana, medios números permitidos.',
      mensajes: tallaMensajes,
    }),
    f06({
      identificador: 'costo_adquisicion',
      etiqueta: 'Costo de adquisición',
      tipo: 'number',
      control: 'moneda',
      obligatorio: (v, c) => alCrear(v, c) && c.incluir_costo,
      ...LIMITES_MONTO,
      formato: esMontoValido,
      placeholder: '0.00',
      ayuda: 'Costo de compra al proveedor (solo Dueño y Gerente).',
      mensajes: montoMensajes,
    }),
    f06({
      identificador: 'precio_publico',
      etiqueta: 'Precio al público',
      tipo: 'number',
      control: 'moneda',
      obligatorio: alCrear,
      ...LIMITES_MONTO,
      formato: esMontoValido,
      placeholder: '0.00',
      ayuda: 'Precio que se cobra sin descuento.',
      mensajes: montoMensajes,
    }),
    f06({
      identificador: 'precio_minimo',
      etiqueta: 'Precio mínimo permitido',
      tipo: 'number',
      control: 'moneda',
      obligatorio: alCrear,
      ...LIMITES_MONTO,
      formato: esMontoValido,
      placeholder: '0.00',
      ayuda: 'Ninguna rebaja puede bajar de este precio.',
      mensajes: montoMensajes,
      reglasCruzadas: [minimoVsPublico],
    }),
    f06({
      identificador: 'precio_fijo',
      etiqueta: 'Precio fijo',
      tipo: 'boolean',
      control: 'interruptor',
      obligatorio: alCrear,
      ayuda: 'Actívalo si este artículo no acepta descuentos.',
    }),
    f06({
      identificador: 'en_oferta',
      etiqueta: 'En oferta',
      tipo: 'boolean',
      control: 'interruptor',
      obligatorio: true,
      ayuda: 'Se marca como oferta en el catálogo web.',
    }),
    f06({
      identificador: 'visible_catalogo',
      etiqueta: 'Visible en catálogo web',
      tipo: 'boolean',
      control: 'interruptor',
      obligatorio: true,
      ayuda: 'Si lo apagas, los clientes no lo verán en el sitio público.',
    }),
    f06({
      identificador: 'imagen_url',
      etiqueta: 'Imagen del producto',
      tipo: 'string',
      control: 'url',
      obligatorio: false,
      minimo: 0,
      maximo: 500,
      formato: REGEX_URL_IMAGEN,
      placeholder: 'https://…',
      ayuda: 'Foto que se mostrará en el catálogo.',
      mensajes: { formato: 'Escribe una URL https:// que termine en .jpg, .jpeg, .png o .webp.' },
    }),
    f06({
      identificador: 'descripcion',
      etiqueta: 'Detalles técnicos',
      tipo: 'string',
      control: 'area',
      obligatorio: false,
      minimo: 0,
      maximo: 500,
      placeholder: 'Ej. Piel genuina, suela antiderrapante',
      ayuda: 'Se muestra en el detalle del catálogo web.',
    }),
  ],
};

// ---------------------------------------------------------------------------
// F07 · Modificación de precio (bitácora auditada)
// ---------------------------------------------------------------------------

export type ValoresModificacionPrecio = {
  precio_publico: Num;
  precio_minimo: Num;
  precio_fijo: boolean;
  motivo: string;
};

const f07 = definirCampos<ValoresModificacionPrecio>();

export const ESQUEMA_MODIFICACION_PRECIO: EsquemaFormulario<ValoresModificacionPrecio, undefined> = {
  id: 'F07',
  nombre: 'Modificación de precio',
  campos: [
    f07({
      identificador: 'precio_publico',
      etiqueta: 'Nuevo precio al público',
      tipo: 'number',
      control: 'moneda',
      obligatorio: true,
      ...LIMITES_MONTO,
      formato: esMontoValido,
      placeholder: '0.00',
      ayuda: 'Se muestra el precio anterior como referencia.',
      mensajes: montoMensajes,
    }),
    f07({
      identificador: 'precio_minimo',
      etiqueta: 'Nuevo precio mínimo',
      tipo: 'number',
      control: 'moneda',
      obligatorio: true,
      ...LIMITES_MONTO,
      formato: esMontoValido,
      placeholder: '0.00',
      ayuda: 'Límite inferior para cualquier rebaja.',
      mensajes: montoMensajes,
      reglasCruzadas: [minimoVsPublico],
    }),
    f07({
      identificador: 'precio_fijo',
      etiqueta: 'Precio fijo',
      tipo: 'boolean',
      control: 'interruptor',
      obligatorio: true,
      ayuda: 'Si está activo, el punto de venta bloquea los descuentos.',
    }),
    f07({
      identificador: 'motivo',
      etiqueta: 'Motivo del cambio',
      tipo: 'string',
      control: 'area',
      obligatorio: true,
      minimo: 5,
      maximo: 200,
      placeholder: 'Ej. Ajuste por nueva lista del proveedor',
      ayuda: 'Queda registrado en la bitácora de precios.',
    }),
  ],
};

// ---------------------------------------------------------------------------
// F08 · Movimiento de almacén
// ---------------------------------------------------------------------------

export type ValoresMovimiento = {
  tipo: string;
  sucursal_id: string;
  calzado_id: string;
  talla_destino?: Num;
  cantidad: Num;
  motivo: string;
};

export type ContextoMovimiento = {
  /** Existencia disponible del calzado origen en la sucursal; `null` si aún no se elige. */
  existencia: number | null;
  talla_origen: number | null;
  /** ¿Existe el mismo marca + modelo + color en la talla destino? `null` si no aplica. */
  existe_talla_destino: boolean | null;
};

const f08 = definirCampos<ValoresMovimiento, ContextoMovimiento>();

export const ESQUEMA_MOVIMIENTO: EsquemaFormulario<ValoresMovimiento, ContextoMovimiento> = {
  id: 'F08',
  nombre: 'Movimiento de almacén',
  campos: [
    f08({
      identificador: 'tipo',
      etiqueta: 'Tipo de movimiento',
      tipo: 'string',
      control: 'selector',
      obligatorio: true,
      opciones: TIPOS_MOVIMIENTO,
      placeholder: 'Selecciona el tipo',
      ayuda: 'Entrada suma stock; merma y dañado restan; cambio de talla pasa unidades de una talla a otra.',
    }),
    f08({
      identificador: 'sucursal_id',
      etiqueta: 'Sucursal afectada',
      tipo: 'string',
      control: 'selector',
      obligatorio: true,
      placeholder: 'Selecciona una sucursal',
      ayuda: 'Tienda donde ocurre el movimiento.',
    }),
    f08({
      identificador: 'calzado_id',
      etiqueta: 'Calzado',
      tipo: 'string',
      control: 'buscador',
      obligatorio: true,
      placeholder: 'Busca por marca o modelo',
      ayuda: 'En cambio de talla, es la talla de origen.',
    }),
    f08({
      identificador: 'talla_destino',
      etiqueta: 'Talla destino',
      tipo: 'number',
      control: 'numero',
      obligatorio: (v) => v.tipo === 'CAMBIO_TALLA',
      ...LIMITES_TALLA,
      placeholder: 'Ej. 26',
      ayuda: 'Talla a la que se cambia el calzado.',
      mensajes: tallaMensajes,
      reglasCruzadas: [
        (valor, v, c) =>
          v.tipo === 'CAMBIO_TALLA' && c.talla_origen !== null && valor === c.talla_origen
            ? 'La talla destino debe ser distinta de la talla de origen.'
            : null,
        (_valor, v, c) =>
          v.tipo === 'CAMBIO_TALLA' && c.existe_talla_destino === false
            ? 'No existe el mismo modelo y color en esa talla. Dalo de alta primero en inventario.'
            : null,
      ],
    }),
    f08({
      identificador: 'cantidad',
      etiqueta: 'Cantidad',
      tipo: 'number',
      control: 'numero',
      obligatorio: true,
      entero: true,
      minimo: 1,
      maximo: 999,
      placeholder: '1',
      ayuda: 'Número de pares.',
      reglasCruzadas: [
        (valor, v, c) =>
          v.tipo !== 'ENTRADA' && c.existencia !== null ? validarStockDisponible(c.existencia, valor as number) : null,
      ],
    }),
    f08({
      identificador: 'motivo',
      etiqueta: 'Motivo',
      tipo: 'string',
      control: 'area',
      obligatorio: true,
      minimo: 5,
      maximo: 250,
      placeholder: 'Ej. Suela despegada, devuelto por proveedor',
      ayuda: 'Obligatorio para la auditoría.',
    }),
  ],
};

// ---------------------------------------------------------------------------
// F09 · Solicitud de traspaso
// ---------------------------------------------------------------------------

export type ValoresSolicitudTraspaso = {
  sucursal_origen_id: string;
  sucursal_destino_id: string;
  calzado_id: string;
  cantidad: Num;
  observaciones?: string | null;
};

export type ContextoSolicitudTraspaso = {
  /** Existencia disponible en el origen; `null` si aún no se elige calzado. */
  existencia_origen: number | null;
};

const f09 = definirCampos<ValoresSolicitudTraspaso, ContextoSolicitudTraspaso>();

export const ESQUEMA_SOLICITUD_TRASPASO: EsquemaFormulario<ValoresSolicitudTraspaso, ContextoSolicitudTraspaso> = {
  id: 'F09',
  nombre: 'Solicitud de traspaso',
  campos: [
    f09({
      identificador: 'sucursal_origen_id',
      etiqueta: 'Sucursal de origen',
      tipo: 'string',
      control: 'selector',
      obligatorio: true,
      placeholder: 'Selecciona origen',
      ayuda: 'Tienda que envía el calzado.',
    }),
    f09({
      identificador: 'sucursal_destino_id',
      etiqueta: 'Sucursal de destino',
      tipo: 'string',
      control: 'selector',
      obligatorio: true,
      placeholder: 'Selecciona destino',
      ayuda: 'Tienda que recibe el calzado.',
      reglasCruzadas: [
        (valor, v) => (valor === v.sucursal_origen_id ? 'La sucursal de destino debe ser distinta del origen.' : null),
      ],
    }),
    f09({
      identificador: 'calzado_id',
      etiqueta: 'Calzado (modelo y talla)',
      tipo: 'string',
      control: 'buscador',
      obligatorio: true,
      placeholder: 'Busca por marca o modelo',
      ayuda: 'Solo se listan artículos con existencia en el origen.',
      reglasCruzadas: [
        (_valor, _v, c) =>
          c.existencia_origen !== null && c.existencia_origen <= 0 ? 'Este artículo no tiene existencia en el origen.' : null,
      ],
    }),
    f09({
      identificador: 'cantidad',
      etiqueta: 'Cantidad',
      tipo: 'number',
      control: 'numero',
      obligatorio: true,
      entero: true,
      minimo: 1,
      maximo: 999,
      placeholder: '1',
      ayuda: 'Número de pares a trasladar.',
      reglasCruzadas: [
        (valor, _v, c) => (c.existencia_origen !== null ? validarStockDisponible(c.existencia_origen, valor as number) : null),
      ],
    }),
    f09({
      identificador: 'observaciones',
      etiqueta: 'Observaciones',
      tipo: 'string',
      control: 'area',
      obligatorio: false,
      minimo: 0,
      maximo: 250,
      placeholder: 'Ej. Cliente lo espera el viernes',
      ayuda: 'Información para quien autoriza.',
    }),
  ],
};

// ---------------------------------------------------------------------------
// F10 · Autorización o rechazo de traspaso
// ---------------------------------------------------------------------------

export type ValoresResolucionTraspaso = {
  decision: string;
  motivo_rechazo?: string | null;
};

export type ContextoResolucionTraspaso = { estado: EstadoTraspaso };

const f10 = definirCampos<ValoresResolucionTraspaso, ContextoResolucionTraspaso>();

export const ESQUEMA_RESOLUCION_TRASPASO: EsquemaFormulario<ValoresResolucionTraspaso, ContextoResolucionTraspaso> = {
  id: 'F10',
  nombre: 'Autorización de traspaso',
  campos: [
    f10({
      identificador: 'decision',
      etiqueta: 'Decisión',
      tipo: 'string',
      control: 'selector',
      obligatorio: true,
      opciones: ['AUTORIZADO', 'RECHAZADO'],
      ayuda: 'Al aprobar se descuenta del origen y se suma al destino en una sola operación.',
      reglasCruzadas: [(_valor, _v, c) => (c.estado === 'PENDIENTE' ? null : 'Este traspaso ya fue resuelto.')],
    }),
    f10({
      identificador: 'motivo_rechazo',
      etiqueta: 'Motivo del rechazo',
      tipo: 'string',
      control: 'area',
      obligatorio: (v) => v.decision === 'RECHAZADO',
      minimo: 5,
      maximo: 250,
      placeholder: 'Ej. Stock reservado para apartado',
      ayuda: 'Lo verá quien solicitó el traspaso.',
    }),
  ],
};
