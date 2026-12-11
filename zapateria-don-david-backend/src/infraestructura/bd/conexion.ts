/**
 * Pool de conexiones a PostgreSQL (agente 03).
 *
 * - Se configura con `DATABASE_URL` (y opcionales `PG_POOL_MAX`, `PG_IDLE_TIMEOUT_MS`,
 *   `PG_CONNECTION_TIMEOUT_MS`, `PG_STATEMENT_TIMEOUT_MS`, `PG_SSL`).
 * - El pool se crea de forma perezosa en el primer uso: importar este módulo no abre
 *   conexiones ni exige variables de entorno (permite compilar y probar sin BD).
 * - `NUMERIC` se entrega como `string` (comportamiento por omisión de `pg`) para que el
 *   dominio lo convierta a centavos sin coma flotante (`textoACentavos`).
 * - `DATE` se entrega como `string` "AAAA-MM-DD" para no desplazar el día de negocio por
 *   la zona horaria del proceso Node.
 */
import 'dotenv/config';
import pg from 'pg';
import type { Pool, PoolClient, PoolConfig, QueryResultRow } from 'pg';

const { Pool: PoolPg, types } = pg;

/** OID 1082 = DATE. */
const OID_DATE = 1082;
types.setTypeParser(OID_DATE, (valor: string) => valor);

/** Cualquier objeto capaz de ejecutar consultas: el pool o un cliente en transacción. */
export type Consultor = Pick<Pool | PoolClient, 'query'>;

let poolCompartido: Pool | null = null;

function leerEntero(nombre: string, porDefecto: number): number {
  const texto = process.env[nombre];
  if (texto === undefined || texto.trim() === '') return porDefecto;
  const numero = Number(texto);
  if (!Number.isInteger(numero) || numero < 0) {
    throw new Error(`La variable de entorno ${nombre} debe ser un entero no negativo.`);
  }
  return numero;
}

/** Construye la configuración del pool a partir de las variables de entorno. */
export function configuracionDesdeEntorno(): PoolConfig {
  const cadena = process.env['DATABASE_URL'];
  if (!cadena || cadena.trim() === '') {
    throw new Error('Falta la variable de entorno DATABASE_URL (postgres://usuario:clave@host:5432/base).');
  }
  const ssl = process.env['PG_SSL'] === 'true' ? { rejectUnauthorized: true } : undefined;
  const tiempoSentencia = leerEntero('PG_STATEMENT_TIMEOUT_MS', 15_000);
  return {
    connectionString: cadena,
    max: leerEntero('PG_POOL_MAX', 10),
    idleTimeoutMillis: leerEntero('PG_IDLE_TIMEOUT_MS', 30_000),
    connectionTimeoutMillis: leerEntero('PG_CONNECTION_TIMEOUT_MS', 5_000),
    application_name: 'zapateria-don-david-backend',
    ...(tiempoSentencia > 0 ? { statement_timeout: tiempoSentencia } : {}),
    ...(ssl ? { ssl } : {}),
  };
}

/** Devuelve el pool compartido del proceso (lo crea en la primera llamada). */
export function obtenerPool(): Pool {
  if (!poolCompartido) {
    const pool = new PoolPg(configuracionDesdeEntorno());
    // Un cliente inactivo que pierde la conexión emite 'error'; sin este manejador Node
    // terminaría el proceso. El pool descarta ese cliente y crea otro en el siguiente uso.
    pool.on('error', (error: Error) => {
      console.error('[bd] Error en un cliente inactivo del pool:', error.message);
    });
    poolCompartido = pool;
  }
  return poolCompartido;
}

/** Consulta de conveniencia fuera de transacción (lecturas simples). */
export async function consultar<T extends QueryResultRow = QueryResultRow>(
  texto: string,
  valores: readonly unknown[] = [],
): Promise<T[]> {
  const resultado = await obtenerPool().query<T>(texto, valores as unknown[]);
  return resultado.rows;
}

/** Verificación de salud de la conexión (para `GET /api/salud`). */
export async function verificarConexion(): Promise<boolean> {
  try {
    await obtenerPool().query('SELECT 1');
    return true;
  } catch {
    return false;
  }
}

/** Cierra el pool (al apagar el servidor o al terminar un script). */
export async function cerrarPool(): Promise<void> {
  if (poolCompartido) {
    const pool = poolCompartido;
    poolCompartido = null;
    await pool.end();
  }
}
