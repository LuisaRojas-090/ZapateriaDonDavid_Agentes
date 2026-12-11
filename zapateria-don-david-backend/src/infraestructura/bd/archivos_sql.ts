/** Utilidades compartidas por los scripts `npm run migrate` y `npm run seed` (agente 03). */
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** Carpeta `database/` en la raíz del backend (vale igual desde `src/` con tsx que desde `dist/`). */
export const DIRECTORIO_DATABASE = fileURLToPath(new URL('../../../database/', import.meta.url));
export const DIRECTORIO_MIGRACIONES = join(DIRECTORIO_DATABASE, 'migraciones');
export const DIRECTORIO_SEMILLAS = join(DIRECTORIO_DATABASE, 'semillas');

export interface ArchivoSql {
  nombre: string;
  contenido: string;
  /** SHA-256 del contenido: detecta migraciones ya aplicadas que se modificaron después. */
  checksum: string;
}

/** Lee los `.sql` de una carpeta cuyo nombre cumple `patron`, en orden lexicográfico. */
export async function leerArchivosSql(directorio: string, patron: RegExp): Promise<ArchivoSql[]> {
  const nombres = (await readdir(directorio)).filter((nombre) => patron.test(nombre)).sort();
  return Promise.all(
    nombres.map(async (nombre) => {
      const contenido = await readFile(join(directorio, nombre), 'utf8');
      const checksum = createHash('sha256').update(contenido).digest('hex');
      return { nombre, contenido, checksum };
    }),
  );
}

/** `true` si el módulo de `urlModulo` es el punto de entrada del proceso (no importado). */
export function esPuntoDeEntrada(urlModulo: string): boolean {
  const script = process.argv[1];
  if (script === undefined) return false;
  const normalizar = (ruta: string): string => {
    const resuelta = resolve(ruta);
    return process.platform === 'win32' ? resuelta.toLowerCase() : resuelta;
  };
  return normalizar(fileURLToPath(pathToFileURL(script))) === normalizar(fileURLToPath(urlModulo));
}

/** Mensaje legible de un error de `pg` (incluye SQLSTATE, restricción y posición si existen). */
export function describirErrorPg(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  const extra = error as Error & { code?: string; constraint?: string; position?: string; detail?: string };
  const partes = [error.message];
  if (extra.code) partes.push(`SQLSTATE ${extra.code}`);
  if (extra.constraint) partes.push(`restricción ${extra.constraint}`);
  if (extra.position) partes.push(`posición ${extra.position}`);
  if (extra.detail) partes.push(extra.detail);
  return partes.join(' · ');
}
