/** Tipos compartidos por los puertos de repositorio. */

export interface Paginacion {
  pagina: number;
  por_pagina: number;
}

export interface ResultadoPaginado<T> {
  elementos: T[];
  total: number;
}

/** Rango de fechas inclusivo (instantes UTC). */
export interface RangoFechas {
  desde: Date;
  hasta: Date;
}

/**
 * Alcance de sucursal de una consulta: `null` solo para el Dueño en vista consolidada.
 * Lo resuelve el caso de uso con `resolverSucursalActiva`.
 */
export type AlcanceSucursal = string | null;
