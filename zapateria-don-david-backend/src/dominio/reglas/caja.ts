/** Reglas puras de corte de caja y folios (encargo §4.7). */
import type { Centavos } from '../comunes/dinero.js';
import { diaDeNegocioCompacto } from '../comunes/fechas.js';
import type { CorteCaja } from '../entidades/corte_caja.js';

export type TotalesCorte = Pick<
  CorteCaja,
  'total_efectivo' | 'total_transferencia' | 'total_terminal' | 'total_abonos' | 'total_devoluciones'
>;

/** total_neto = efectivo + transferencia + terminal + abonos − devoluciones. */
export function calcularTotalNetoCorte(totales: TotalesCorte): Centavos {
  return (
    totales.total_efectivo +
    totales.total_transferencia +
    totales.total_terminal +
    totales.total_abonos -
    totales.total_devoluciones
  );
}

export type TipoFolio = 'VENTA' | 'APARTADO';

const PREFIJOS_FOLIO: Readonly<Record<TipoFolio, string>> = { VENTA: 'V', APARTADO: 'A' };

/** Formato: `V-{CLAVE_SUC}-{AAAAMMDD}-{####}` y `A-{CLAVE_SUC}-{AAAAMMDD}-{####}` (día de negocio). */
export function formatearFolio(tipo: TipoFolio, claveSucursal: string, instante: Date, consecutivo: number): string {
  const numero = String(consecutivo).padStart(4, '0');
  return `${PREFIJOS_FOLIO[tipo]}-${claveSucursal.toUpperCase()}-${diaDeNegocioCompacto(instante)}-${numero}`;
}
