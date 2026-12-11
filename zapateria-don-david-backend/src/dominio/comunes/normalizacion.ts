/**
 * Lectores tolerantes que usan los normalizadores de entidades.
 *
 * Aceptan tanto filas de PostgreSQL (`NUMERIC` y `BIGINT` como `string`, `TIMESTAMPTZ`
 * como `Date`, booleanos como `boolean`) como objetos JSON (montos en pesos decimales,
 * fechas ISO). Si un dato no se puede interpretar lanzan `TypeError`: es un fallo interno
 * (dato corrupto o consulta mal escrita) que el manejador global traduce a `500`, nunca
 * un error de negocio. La validación de lo que captura el usuario la hacen las reglas
 * de campos (`dominio/reglas`), no los normalizadores.
 */
import { type Centavos, pesosACentavos, textoACentavos } from './dinero.js';

export type Registro = Readonly<Record<string, unknown>>;

function fallo(entidad: string, campo: string, esperado: string, valor: unknown): never {
  throw new TypeError(
    `No se pudo normalizar ${entidad}.${campo}: se esperaba ${esperado} y se recibió ${typeof valor}.`,
  );
}

function esVacio(valor: unknown): boolean {
  return valor === undefined || valor === null || (typeof valor === 'string' && valor.trim() === '');
}

export function comoRegistro(valor: unknown, entidad: string): Registro {
  if (typeof valor !== 'object' || valor === null || Array.isArray(valor)) {
    throw new TypeError(`No se pudo normalizar ${entidad}: se esperaba un objeto.`);
  }
  return valor as Registro;
}

export function leerTexto(registro: Registro, campo: string, entidad: string): string {
  const valor = registro[campo];
  if (typeof valor === 'string') return valor.trim();
  if (typeof valor === 'number' || typeof valor === 'bigint') return String(valor);
  return fallo(entidad, campo, 'texto', valor);
}

export function leerTextoOpcional(registro: Registro, campo: string, entidad: string): string | null {
  return esVacio(registro[campo]) ? null : leerTexto(registro, campo, entidad);
}

export function leerNumero(registro: Registro, campo: string, entidad: string): number {
  const valor = registro[campo];
  const numero = typeof valor === 'string' && valor.trim() !== '' ? Number(valor) : valor;
  if (typeof numero === 'number' && Number.isFinite(numero)) return numero;
  if (typeof numero === 'bigint') return Number(numero);
  return fallo(entidad, campo, 'número', valor);
}

export function leerEntero(registro: Registro, campo: string, entidad: string): number {
  const numero = leerNumero(registro, campo, entidad);
  if (!Number.isInteger(numero)) return fallo(entidad, campo, 'número entero', registro[campo]);
  return numero;
}

export function leerEnteroOpcional(registro: Registro, campo: string, entidad: string): number | null {
  return esVacio(registro[campo]) ? null : leerEntero(registro, campo, entidad);
}

/**
 * Lee un monto y lo devuelve en centavos.
 * - `string` (NUMERIC de pg o JSON como texto): "1299.50" → 129950.
 * - `number` (JSON): se interpreta en pesos, 1299.5 → 129950.
 */
export function leerDinero(registro: Registro, campo: string, entidad: string): Centavos {
  const valor = registro[campo];
  if (typeof valor === 'string') {
    const centavos = textoACentavos(valor);
    if (centavos !== null) return centavos;
  }
  if (typeof valor === 'number' && Number.isFinite(valor)) return pesosACentavos(valor);
  return fallo(entidad, campo, 'monto decimal', valor);
}

export function leerDineroOpcional(registro: Registro, campo: string, entidad: string): Centavos | null {
  return esVacio(registro[campo]) ? null : leerDinero(registro, campo, entidad);
}

export function leerBooleano(registro: Registro, campo: string, entidad: string): boolean {
  const valor = registro[campo];
  if (typeof valor === 'boolean') return valor;
  if (valor === 't' || valor === 'true' || valor === 1) return true;
  if (valor === 'f' || valor === 'false' || valor === 0) return false;
  return fallo(entidad, campo, 'booleano', valor);
}

export function leerBooleanoConDefecto(
  registro: Registro,
  campo: string,
  entidad: string,
  porDefecto: boolean,
): boolean {
  return esVacio(registro[campo]) ? porDefecto : leerBooleano(registro, campo, entidad);
}

export function leerFecha(registro: Registro, campo: string, entidad: string): Date {
  const valor = registro[campo];
  const fecha = valor instanceof Date ? valor : typeof valor === 'string' ? new Date(valor) : null;
  if (fecha && !Number.isNaN(fecha.getTime())) return fecha;
  return fallo(entidad, campo, 'fecha ISO 8601', valor);
}

export function leerFechaOpcional(registro: Registro, campo: string, entidad: string): Date | null {
  return esVacio(registro[campo]) ? null : leerFecha(registro, campo, entidad);
}

/** Lee un `DATE` de PostgreSQL o un texto "AAAA-MM-DD" y lo devuelve como texto de calendario. */
export function leerFechaCalendario(registro: Registro, campo: string, entidad: string): string {
  const valor = registro[campo];
  if (valor instanceof Date && !Number.isNaN(valor.getTime())) return valor.toISOString().slice(0, 10);
  if (typeof valor === 'string' && /^\d{4}-\d{2}-\d{2}/.test(valor)) return valor.slice(0, 10);
  return fallo(entidad, campo, 'fecha AAAA-MM-DD', valor);
}

export function leerEnum<T extends string>(
  registro: Registro,
  campo: string,
  valores: readonly T[],
  entidad: string,
): T {
  const valor = registro[campo];
  if (typeof valor === 'string') {
    const normalizado = valor.trim().toUpperCase();
    const encontrado = valores.find((permitido) => permitido === normalizado);
    if (encontrado) return encontrado;
  }
  return fallo(entidad, campo, `uno de ${valores.join(', ')}`, valor);
}

/** Lee un arreglo y normaliza cada elemento; si el campo no viene devuelve `[]`. */
export function leerArreglo<T>(
  registro: Registro,
  campo: string,
  entidad: string,
  normalizarElemento: (valor: unknown) => T,
): T[] {
  const valor = registro[campo];
  if (valor === undefined || valor === null) return [];
  if (!Array.isArray(valor)) return fallo(entidad, campo, 'arreglo', valor);
  return valor.map((elemento) => normalizarElemento(elemento));
}
