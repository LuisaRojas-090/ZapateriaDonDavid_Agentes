/**
 * Implementación PostgreSQL del puerto `GeneradorFolio` (agente 06).
 *
 * Consecutivo atómico por sucursal, tipo y día de negocio (America/Mexico_City) sobre
 * `folios_consecutivos`, dentro de la MISMA transacción que inserta la venta o el apartado:
 * el UPSERT bloquea la fila del día, así dos cajas nunca obtienen el mismo número y, si la
 * venta se revierte, el consecutivo también.
 */
import { diaDeNegocio, formatearFolio, leerEntero, type TipoFolio } from '../../dominio/index.js';
import type { ContextoTransaccional, GeneradorFolio } from '../../aplicacion/puertos/index.js';
import { clienteDeContexto } from '../bd/transaccion.js';

export class GeneradorFolioPg implements GeneradorFolio {
  async siguienteFolio(
    contexto: ContextoTransaccional,
    tipo: TipoFolio,
    sucursal: { id: string; clave: string },
    instante: Date,
  ): Promise<string> {
    const { rows } = await clienteDeContexto(contexto).query(
      `INSERT INTO folios_consecutivos (sucursal_id, tipo, dia, ultimo) VALUES ($1, $2, $3, 1)
       ON CONFLICT (sucursal_id, tipo, dia) DO UPDATE SET ultimo = folios_consecutivos.ultimo + 1
       RETURNING ultimo`,
      [sucursal.id, tipo, diaDeNegocio(instante)],
    );
    const fila = rows[0] as Record<string, unknown> | undefined;
    if (!fila) throw new Error('No se pudo generar el folio consecutivo.');
    return formatearFolio(tipo, sucursal.clave, instante, leerEntero(fila, 'ultimo', 'Folio'));
  }
}

export function crearGeneradorFolioPg(): GeneradorFolio {
  return new GeneradorFolioPg();
}
