/** Reglas puras de precios y rebajas (encargo §4.1). Todos los montos en centavos. */
import { type Centavos, formatearPesos } from '../comunes/dinero.js';
import type { ErroresPorCampo } from '../errores/errores.js';
import type { Calzado } from '../entidades/calzado.js';
import type { ConfiguracionSucursal } from '../entidades/configuracion_sucursal.js';
import { agregarError, resultadoDesdeErrores, type ResultadoValidacion } from './motor_validacion.js';

export const MENSAJES_PRECIOS = {
  precioMinimoMayor: 'El precio mínimo no puede ser mayor que el precio al público.',
  precioFijo: 'Este calzado tiene precio fijo: no admite rebajas.',
  precioSuperiorAlPublico: 'El precio final no puede ser mayor que el precio al público.',
  rebajaExcedida: (limite: Centavos, pct: number) =>
    `La rebaja excede lo autorizado: el precio final no puede ser menor a ${formatearPesos(limite)} (rebaja máxima ${pct} % y precio mínimo).`,
} as const;

export interface PreciosCalzado {
  costo_adquisicion: Centavos;
  precio_publico: Centavos;
  precio_minimo: Centavos;
}

/**
 * Reglas cruzadas de un juego de precios:
 * `precio_publico > 0`, `precio_minimo > 0`, `costo_adquisicion >= 0` (los garantiza el esquema)
 * y `precio_minimo <= precio_publico`.
 */
export function validarConsistenciaPrecios(precios: PreciosCalzado, errores: ErroresPorCampo = {}): ErroresPorCampo {
  if (precios.precio_minimo > precios.precio_publico) {
    agregarError(errores, 'precio_minimo', MENSAJES_PRECIOS.precioMinimoMayor);
  }
  return errores;
}

/**
 * Precio unitario más bajo permitido para una línea:
 * - `precio_fijo = true`  → exactamente `precio_publico`.
 * - `precio_fijo = false` → `max(precio_minimo, precio_publico × (1 − pct_max_descuento / 100))`,
 *   redondeando la rebaja hacia abajo para no permitir nunca un precio menor al autorizado.
 */
export function calcularPrecioMinimoPermitido(
  calzado: Pick<Calzado, 'precio_publico' | 'precio_minimo' | 'precio_fijo'>,
  pctMaxDescuento: number,
): Centavos {
  if (calzado.precio_fijo) return calzado.precio_publico;
  const rebajaMaxima = Math.floor((calzado.precio_publico * pctMaxDescuento) / 100);
  return Math.max(calzado.precio_minimo, calzado.precio_publico - rebajaMaxima);
}

/** Devuelve el mensaje de error de una línea o `null` si el precio final es válido. */
export function validarPrecioFinal(
  calzado: Pick<Calzado, 'precio_publico' | 'precio_minimo' | 'precio_fijo'>,
  precioFinal: Centavos,
  pctMaxDescuento: number,
): string | null {
  if (precioFinal > calzado.precio_publico) return MENSAJES_PRECIOS.precioSuperiorAlPublico;
  if (calzado.precio_fijo) {
    return precioFinal === calzado.precio_publico ? null : MENSAJES_PRECIOS.precioFijo;
  }
  const limite = calcularPrecioMinimoPermitido(calzado, pctMaxDescuento);
  return precioFinal >= limite ? null : MENSAJES_PRECIOS.rebajaExcedida(limite, pctMaxDescuento);
}

export interface LineaConPrecio {
  calzado_id: string;
  precio_final: Centavos;
}

/**
 * Valida las rebajas de todas las líneas de una venta. Los errores se devuelven por línea:
 * `detalles[i].precio_final`. Las líneas cuyo calzado no se encontró se reportan en
 * `detalles[i].calzado_id`.
 */
export function validarRebajasVenta(
  lineas: readonly LineaConPrecio[],
  calzadosPorId: ReadonlyMap<string, Pick<Calzado, 'precio_publico' | 'precio_minimo' | 'precio_fijo'>>,
  configuracion: Pick<ConfiguracionSucursal, 'pct_max_descuento'>,
): ResultadoValidacion {
  const errores: ErroresPorCampo = {};
  lineas.forEach((linea, indice) => {
    const calzado = calzadosPorId.get(linea.calzado_id);
    if (!calzado) {
      agregarError(errores, `detalles[${indice}].calzado_id`, 'El calzado seleccionado no existe o está dado de baja.');
      return;
    }
    const mensaje = validarPrecioFinal(calzado, linea.precio_final, configuracion.pct_max_descuento);
    if (mensaje) agregarError(errores, `detalles[${indice}].precio_final`, mensaje);
  });
  return resultadoDesdeErrores(errores);
}
