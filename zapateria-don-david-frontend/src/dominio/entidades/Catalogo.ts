import {
  booleano,
  comoObjeto,
  entero,
  fechaISO,
  lista,
  mayusculaInicial,
  moneda,
  numero,
  soloDigitos,
  texto,
  textoONulo,
  unoDe,
} from '../comun/normalizadores';
import type { FechaISO, Id } from '../comun/tipos';
import { ESTADOS_APARTADO, type EstadoApartado } from './Apartado';
import { normalizarFormaPago, type FormaPago } from './FormaPago';

/**
 * Vistas públicas de solo lectura (módulo 12). Sus normalizadores construyen el objeto
 * campo por campo, así que `costo_adquisicion` y `precio_minimo` nunca llegan al visitante.
 */

export interface DisponibilidadSucursal {
  sucursal_id: Id;
  sucursal_nombre: string;
  whatsapp: string;
  cantidad: number;
}

export interface ProductoCatalogo {
  id: Id;
  marca: string;
  modelo: string;
  color: string;
  talla: number;
  precio_publico: number;
  en_oferta: boolean;
  imagen_url: string | null;
  descripcion: string | null;
  disponibilidad: DisponibilidadSucursal[];
  total_disponible: number;
}

export interface SucursalPublica {
  id: Id;
  nombre: string;
  domicilio: string;
  telefono: string;
  whatsapp: string;
  horario_atencion: string;
}

export interface FiltrosCatalogo {
  busqueda?: string;
  marca?: string;
  talla?: number;
  color?: string;
  sucursal_id?: Id;
  solo_ofertas?: boolean;
}

export interface OpcionesFiltroCatalogo {
  marcas: string[];
  colores: string[];
  tallas: number[];
}

/** Abono visible para el cliente: sin identificadores internos ni usuario que lo registró. */
export interface AbonoPublico {
  fecha: FechaISO;
  monto: number;
  forma_pago: FormaPago;
  es_anticipo: boolean;
}

/** Consulta pública de un apartado por folio + teléfono del cliente. */
export interface ApartadoPublico {
  folio: string;
  estado: EstadoApartado;
  descripcion_calzado: string;
  sucursal_nombre: string;
  precio_total: number;
  total_abonado: number;
  saldo_restante: number;
  fecha_limite: FechaISO;
  /** Historial de abonos (incluye el anticipo), del más antiguo al más reciente. */
  abonos: AbonoPublico[];
}

function normalizarDisponibilidad(crudo: unknown): DisponibilidadSucursal {
  const o = comoObjeto(crudo, 'disponibilidad');
  return {
    sucursal_id: texto(o.sucursal_id),
    sucursal_nombre: texto(o.sucursal_nombre),
    whatsapp: soloDigitos(o.whatsapp),
    cantidad: Math.max(0, entero(o.cantidad)),
  };
}

export function normalizarProductoCatalogo(crudo: unknown): ProductoCatalogo {
  const o = comoObjeto(crudo, 'producto del catálogo');
  const disponibilidad = lista(o.disponibilidad, normalizarDisponibilidad);
  return {
    id: texto(o.id),
    marca: mayusculaInicial(texto(o.marca)),
    modelo: texto(o.modelo),
    color: texto(o.color),
    talla: numero(o.talla),
    precio_publico: moneda(o.precio_publico),
    en_oferta: booleano(o.en_oferta),
    imagen_url: textoONulo(o.imagen_url),
    descripcion: textoONulo(o.descripcion),
    disponibilidad,
    total_disponible: disponibilidad.reduce((suma, d) => suma + d.cantidad, 0),
  };
}

export function normalizarSucursalPublica(crudo: unknown): SucursalPublica {
  const o = comoObjeto(crudo, 'sucursal');
  return {
    id: texto(o.id),
    nombre: texto(o.nombre),
    domicilio: texto(o.domicilio),
    telefono: soloDigitos(o.telefono),
    whatsapp: soloDigitos(o.whatsapp ?? o.telefono),
    horario_atencion: texto(o.horario_atencion ?? o.horario),
  };
}

export function normalizarApartadoPublico(crudo: unknown): ApartadoPublico {
  const o = comoObjeto(crudo, 'apartado');
  return {
    folio: texto(o.folio),
    estado: unoDe(o.estado, ESTADOS_APARTADO, 'VIGENTE'),
    descripcion_calzado: texto(o.descripcion_calzado),
    sucursal_nombre: texto(o.sucursal_nombre),
    precio_total: moneda(o.precio_total),
    total_abonado: moneda(o.total_abonado),
    saldo_restante: moneda(o.saldo_restante),
    fecha_limite: fechaISO(o.fecha_limite),
    abonos: lista(o.abonos, normalizarAbonoPublico),
  };
}

function normalizarAbonoPublico(crudo: unknown): AbonoPublico {
  const o = comoObjeto(crudo, 'abono');
  return {
    fecha: fechaISO(o.fecha),
    monto: moneda(o.monto),
    forma_pago: normalizarFormaPago(o.forma_pago),
    es_anticipo: booleano(o.es_anticipo),
  };
}
