/**
 * Cliente HTTP centralizado para la API REST (Node.js + Express + PostgreSQL).
 *
 * - Adjunta credenciales: cookie de `express-session` (`credentials: 'include'`) y, si el servidor
 *   entregó un token, `Authorization: Bearer <token>`. Envía la sucursal activa en `X-Sucursal-Activa`.
 * - Aplica un tiempo límite (`VITE_API_TIMEOUT_MS`) para detectar rápido las caídas de red en mostrador.
 * - Acepta el cuerpo directo o el envoltorio `{ exito: true, datos }` del backend.
 * - Traduce los códigos HTTP a los errores del dominio (docs/CONTRATOS.md §5):
 *   400/409/422 → ErrorValidacion · 401 → ErrorAutenticacion (+ aviso de sesión expirada)
 *   403 → ErrorPermisos · 404 → ErrorRecursoNoEncontrado · 5xx, red o tiempo agotado → ErrorSinConexion.
 * La normalización de entidades la hacen los repositorios con los normalizadores del dominio.
 */
import {
  ErrorAutenticacion,
  ErrorNegocio,
  ErrorPermisos,
  ErrorRecursoNoEncontrado,
  ErrorSinConexion,
  ErrorValidacion,
  type Id,
} from '@/dominio';

export type MetodoHttp = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
export type Consulta = Record<string, string | number | boolean | null | undefined>;

export interface OpcionesPeticion {
  consulta?: Consulta;
  cuerpo?: unknown;
  /** Recurso para el mensaje de 404 («No se encontró el apartado.»). */
  recurso?: string;
  /** No disparar el aviso global de sesión expirada (login, verificación de sesión). */
  sinAvisoSesion?: boolean;
}

export interface ConfiguracionHttpClient {
  apiBaseUrl: string;
  timeoutMs: number;
  /** Para pruebas: implementación de `fetch`. */
  fetch?: typeof fetch;
}

const CLAVE_TOKEN = 'zdd:api-token';
export const CABECERA_SUCURSAL_ACTIVA = 'X-Sucursal-Activa';

/** El token vive en `sessionStorage` (se borra al cerrar la pestaña) y nunca en `localStorage`. */
function leerTokenGuardado(): string | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage.getItem(CLAVE_TOKEN);
  } catch {
    return null;
  }
}

function guardarToken(token: string | null): void {
  try {
    if (typeof sessionStorage === 'undefined') return;
    if (token) sessionStorage.setItem(CLAVE_TOKEN, token);
    else sessionStorage.removeItem(CLAVE_TOKEN);
  } catch {
    // almacenamiento no disponible: el token queda solo en memoria
  }
}

interface CuerpoError {
  mensaje?: unknown;
  message?: unknown;
  codigo?: unknown;
  errores?: unknown;
  erroresPorCampo?: unknown;
}

function erroresPorCampo(cuerpo: CuerpoError): Record<string, string> {
  const crudo = cuerpo.errores ?? cuerpo.erroresPorCampo;
  if (!crudo || typeof crudo !== 'object') return {};
  const salida: Record<string, string> = {};
  for (const [campo, valor] of Object.entries(crudo as Record<string, unknown>)) {
    const mensaje = Array.isArray(valor) ? valor[0] : valor;
    if (typeof mensaje === 'string' && mensaje.trim() !== '') salida[campo] = mensaje;
  }
  return salida;
}

function mensajeDe(cuerpo: CuerpoError): string | null {
  const m = cuerpo.mensaje ?? cuerpo.message;
  return typeof m === 'string' && m.trim() !== '' ? m : null;
}

/** Quita el envoltorio `{ exito: true, datos }` si el backend lo usa. */
function desenvolver(cuerpo: unknown): unknown {
  if (cuerpo && typeof cuerpo === 'object' && 'exito' in cuerpo && 'datos' in cuerpo) {
    return (cuerpo as { datos: unknown }).datos;
  }
  return cuerpo;
}

