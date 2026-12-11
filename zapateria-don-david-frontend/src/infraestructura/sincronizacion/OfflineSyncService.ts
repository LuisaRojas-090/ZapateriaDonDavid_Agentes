/**
 * Servicio de sincronización offline (sección 2.3 del PDF · agente 12-integrador_api).
 *
 * - Observa la conectividad (`online`/`offline`, regreso a la pestaña) y revisa la cola
 *   cada `VITE_SYNC_INTERVAL_MS`.
 * - Cuando hay red y operaciones pendientes, las envía en orden cronológico con
 *   `casosUso.sincronizacion.sincronizar` (idempotente por `operacion_offline_uuid`).
 * - Publica su estado para el `IndicadorConexion` de la barra superior y avisa cada resultado
 *   (incluidos los conflictos de inventario) para que la interfaz lo notifique.
 *
 * Funciona igual con mocks y con la API real: solo depende de los casos de uso y del puerto
 * `RepositorioSincronizacion`.
 */
import type { CasosUso } from '@/aplicacion';
import type { FechaISO, RepositorioSincronizacion, ResultadoSincronizacion } from '@/dominio';

export interface EstadoOfflineSync {
  en_linea: boolean;
  pendientes: number;
  con_conflicto: number;
  sincronizando: boolean;
  ultima_sincronizacion: FechaISO | null;
}

export type OrigenSincronizacion = 'automatica' | 'manual';

export interface AvisoSincronizacion {
  origen: OrigenSincronizacion;
  resultado: ResultadoSincronizacion | null;
  error: unknown;
}

const ESTADO_INICIAL: EstadoOfflineSync = {
  en_linea: true,
  pendientes: 0,
  con_conflicto: 0,
  sincronizando: false,
  ultima_sincronizacion: null,
};

export class OfflineSyncService {
  private estado: EstadoOfflineSync = ESTADO_INICIAL;
  private readonly oyentesEstado = new Set<() => void>();
  private readonly oyentesAviso = new Set<(aviso: AvisoSincronizacion) => void>();
  private usuarios = 0;
  private detener: (() => void) | null = null;
  private enCurso: Promise<ResultadoSincronizacion | null> | null = null;

  constructor(
    private readonly casos: Pick<CasosUso, 'sincronizacion'>,
    private readonly repositorio: Pick<RepositorioSincronizacion, 'alCambiarConexion'>,
    private readonly intervaloMs: number,
  ) {}

  // -------------------------------------------------------------------------
  // Ciclo de vida (lo arranca el layout interno mientras hay sesión)
  // -------------------------------------------------------------------------

  /** Inicia la vigilancia; devuelve la función para soltarla. Admite varios usuarios a la vez. */
  iniciar(): () => void {
    this.usuarios += 1;
    if (this.usuarios === 1) this.arrancar();
    let soltado = false;
    return () => {
      if (soltado) return;
      soltado = true;
      this.usuarios -= 1;
      if (this.usuarios === 0) {
        this.detener?.();
        this.detener = null;
      }
    };
  }

  private arrancar(): void {
    const revisar = () => void this.revisar();
    const cancelarConexion = this.repositorio.alCambiarConexion((enLinea) => {
      this.publicar({ en_linea: enLinea });
      if (enLinea) revisar();
    });
    const intervalo = setInterval(revisar, Math.max(5_000, this.intervaloMs));
    const alVolver = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') revisar();
    };
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', alVolver);
    revisar();
    this.detener = () => {
      cancelarConexion();
      clearInterval(intervalo);
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', alVolver);
    };
  }

  // -------------------------------------------------------------------------
  // Estado observable (compatible con `useSyncExternalStore`)
  // -------------------------------------------------------------------------

  obtenerEstado = (): EstadoOfflineSync => this.estado;

  suscribir = (oyente: () => void): (() => void) => {
    this.oyentesEstado.add(oyente);
    return () => this.oyentesEstado.delete(oyente);
  };

  alSincronizar(oyente: (aviso: AvisoSincronizacion) => void): () => void {
    this.oyentesAviso.add(oyente);
    return () => this.oyentesAviso.delete(oyente);
  }

  private publicar(cambios: Partial<EstadoOfflineSync>): void {
    const siguiente = { ...this.estado, ...cambios };
    const igual = (Object.keys(siguiente) as (keyof EstadoOfflineSync)[]).every((k) => siguiente[k] === this.estado[k]);
    if (igual) return;
    this.estado = siguiente;
    for (const oyente of this.oyentesEstado) oyente();
  }

  /** Relee la cola y la conectividad. */
  async actualizar(): Promise<EstadoOfflineSync> {
    try {
      const e = await this.casos.sincronizacion.obtenerEstado.ejecutar();
      this.publicar({
        en_linea: e.en_linea,
        pendientes: e.pendientes,
        con_conflicto: e.con_conflicto,
        ultima_sincronizacion: e.ultima_sincronizacion,
      });
    } catch {
      // El estado local no debería fallar; si lo hace se conserva el último conocido.
    }
    return this.estado;
  }

  /** Revisión periódica: sincroniza sola si hay red y operaciones por enviar. */
  private async revisar(): Promise<void> {
    const e = await this.actualizar();
    if (e.en_linea && e.pendientes - e.con_conflicto > 0 && !this.enCurso) await this.sincronizar('automatica');
  }

  /** Envía la cola (una sola ejecución a la vez). `null` si no había nada que enviar o no hay red. */
  sincronizar(origen: OrigenSincronizacion = 'manual'): Promise<ResultadoSincronizacion | null> {
    if (this.enCurso) return this.enCurso;
    this.enCurso = (async () => {
      const previo = await this.actualizar();
      if (!previo.en_linea || previo.pendientes - previo.con_conflicto <= 0) return null;
      this.publicar({ sincronizando: true });
      try {
        const resultado = await this.casos.sincronizacion.sincronizar.ejecutar();
        this.avisar({ origen, resultado, error: null });
        return resultado;
      } catch (error) {
        this.avisar({ origen, resultado: null, error });
        throw error;
      } finally {
        this.publicar({ sincronizando: false });
        await this.actualizar();
      }
    })().finally(() => {
      this.enCurso = null;
    });
    return this.enCurso;
  }

  private avisar(aviso: AvisoSincronizacion): void {
    for (const oyente of this.oyentesAviso) oyente(aviso);
  }
}
