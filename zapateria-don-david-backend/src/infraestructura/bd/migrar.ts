/**
 * `npm run migrate`: aplica en orden las migraciones de `database/migraciones/NNN_*.sql`.
 *
 * - Cada archivo corre en su propia transacción (`ejecutarEnTransaccion`): o se aplica
 *   completo o no deja rastro.
 * - La tabla `migraciones_aplicadas` registra nombre y checksum; una migración ya aplicada
 *   no se repite, y si su archivo cambió después, el proceso se detiene con error.
 * - `pg_advisory_xact_lock` serializa dos ejecuciones simultáneas (p. ej. dos despliegues).
 */
import type { PoolClient } from 'pg';
import { cerrarPool } from './conexion.js';
import { ejecutarEnTransaccion } from './transaccion.js';
import {
  DIRECTORIO_MIGRACIONES,
  describirErrorPg,
  esPuntoDeEntrada,
  leerArchivosSql,
  type ArchivoSql,
} from './archivos_sql.js';

/** Clave arbitraria y fija del candado consultivo de migraciones. */
const CANDADO_MIGRACIONES = 731_200_301;
const PATRON_MIGRACION = /^\d{3}_[a-z0-9_]+\.sql$/;

/**
 * Migraciones que todo despliegue debe contener: 001 crea el esquema y 002 vuelve
 * inmutable `historial_precios`. Si falta alguna, no se aplica nada.
 */
export const MIGRACIONES_REQUERIDAS = [
  '001_esquema_inicial.sql',
  '002_historial_precios_inmutable.sql',
] as const;

/** Exige las migraciones requeridas y una numeración consecutiva sin huecos ni duplicados (001, 002, …). */
export function validarSecuencia(nombres: readonly string[]): void {
  const faltantes = MIGRACIONES_REQUERIDAS.filter((requerida) => !nombres.includes(requerida));
  if (faltantes.length > 0) {
    throw new Error(`Faltan migraciones obligatorias en ${DIRECTORIO_MIGRACIONES}: ${faltantes.join(', ')}.`);
  }
  nombres.forEach((nombre, indice) => {
    const esperado = String(indice + 1).padStart(3, '0');
    if (!nombre.startsWith(`${esperado}_`)) {
      throw new Error(`Secuencia de migraciones inválida: se esperaba ${esperado}_*.sql y se encontró ${nombre}.`);
    }
  });
}

export interface ResultadoMigracion {
  aplicadas: string[];
  omitidas: string[];
}

async function prepararControl(client: PoolClient): Promise<void> {
  await client.query('SELECT pg_advisory_xact_lock($1)', [CANDADO_MIGRACIONES]);
  await client.query(`
    CREATE TABLE IF NOT EXISTS migraciones_aplicadas (
      nombre       VARCHAR(255) PRIMARY KEY,
      checksum     CHAR(64)     NOT NULL,
      aplicada_en  TIMESTAMPTZ  NOT NULL DEFAULT now()
    )`);
}

/** Aplica una migración si hace falta. Devuelve `true` si la aplicó. */
async function aplicarSiFalta(migracion: ArchivoSql): Promise<boolean> {
  return ejecutarEnTransaccion(async (client) => {
    await prepararControl(client);
    const previa = await client.query<{ checksum: string }>(
      'SELECT checksum FROM migraciones_aplicadas WHERE nombre = $1',
      [migracion.nombre],
    );
    const registro = previa.rows[0];
    if (registro) {
      if (registro.checksum !== migracion.checksum) {
        throw new Error(
          `La migración ${migracion.nombre} ya se aplicó pero su archivo cambió. ` +
            'No edites migraciones aplicadas: crea una nueva (NNN_descripcion.sql).',
        );
      }
      return false;
    }
    await client.query(migracion.contenido);
    await client.query('INSERT INTO migraciones_aplicadas (nombre, checksum) VALUES ($1, $2)', [
      migracion.nombre,
      migracion.checksum,
    ]);
    return true;
  });
}

export async function aplicarMigraciones(): Promise<ResultadoMigracion> {
  const migraciones = await leerArchivosSql(DIRECTORIO_MIGRACIONES, PATRON_MIGRACION);
  if (migraciones.length === 0) {
    throw new Error(`No hay migraciones en ${DIRECTORIO_MIGRACIONES}.`);
  }
  validarSecuencia(migraciones.map((migracion) => migracion.nombre));
  const resultado: ResultadoMigracion = { aplicadas: [], omitidas: [] };
  for (const migracion of migraciones) {
    try {
      const aplicada = await aplicarSiFalta(migracion);
      (aplicada ? resultado.aplicadas : resultado.omitidas).push(migracion.nombre);
      console.log(`[migrate] ${aplicada ? 'aplicada ' : 'ya estaba'}  ${migracion.nombre}`);
    } catch (error) {
      throw new Error(`Falló la migración ${migracion.nombre}: ${describirErrorPg(error)}`, { cause: error });
    }
  }
  return resultado;
}

async function principal(): Promise<void> {
  try {
    const { aplicadas, omitidas } = await aplicarMigraciones();
    console.log(`[migrate] Listo: ${aplicadas.length} aplicada(s), ${omitidas.length} ya existente(s).`);
  } catch (error) {
    console.error(`[migrate] ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  } finally {
    await cerrarPool();
  }
}

if (esPuntoDeEntrada(import.meta.url)) {
  void principal();
}