export class HttpClient {
  private token: string | null = leerTokenGuardado();
  private sucursalActiva: Id | null = null;
  private readonly oyentesSesion = new Set<() => void>();
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly config: ConfiguracionHttpClient) {
    this.baseUrl = config.apiBaseUrl.replace(/\/+$/, '');
    this.fetchImpl = config.fetch ?? ((...args) => fetch(...args));
  }

  // -------------------------------------------------------------------------
  // Estado de sesión
  // -------------------------------------------------------------------------

  establecerToken(token: string | null): void {
    this.token = token && token.trim() !== '' ? token : null;
    guardarToken(this.token);
  }

  tieneToken(): boolean {
    return this.token !== null;
  }

  /** `null` = vista consolidada del Dueño (no se envía cabecera). */
  establecerSucursalActiva(sucursalId: Id | null): void {
    this.sucursalActiva = sucursalId;
  }

  /** Se avisa cuando el servidor responde 401 en una petición con sesión (caducada o revocada). */
  alExpirarSesion(oyente: () => void): () => void {
    this.oyentesSesion.add(oyente);
    return () => this.oyentesSesion.delete(oyente);
  }

  // -------------------------------------------------------------------------
  // Peticiones
  // -------------------------------------------------------------------------

  get<T = unknown>(ruta: string, opciones: Omit<OpcionesPeticion, 'cuerpo'> = {}): Promise<T> {
    return this.peticion<T>('GET', ruta, opciones);
  }

  post<T = unknown>(ruta: string, cuerpo?: unknown, opciones: OpcionesPeticion = {}): Promise<T> {
    return this.peticion<T>('POST', ruta, { ...opciones, cuerpo });
  }

  put<T = unknown>(ruta: string, cuerpo?: unknown, opciones: OpcionesPeticion = {}): Promise<T> {
    return this.peticion<T>('PUT', ruta, { ...opciones, cuerpo });
  }

  patch<T = unknown>(ruta: string, cuerpo?: unknown, opciones: OpcionesPeticion = {}): Promise<T> {
    return this.peticion<T>('PATCH', ruta, { ...opciones, cuerpo });
  }

  delete<T = unknown>(ruta: string, opciones: OpcionesPeticion = {}): Promise<T> {
    return this.peticion<T>('DELETE', ruta, opciones);
  }

  /** Igual que `get`, pero un 404 devuelve `null` (contratos `obtenerPorId(): T | null`). */
  async getONulo<T = unknown>(ruta: string, opciones: Omit<OpcionesPeticion, 'cuerpo'> = {}): Promise<T | null> {
    try {
      return await this.get<T>(ruta, opciones);
    } catch (error) {
      if (error instanceof ErrorRecursoNoEncontrado) return null;
      throw error;
    }
  }

  url(ruta: string, consulta?: Consulta): string {
    const parametros = new URLSearchParams();
    for (const [clave, valor] of Object.entries(consulta ?? {})) {
      if (valor === undefined || valor === null || valor === '') continue;
      parametros.append(clave, String(valor));
    }
    const qs = parametros.toString();
    return `${this.baseUrl}${ruta.startsWith('/') ? ruta : `/${ruta}`}${qs ? `?${qs}` : ''}`;
  }

  async peticion<T>(metodo: MetodoHttp, ruta: string, opciones: OpcionesPeticion = {}): Promise<T> {
    const cabeceras: Record<string, string> = { Accept: 'application/json' };
    if (opciones.cuerpo !== undefined) cabeceras['Content-Type'] = 'application/json';
    if (this.token) cabeceras.Authorization = `Bearer ${this.token}`;
    if (this.sucursalActiva) cabeceras[CABECERA_SUCURSAL_ACTIVA] = this.sucursalActiva;

    const controlador = new AbortController();
    const temporizador = setTimeout(() => controlador.abort(), this.config.timeoutMs);
    let respuesta: Response;
    try {
      respuesta = await this.fetchImpl(this.url(ruta, opciones.consulta), {
        method: metodo,
        headers: cabeceras,
        body: opciones.cuerpo === undefined ? undefined : JSON.stringify(opciones.cuerpo),
        credentials: 'include',
        cache: 'no-store',
        signal: controlador.signal,
      });
    } catch {
      // TypeError de red, CORS caído o `AbortError` por tiempo agotado.
      throw new ErrorSinConexion();
    } finally {
      clearTimeout(temporizador);
    }

    const cuerpo = await this.leerCuerpo(respuesta);
    if (respuesta.ok) return desenvolver(cuerpo) as T;
    throw this.traducirError(respuesta.status, (cuerpo ?? {}) as CuerpoError, opciones);
  }

  private async leerCuerpo(respuesta: Response): Promise<unknown> {
    if (respuesta.status === 204) return null;
    const textoCuerpo = await respuesta.text().catch(() => '');
    if (!textoCuerpo) return null;
    try {
      return JSON.parse(textoCuerpo);
    } catch {
      return { mensaje: null };
    }
  }

  private traducirError(estado: number, cuerpo: CuerpoError, opciones: OpcionesPeticion): Error {
    const mensaje = mensajeDe(cuerpo);
    switch (true) {
      case estado === 400 || estado === 409 || estado === 422:
        return new ErrorValidacion(mensaje ?? undefined, erroresPorCampo(cuerpo));
      case estado === 401: {
        if (!opciones.sinAvisoSesion) {
          // Sesión caducada o revocada (token o cookie): se limpia y se avisa a la presentación.
          this.establecerToken(null);
          for (const oyente of this.oyentesSesion) oyente();
        }
        return new ErrorAutenticacion(mensaje ?? 'Tu sesión expiró. Inicia sesión de nuevo.');
      }
      case estado === 403:
        return new ErrorPermisos(mensaje ?? undefined);
      case estado === 404:
        return new ErrorRecursoNoEncontrado(opciones.recurso ?? 'el recurso solicitado', mensaje ?? undefined);
      case estado === 408 || estado === 429 || estado >= 500:
        // El servidor no pudo procesar: las operaciones elegibles se guardan en la cola local.
        return new ErrorSinConexion();
      default:
        return new ErrorNegocio(mensaje ?? `El servidor respondió con el código ${estado}.`, typeof cuerpo.codigo === 'string' ? cuerpo.codigo : 'ERROR_HTTP');
    }
  }
}
