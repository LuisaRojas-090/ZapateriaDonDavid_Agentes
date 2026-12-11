import type { Centavos } from '../comunes/dinero.js';
import type { FechaCalendario } from '../comunes/fechas.js';
import {
  comoRegistro,
  leerDinero,
  leerEnteroOpcional,
  leerFecha,
  leerFechaCalendario,
  leerTexto,
} from '../comunes/normalizacion.js';

/**
 * Corte de caja diario de una sucursal. El "día" se calcula en America/Mexico_City.
 * - total_efectivo / total_transferencia / total_terminal: ventas COMPLETADAS por método.
 * - total_abonos: anticipos y abonos de apartados del día (todos los métodos).
 * - total_devoluciones: importe de ventas devueltas en el día.
 * - total_neto = efectivo + transferencia + terminal + abonos − devoluciones.
 */
export interface CorteCaja {
  id: string;
  sucursal_id: string;
  usuario_id: string;
  fecha_corte: FechaCalendario;
  total_efectivo: Centavos;
  total_transferencia: Centavos;
  total_terminal: Centavos;
  total_abonos: Centavos;
  total_devoluciones: Centavos;
  total_neto: Centavos;
  numero_ventas: number;
  cerrado_en: Date;
}

export function normalizarCorteCaja(valor: unknown): CorteCaja {
  const r = comoRegistro(valor, 'CorteCaja');
  return {
    id: leerTexto(r, 'id', 'CorteCaja'),
    sucursal_id: leerTexto(r, 'sucursal_id', 'CorteCaja'),
    usuario_id: leerTexto(r, 'usuario_id', 'CorteCaja'),
    fecha_corte: leerFechaCalendario(r, 'fecha_corte', 'CorteCaja'),
    total_efectivo: leerDinero(r, 'total_efectivo', 'CorteCaja'),
    total_transferencia: leerDinero(r, 'total_transferencia', 'CorteCaja'),
    total_terminal: leerDinero(r, 'total_terminal', 'CorteCaja'),
    total_abonos: leerDinero(r, 'total_abonos', 'CorteCaja'),
    total_devoluciones: leerDinero(r, 'total_devoluciones', 'CorteCaja'),
    total_neto: leerDinero(r, 'total_neto', 'CorteCaja'),
    numero_ventas: leerEnteroOpcional(r, 'numero_ventas', 'CorteCaja') ?? 0,
    cerrado_en: leerFecha(r, 'cerrado_en', 'CorteCaja'),
  };
}
