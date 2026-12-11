import {
  booleano,
  comoObjeto,
  fechaISO,
  mayusculaInicial,
  moneda,
  monedaONula,
  numero,
  texto,
  textoONulo,
} from '../comun/normalizadores';
import type { FechaISO, Id } from '../comun/tipos';

/**
 * Artículo del catálogo maestro. Cada combinación marca + modelo + color + talla es un registro.
 * `costo_adquisicion` es opcional porque se omite para Vendedor y Almacenista (ver `sanitizarCalzado`).
 */
export interface Calzado {
  id: Id;
  marca: string;
  modelo: string;
  color: string;
  talla: number;
  costo_adquisicion?: number;
  precio_publico: number;
  precio_minimo: number;
  precio_fijo: boolean;
  en_oferta: boolean;
  visible_catalogo: boolean;
  imagen_url: string | null;
  descripcion: string | null;
  activo: boolean;
  creado_en: FechaISO;
}

/** Datos de alta (F06). */
export interface DatosCalzado {
  marca: string;
  modelo: string;
  color: string;
  talla: number;
  costo_adquisicion: number;
  precio_publico: number;
  precio_minimo: number;
  precio_fijo: boolean;
  en_oferta: boolean;
  visible_catalogo: boolean;
  imagen_url: string | null;
  descripcion: string | null;
}

/** Edición de datos descriptivos. Los precios solo cambian con F07 (bitácora auditada). */
export type CambiosCalzado = Partial<
  Pick<
    DatosCalzado,
    'marca' | 'modelo' | 'color' | 'talla' | 'costo_adquisicion' | 'en_oferta' | 'visible_catalogo' | 'imagen_url' | 'descripcion'
  >
> & { activo?: boolean };

export function normalizarCalzado(crudo: unknown): Calzado {
  const o = comoObjeto(crudo, 'calzado');
  const calzado: Calzado = {
    id: texto(o.id),
    marca: mayusculaInicial(texto(o.marca)),
    modelo: texto(o.modelo),
    color: texto(o.color),
    talla: numero(o.talla),
    precio_publico: moneda(o.precio_publico),
    precio_minimo: moneda(o.precio_minimo),
    precio_fijo: booleano(o.precio_fijo),
    en_oferta: booleano(o.en_oferta),
    visible_catalogo: booleano(o.visible_catalogo, true),
    imagen_url: textoONulo(o.imagen_url),
    descripcion: textoONulo(o.descripcion),
    activo: booleano(o.activo, true),
    creado_en: fechaISO(o.creado_en),
  };
  const costo = monedaONula(o.costo_adquisicion);
  if (costo !== null) calzado.costo_adquisicion = costo;
  return calzado;
}

/** "Flexi 402901 · Negro · T25.5" */
export function describirCalzado(c: Pick<Calzado, 'marca' | 'modelo' | 'color' | 'talla'>): string {
  return `${c.marca} ${c.modelo} · ${c.color} · T${c.talla}`;
}

/** Clave de unicidad marca + modelo + color + talla (sin distinguir mayúsculas). */
export function claveCalzado(c: Pick<Calzado, 'marca' | 'modelo' | 'color' | 'talla'>): string {
  return [c.marca, c.modelo, c.color].map((t) => t.trim().toLowerCase()).join('|') + `|${c.talla}`;
}

/** Clave del modelo sin talla (para encontrar la misma pieza en otra talla). */
export function claveModelo(c: Pick<Calzado, 'marca' | 'modelo' | 'color'>): string {
  return [c.marca, c.modelo, c.color].map((t) => t.trim().toLowerCase()).join('|');
}
