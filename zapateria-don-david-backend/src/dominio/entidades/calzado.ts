import type { Centavos } from '../comunes/dinero.js';
import {
  comoRegistro,
  leerBooleano,
  leerBooleanoConDefecto,
  leerDinero,
  leerFecha,
  leerNumero,
  leerTexto,
  leerTextoOpcional,
} from '../comunes/normalizacion.js';

/**
 * Artículo de calzado (SKU): cada combinación marca + modelo + color + talla es un registro.
 * Los precios son globales en v1 (hallazgo 7.12); la rebaja permitida es por sucursal.
 */
export interface Calzado {
  id: string;
  marca: string;
  modelo: string;
  color: string;
  /** Talla mexicana en centímetros, múltiplo de 0.5 (p. ej. 25.5). */
  talla: number;
  /** Dato sensible: solo lo ven DUENO y GERENTE (ver sanitizadores). */
  costo_adquisicion: Centavos;
  precio_publico: Centavos;
  precio_minimo: Centavos;
  /** Si es `true`, no se permite ninguna rebaja. */
  precio_fijo: boolean;
  en_oferta: boolean;
  visible_catalogo: boolean;
  imagen_url: string | null;
  descripcion: string | null;
  activo: boolean;
  creado_en: Date;
  actualizado_en: Date;
}

/** Calzado con el margen calculado, como lo ven DUENO y GERENTE. */
export interface CalzadoConMargen extends Calzado {
  margen_utilidad: Centavos;
}

export function calcularMargenUtilidad(calzado: Pick<Calzado, 'precio_publico' | 'costo_adquisicion'>): Centavos {
  return calzado.precio_publico - calzado.costo_adquisicion;
}

export function conMargen(calzado: Calzado): CalzadoConMargen {
  return { ...calzado, margen_utilidad: calcularMargenUtilidad(calzado) };
}

export function normalizarCalzado(valor: unknown): Calzado {
  const r = comoRegistro(valor, 'Calzado');
  const creado = leerFecha(r, 'creado_en', 'Calzado');
  return {
    id: leerTexto(r, 'id', 'Calzado'),
    marca: leerTexto(r, 'marca', 'Calzado'),
    modelo: leerTexto(r, 'modelo', 'Calzado'),
    color: leerTexto(r, 'color', 'Calzado'),
    talla: leerNumero(r, 'talla', 'Calzado'),
    costo_adquisicion: leerDinero(r, 'costo_adquisicion', 'Calzado'),
    precio_publico: leerDinero(r, 'precio_publico', 'Calzado'),
    precio_minimo: leerDinero(r, 'precio_minimo', 'Calzado'),
    precio_fijo: leerBooleano(r, 'precio_fijo', 'Calzado'),
    en_oferta: leerBooleanoConDefecto(r, 'en_oferta', 'Calzado', false),
    visible_catalogo: leerBooleanoConDefecto(r, 'visible_catalogo', 'Calzado', false),
    imagen_url: leerTextoOpcional(r, 'imagen_url', 'Calzado'),
    descripcion: leerTextoOpcional(r, 'descripcion', 'Calzado'),
    activo: leerBooleanoConDefecto(r, 'activo', 'Calzado', true),
    creado_en: creado,
    actualizado_en: r['actualizado_en'] ? leerFecha(r, 'actualizado_en', 'Calzado') : creado,
  };
}

/** Clave de agrupación de un modelo sin talla (para validar cambios de talla). */
export function claveModeloSinTalla(calzado: Pick<Calzado, 'marca' | 'modelo' | 'color'>): string {
  return [calzado.marca, calzado.modelo, calzado.color].map((parte) => parte.trim().toLowerCase()).join('|');
}
