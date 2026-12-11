/**
 * Sanitizadores de calzado por rol (encargo §4.5).
 *
 * Ejemplo — entrada (montos en centavos):
 *   { id, marca: 'Flexi', modelo: '1201', color: 'Negro', talla: 25.5,
 *     costo_adquisicion: 65000, precio_publico: 129950, precio_minimo: 110000,
 *     margen_utilidad: 64950, precio_fijo: false, en_oferta: true, visible_catalogo: true,
 *     imagen_url: 'https://…', descripcion: 'Choclo de piel', activo: true, creado_en, actualizado_en }
 *
 *   sanitizarCalzadoPorRol(c, 'DUENO')       → igual que la entrada.
 *   sanitizarCalzadoPorRol(c, 'GERENTE')     → igual que la entrada.
 *   sanitizarCalzadoPorRol(c, 'VENDEDOR')    → sin costo_adquisicion ni margen_utilidad.
 *   sanitizarCalzadoPorRol(c, 'ALMACENISTA') → sin costo_adquisicion ni margen_utilidad.
 *   sanitizarCalzadoPublico(c) → { id, marca: 'Flexi', modelo: '1201', color: 'Negro', talla: 25.5,
 *     precio_publico: 129950, precio_fijo: false, en_oferta: true, imagen_url: 'https://…',
 *     descripcion: 'Choclo de piel' }   (sin precio_minimo, costos, margen, activo, visibilidad ni auditoría)
 */
import type { Calzado } from '../entidades/calzado.js';
import type { RolUsuario } from '../entidades/rol_usuario.js';
import { puedeVerCostos } from '../permisos/permisos.js';

export type CamposCosto = 'costo_adquisicion' | 'margen_utilidad';

/** Vista del calzado según el rol: completa para DUENO/GERENTE y sin costos para los demás. */
export type CalzadoSegunRol<T> = T | Omit<T, CamposCosto>;

export function sanitizarCalzadoPorRol<T extends { costo_adquisicion: number }>(
  calzado: T,
  rol: RolUsuario,
): CalzadoSegunRol<T> {
  if (puedeVerCostos(rol)) return calzado;
  const { costo_adquisicion: _costo, margen_utilidad: _margen, ...sinCostos } = calzado as T & {
    margen_utilidad?: unknown;
  };
  return sinCostos as Omit<T, CamposCosto>;
}

export function sanitizarListaCalzadoPorRol<T extends { costo_adquisicion: number }>(
  lista: readonly T[],
  rol: RolUsuario,
): CalzadoSegunRol<T>[] {
  return lista.map((calzado) => sanitizarCalzadoPorRol(calzado, rol));
}

/** Campos que puede ver el público (lista blanca: cualquier campo nuevo queda oculto por defecto). */
export type CalzadoPublico = Pick<
  Calzado,
  'id' | 'marca' | 'modelo' | 'color' | 'talla' | 'precio_publico' | 'precio_fijo' | 'en_oferta' | 'imagen_url' | 'descripcion'
>;

export function sanitizarCalzadoPublico(calzado: Calzado): CalzadoPublico {
  return {
    id: calzado.id,
    marca: calzado.marca,
    modelo: calzado.modelo,
    color: calzado.color,
    talla: calzado.talla,
    precio_publico: calzado.precio_publico,
    precio_fijo: calzado.precio_fijo,
    en_oferta: calzado.en_oferta,
    imagen_url: calzado.imagen_url,
    descripcion: calzado.descripcion,
  };
}
