import type {
  EntradaCache,
  FechaISO,
  Id,
  OperacionOffline,
  OperacionPendiente,
  RepositorioSincronizacion,
} from '@/dominio';

const PREFIJO = 'zdd:';
const CLAVE_COLA = `${PREFIJO}sync:cola`;
const CLAVE_ULTIMA = `${PREFIJO}sync:ultima`;
const PREFIJO_CACHE = `${PREFIJO}cache:`;

/** Almacén clave-valor: localStorage si existe, memoria si no (pruebas, modo privado). */
interface Almacen {
  getItem(clave: string): string | null;
  setItem(clave: string, valor: string): void;
  removeItem(clave: string): void;
  claves(): string[];
}

function crearAlmacen(): Almacen {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(`${PREFIJO}prueba`, '1');
      localStorage.removeItem(`${PREFIJO}prueba`);
      return {
        getItem: (k) => localStorage.getItem(k),
        setItem: (k, v) => localStorage.setItem(k, v),
        removeItem: (k) => localStorage.removeItem(k),
        claves: () => Object.keys(localStorage),
      };
    }
  } catch {
    // sin acceso a localStorage
  }
  const memoria = new Map<string, string>();
  return {
    getItem: (k) => memoria.get(k) ?? null,
    setItem: (k, v) => void memoria.set(k, v),
    removeItem: (k) => void memoria.delete(k),
    claves: () => [...memoria.keys()],
  };
}

/**
 * Cola de operaciones offline y caché de lectura en almacenamiento local.
 * Nunca guarda contraseñas ni tokens: solo cargas de operaciones y datos de catálogo.
 * El agente 12-integrador_api puede sustituirlo por una versión con IndexedDB sin cambiar el contrato.
 */
export class RepositorioSincronizacionLocal implements RepositorioSincronizacion {
  private readonly almacen = crearAlmacen();
  private readonly hayConexion: () => boolean;

  /** `hayConexion` permite que los mocks simulen la caída de red. */
  constructor(hayConexion?: () => boolean) {
    this.hayConexion = hayConexion ?? (() => typeof navigator === 'undefined' || navigator.onLine !== false);
  }

  private leerCola(): OperacionPendiente[] {
    try {
      const crudo = this.almacen.getItem(CLAVE_COLA);
      return crudo ? (JSON.parse(crudo) as OperacionPendiente[]) : [];
    } catch {
      return [];
    }
  }

  private guardarCola(cola: OperacionPendiente[]): void {
    this.almacen.setItem(CLAVE_COLA, JSON.stringify(cola));
  }

  estaEnLinea(): boolean {
    return this.hayConexion();
  }

  alCambiarConexion(callback: (enLinea: boolean) => void): () => void {
    if (typeof window === 'undefined') return () => undefined;
    const enLinea = () => callback(true);
    const sinLinea = () => callback(false);
    window.addEventListener('online', enLinea);
    window.addEventListener('offline', sinLinea);
    return () => {
      window.removeEventListener('online', enLinea);
      window.removeEventListener('offline', sinLinea);
    };
  }

  async encolar(operacion: OperacionOffline, sucursalId: Id): Promise<OperacionPendiente> {
    const cola = this.leerCola();
    const id = operacion.carga.operacion_offline_uuid;
    const existente = cola.find((o) => o.id === id);
    if (existente) return existente;
    const pendiente: OperacionPendiente = {
      ...operacion,
      id,
      sucursal_id: sucursalId,
      creada_en: new Date().toISOString(),
      intentos: 0,
      estado: 'PENDIENTE',
      ultimo_error: null,
    };
    this.guardarCola([...cola, pendiente]);
    return pendiente;
  }

  async listarPendientes(): Promise<OperacionPendiente[]> {
    return this.leerCola().sort((a, b) => a.creada_en.localeCompare(b.creada_en));
  }

  async marcarSincronizada(id: string): Promise<void> {
    this.guardarCola(this.leerCola().filter((o) => o.id !== id));
  }

  async marcarError(id: string, mensaje: string, conflicto: boolean): Promise<void> {
    this.guardarCola(
      this.leerCola().map((o) =>
        o.id === id ? { ...o, intentos: o.intentos + 1, ultimo_error: mensaje, estado: conflicto ? 'CONFLICTO' : 'ERROR' } : o,
      ),
    );
  }

  async descartar(id: string): Promise<void> {
    await this.marcarSincronizada(id);
  }

  async registrarSincronizacion(fecha: FechaISO): Promise<void> {
    this.almacen.setItem(CLAVE_ULTIMA, fecha);
  }

  async obtenerUltimaSincronizacion(): Promise<FechaISO | null> {
    return this.almacen.getItem(CLAVE_ULTIMA);
  }

  async guardarCache<T>(clave: string, datos: T): Promise<void> {
    const entrada: EntradaCache<T> = { datos, guardado_en: new Date().toISOString() };
    this.almacen.setItem(`${PREFIJO_CACHE}${clave}`, JSON.stringify(entrada));
  }

  async leerCache<T>(clave: string): Promise<EntradaCache<T> | null> {
    try {
      const crudo = this.almacen.getItem(`${PREFIJO_CACHE}${clave}`);
      return crudo ? (JSON.parse(crudo) as EntradaCache<T>) : null;
    } catch {
      return null;
    }
  }

  async limpiarCache(): Promise<void> {
    for (const clave of this.almacen.claves()) if (clave.startsWith(PREFIJO_CACHE)) this.almacen.removeItem(clave);
  }
}
