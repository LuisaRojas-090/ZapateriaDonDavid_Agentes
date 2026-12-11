/**
 * Transacciones ACID sobre `pg` (agente 03).
 *
 * - `ejecutarEnTransaccion(callback)`: toma un cliente del pool, ejecuta BEGIN, corre el
 *   callback y hace COMMIT; si el callback lanza, hace ROLLBACK y propaga el MISMO error
 *   (incluidos los `ErrorAplicacion` del dominio). Siempre libera el cliente.
 * - `EjecutorTransaccionalPg`: implementación del puerto `EjecutorTransaccional` para que
 *   los casos de uso pidan atomicidad sin importar `pg`.
 * - `clienteDeContexto(contexto)`: los repositorios Pg recuperan el `PoolClient` del
 *   contexto opaco. Rechaza contextos ajenos o de transacciones ya terminadas.
 */
import type { Pool, PoolClient } from 'pg';
import type { ContextoTransaccional, EjecutorTransaccional } from '../../aplicacion/puertos/transaccion.js';
import { obtenerPool } from './conexion.js';

export type NivelAislamiento = 'READ COMMITTED' | 'REPEATABLE READ' | 'SERIALIZABLE';

export interface OpcionesTransaccion {
  /** Por omisión READ COMMITTED; el bloqueo de filas se hace con `SELECT … FOR UPDATE`. */
  aislamiento?: NivelAislamiento;
  /**
   * Reintentos ante fallos de serialización (40001) o interbloqueo (40P01). Por omisión 0.
   * Úsalo solo si el callback no tiene efectos fuera de la BD, porque se vuelve a ejecutar.
   */
  reintentos?: number;
  /** Pool alternativo (pruebas). Por omisión, el pool compartido. */
  pool?: Pool;
}

/** SQLSTATE que justifican repetir la transacción completa. */
const CODIGOS_REINTENTABLES = new Set(['40001', '40P01']);

function esErrorReintentable(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof (error as { code: unknown }).code === 'string' &&
    CODIGOS_REINTENTABLES.has((error as { code: string }).code)
  );
}

async function intentarUnaVez<T>(
  pool: Pool,
  aislamiento: NivelAislamiento,
  callback: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  let clienteDanado: Error | undefined;
  try {
    await client.query(`BEGIN ISOLATION LEVEL ${aislamiento}`);
    try {
      const resultado = await callback(client);
      await client.query('COMMIT');
      return resultado;
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch (errorRollback) {
        // La conexión quedó en estado desconocido: se destruye en lugar de devolverla al pool.
        clienteDanado = errorRollback instanceof Error ? errorRollback : new Error(String(errorRollback));
      }
      throw error;
    }
  } finally {
    client.release(clienteDanado);
  }
}

/**
 * Ejecuta `callback` dentro de BEGIN / COMMIT. Si lanza, hace ROLLBACK y relanza el error
 * original. El cliente siempre se libera.
 */
export async function ejecutarEnTransaccion<T>(
  callback: (client: PoolClient) => Promise<T>,
  opciones: OpcionesTransaccion = {},
): Promise<T> {
  const pool = opciones.pool ?? obtenerPool();
  const aislamiento = opciones.aislamiento ?? 'READ COMMITTED';
  const reintentos = Math.max(0, Math.trunc(opciones.reintentos ?? 0));

  for (let intento = 0; ; intento += 1) {
    try {
      return await intentarUnaVez(pool, aislamiento, callback);
    } catch (error) {
      if (intento < reintentos && esErrorReintentable(error)) continue;
      throw error;
    }
  }
}

// ─────────────────────── Implementación del puerto EjecutorTransaccional ───────────────────────

/** Contexto concreto: envuelve el `PoolClient` de la transacción en curso. */
class ContextoTransaccionalPg implements ContextoTransaccional {
  readonly tipo = 'contexto-transaccional' as const;
  #cliente: PoolClient | null;

  constructor(cliente: PoolClient) {
    this.#cliente = cliente;
  }

  get cliente(): PoolClient {
    if (!this.#cliente) {
      throw new Error('El contexto transaccional ya terminó (COMMIT o ROLLBACK); no puede reutilizarse.');
    }
    return this.#cliente;
  }

  cerrar(): void {
    this.#cliente = null;
  }
}

/**
 * Recupera el `PoolClient` de un contexto creado por `EjecutorTransaccionalPg`.
 * Los repositorios Pg lo usan en todo método que mueva stock o dinero.
 */
export function clienteDeContexto(contexto: ContextoTransaccional): PoolClient {
  if (!(contexto instanceof ContextoTransaccionalPg)) {
    throw new Error('El contexto transaccional no fue creado por EjecutorTransaccionalPg.');
  }
  return contexto.cliente;
}

export class EjecutorTransaccionalPg implements EjecutorTransaccional {
  readonly #opciones: OpcionesTransaccion;

  constructor(opciones: OpcionesTransaccion = {}) {
    this.#opciones = opciones;
  }

  ejecutar<T>(trabajo: (contexto: ContextoTransaccional) => Promise<T>): Promise<T> {
    return ejecutarEnTransaccion(async (client) => {
      const contexto = new ContextoTransaccionalPg(client);
      try {
        return await trabajo(contexto);
      } finally {
        contexto.cerrar();
      }
    }, this.#opciones);
  }
}

/** Fábrica para `FabricasInfraestructura.transacciones` del contenedor. */
export function crearEjecutorTransaccionalPg(opciones: OpcionesTransaccion = {}): EjecutorTransaccional {
  return new EjecutorTransaccionalPg(opciones);
}
