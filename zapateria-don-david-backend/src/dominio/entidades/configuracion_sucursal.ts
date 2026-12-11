import { comoRegistro, leerFecha, leerNumero, leerTexto, leerTextoOpcional } from '../comunes/normalizacion.js';

/**
 * Configuración comercial por sucursal (encargo §4.6 y hallazgo 7.4).
 * Rangos: 0 ≤ pct_max_descuento ≤ 100 y 0 < pct_anticipo_minimo ≤ 100.
 */
export interface ConfiguracionSucursal {
  sucursal_id: string;
  /** Porcentaje máximo de rebaja que autoriza el Gerente sobre `precio_publico`. */
  pct_max_descuento: number;
  /** Porcentaje del precio total exigido como anticipo al abrir un apartado. */
  pct_anticipo_minimo: number;
  actualizado_por: string | null;
  actualizado_en: Date;
}

/** Valores semilla PROVISIONALES (hallazgo 7.16): los confirma el cliente en el Sprint 1. */
export const CONFIGURACION_COMERCIAL_PROVISIONAL = {
  pct_max_descuento: 10,
  pct_anticipo_minimo: 20,
} as const;

export function normalizarConfiguracionSucursal(valor: unknown): ConfiguracionSucursal {
  const r = comoRegistro(valor, 'ConfiguracionSucursal');
  return {
    sucursal_id: leerTexto(r, 'sucursal_id', 'ConfiguracionSucursal'),
    pct_max_descuento: leerNumero(r, 'pct_max_descuento', 'ConfiguracionSucursal'),
    pct_anticipo_minimo: leerNumero(r, 'pct_anticipo_minimo', 'ConfiguracionSucursal'),
    actualizado_por: leerTextoOpcional(r, 'actualizado_por', 'ConfiguracionSucursal'),
    actualizado_en: leerFecha(r, 'actualizado_en', 'ConfiguracionSucursal'),
  };
}
