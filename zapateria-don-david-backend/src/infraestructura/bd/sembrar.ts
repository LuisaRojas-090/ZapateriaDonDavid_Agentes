/**
 * `npm run seed`: carga `database/semillas/*.sql` en orden, todo en UNA transacción.
 *
 * - Exige que el esquema exista (`npm run migrate` primero).
 * - Las semillas son idempotentes (ON CONFLICT DO NOTHING): repetir el comando es seguro.
 * - Se niega a correr con NODE_ENV=production salvo que se pase `--forzar`, porque las
 *   semillas incluyen usuarios de prueba con contraseña conocida.
 */
import { cerrarPool } from './conexion.js';
import { ejecutarEnTransaccion } from './transaccion.js';
import { DIRECTORIO_SEMILLAS, describirErrorPg, esPuntoDeEntrada, leerArchivosSql } from './archivos_sql.js';

const PATRON_SEMILLA = /^[a-z0-9_]+\.sql$/;

/** Tablas que se cuentan al final para el reporte. */
const TABLAS_REPORTE = [
  'sucursales',
  'configuracion_sucursal',
  'empleados',
  'clientes',
  'calzado',
  'existencias_sucursal',
  'historial_precios',
  'apartados',
  'abonos_apartado',
  'traspasos',
] as const;

export async function cargarSemillas(): Promise<Record<string, number>> {
  const semillas = await leerArchivosSql(DIRECTORIO_SEMILLAS, PATRON_SEMILLA);
  if (semillas.length === 0) throw new Error(`No hay semillas en ${DIRECTORIO_SEMILLAS}.`);

  return ejecutarEnTransaccion(async (client) => {
    const esquema = await client.query<{ existe: boolean }>(
      "SELECT to_regclass('public.sucursales') IS NOT NULL AS existe",
    );
    if (!esquema.rows[0]?.existe) {
      throw new Error('El esquema no existe. Ejecuta primero: npm run migrate');
    }

    for (const semilla of semillas) {
      try {
        await client.query(semilla.contenido);
        console.log(`[seed] cargada  ${semilla.nombre}`);
      } catch (error) {
        throw new Error(`Falló la semilla ${semilla.nombre}: ${describirErrorPg(error)}`, { cause: error });
      }
    }

    const conteos: Record<string, number> = {};
    for (const tabla of TABLAS_REPORTE) {
      // Nombres fijos de la lista anterior: no hay entrada externa en el SQL.
      const fila = await client.query<{ total: string }>(`SELECT count(*) AS total FROM ${tabla}`);
      conteos[tabla] = Number(fila.rows[0]?.total ?? 0);
    }
    return conteos;
  });
}

async function principal(): Promise<void> {
  try {
    if (process.env['NODE_ENV'] === 'production' && !process.argv.includes('--forzar')) {
      throw new Error('Las semillas contienen usuarios de prueba; no se cargan en producción (usa --forzar si es intencional).');
    }
    const conteos = await cargarSemillas();
    console.log('[seed] Listo. Filas por tabla:');
    console.table(conteos);
  } catch (error) {
    console.error(`[seed] ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  } finally {
    await cerrarPool();
  }
}

if (esPuntoDeEntrada(import.meta.url)) {
  void principal();
}
