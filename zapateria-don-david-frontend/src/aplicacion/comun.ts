import {
  ErrorRecursoNoEncontrado,
  ErrorSinConexion,
  ErrorValidacion,
  validarFormulario,
  type EsquemaFormulario,
  type Id,
  type OperacionOffline,
  type RepositorioSincronizacion,
  type ResultadoOperacion,
  type Valores,
} from '@/dominio';

/**
 * Valida con el esquema del dominio y lanza `ErrorValidacion` con todos los errores por campo.
 * `extra` agrega errores que requieren consultar datos (unicidad, etc.) sin pisar los de campo.
 */
export function exigirValido<V extends Valores, C>(
  esquema: EsquemaFormulario<V, C>,
  valores: V,
  contexto: C,
  extra: Record<string, string> = {},
): void {
  const { errores } = validarFormulario(esquema, valores, contexto);
  lanzarSiHayErrores({ ...extra, ...errores });
}

export function lanzarSiHayErrores(errores: Record<string, string>, mensaje?: string): void {
  if (Object.keys(errores).length > 0) throw new ErrorValidacion(mensaje, errores);
}

/** Lanza un error de validación sobre un solo campo. */
export function errorEnCampo(campo: string, mensaje: string): never {
  throw new ErrorValidacion(mensaje, { [campo]: mensaje });
}

export async function obtenerOFallar<T>(promesa: Promise<T | null>, recurso: string): Promise<T> {
  const valor = await promesa;
  if (valor === null || valor === undefined) throw new ErrorRecursoNoEncontrado(recurso);
  return valor;
}

/** Prefija las claves de errores (ej. renglones del carrito: `renglones.0.cantidad`). */
export function prefijarErrores(prefijo: string, errores: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(errores).map(([k, v]) => [`${prefijo}.${k}`, v]));
}

/**
 * Ejecuta una operación elegible para modo offline: si el servidor no responde
 * (`ErrorSinConexion`) la encola en el repositorio de sincronización y devuelve
 * el resultado provisional construido localmente.
 */
export async function ejecutarConRespaldoOffline<T>(
  sincronizacion: RepositorioSincronizacion,
  operacion: OperacionOffline,
  sucursalId: Id,
  enLinea: () => Promise<T>,
  provisional: () => T,
): Promise<ResultadoOperacion<T>> {
  try {
    return { dato: await enLinea(), en_cola: false };
  } catch (error) {
    if (!(error instanceof ErrorSinConexion)) throw error;
    await sincronizacion.encolar(operacion, sucursalId);
    return { dato: provisional(), en_cola: true };
  }
}

/** Texto vacío → null. */
export function textoOpcional(valor: string | null | undefined): string | null {
  const t = (valor ?? '').trim();
  return t === '' ? null : t;
}
