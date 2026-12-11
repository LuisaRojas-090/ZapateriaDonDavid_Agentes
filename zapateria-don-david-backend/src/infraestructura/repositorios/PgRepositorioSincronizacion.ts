/**
 * Repositorio PostgreSQL de la cola offline (agente 06): busca un `operacion_offline_uuid`
 * en ventas, apartados, abonos y movimientos (todas con UNIQUE sobre esa columna).
 *
 * `buscarOperacionProcesadaParaActualizar` toma primero `pg_advisory_xact_lock` sobre el
 * UUID: dos lotes que reenvían la misma operación a la vez se serializan y el segundo ve
 * la operación ya registrada (el UNIQUE de BD queda como última barrera).
 */
import type { Pool } from 'pg';
import { comoRegistro, leerEnum, leerTexto, leerTextoOpcional, TIPOS_OPERACION_OFFLINE } from '../../dominio/index.js';
import type {
  ContextoTransaccional,
  OperacionYaProcesada,
  RepositorioSincronizacion,
} from '../../aplicacion/puertos/index.js';
import { obtenerPool, type Consultor } from '../bd/conexion.js';
import { clienteDeContexto } from '../bd/transaccion.js';

const CONSULTA = `
  SELECT 'VENTA' AS tipo, id AS entidad_id, folio FROM ventas WHERE operacion_offline_uuid = $1
  UNION ALL
  SELECT 'APARTADO', id, folio FROM apartados WHERE operacion_offline_uuid = $1
  UNION ALL
  SELECT 'ABONO_APARTADO', b.id, a.folio FROM abonos_apartado b JOIN apartados a ON a.id = b.apartado_id
   WHERE b.operacion_offline_uuid = $1
  UNION ALL
  SELECT 'MOVIMIENTO_ALMACEN', id, NULL FROM movimientos_almacen WHERE operacion_offline_uuid = $1
  LIMIT 1`;

function normalizar(uuid: string, fila: unknown): OperacionYaProcesada {
  const r = comoRegistro(fila, 'OperacionYaProcesada');
  return {
    operacion_offline_uuid: uuid,
    tipo: leerEnum(r, 'tipo', TIPOS_OPERACION_OFFLINE, 'OperacionYaProcesada'),
    entidad_id: leerTexto(r, 'entidad_id', 'OperacionYaProcesada'),
    folio: leerTextoOpcional(r, 'folio', 'OperacionYaProcesada'),
  };
}

async function buscar(consultor: Consultor, uuid: string): Promise<OperacionYaProcesada | null> {
  const { rows } = await consultor.query(CONSULTA, [uuid]);
  return rows[0] ? normalizar(uuid, rows[0]) : null;
}

export class PgRepositorioSincronizacion implements RepositorioSincronizacion {
  readonly #consultor: Consultor | null;

  constructor(consultor?: Consultor | Pool) {
    this.#consultor = consultor ?? null;
  }

  buscarOperacionProcesada(operacionOfflineUuid: string): Promise<OperacionYaProcesada | null> {
    return buscar(this.#consultor ?? obtenerPool(), operacionOfflineUuid);
  }

  async buscarOperacionProcesadaParaActualizar(
    contexto: ContextoTransaccional,
    operacionOfflineUuid: string,
  ): Promise<OperacionYaProcesada | null> {
    const cliente = clienteDeContexto(contexto);
    await cliente.query("SELECT pg_advisory_xact_lock(hashtextextended('offline:' || $1, 0))", [operacionOfflineUuid]);
    return buscar(cliente, operacionOfflineUuid);
  }
}

export function crearPgRepositorioSincronizacion(consultor?: Consultor | Pool): RepositorioSincronizacion {
  return new PgRepositorioSincronizacion(consultor);
}
