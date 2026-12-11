/**
 * Persistencia local para operar con internet intermitente (sección 2.3 del PDF).
 *
 * - `CacheLectura`: guarda con `guardarCache` cada lectura exitosa (catálogo de calzado y precios,
 *   existencias, clientes, sucursales, apartados y catálogo público) y, si el servidor no responde,
 *   la devuelve con `leerCache`.
 * - `SincronizacionConAjustes`: decora el repositorio de sincronización para que cada operación
 *   encolada (venta, apartado o movimiento) descuente de forma provisional el stock local hasta que
 *   se sincronice o se descarte. Así el mostrador no vende dos veces el mismo par sin conexión.
 */
import {
  ErrorSinConexion,
  efectoMovimiento,
  type EntradaCache,
  type ExistenciaSucursal,
  type FechaISO,
  type Id,
  type OperacionOffline,
  type OperacionPendiente,
  type RepositorioSincronizacion,
} from '@/dominio';

export class CacheLectura {
  constructor(private readonly almacen: Pick<RepositorioSincronizacion, 'guardarCache' | 'leerCache'>) {}

  /**
   * Ejecuta la lectura en línea y guarda el resultado; sin conexión devuelve la última copia local.
   * `respaldo` permite reconstruir el dato desde otra entrada de la caché (p. ej. una lista).
   */
  async leer<T>(clave: string, obtener: () => Promise<T>, respaldo?: () => Promise<T | undefined>): Promise<T> {
    try {
      const datos = await obtener();
      await this.almacen.guardarCache(clave, datos).catch(() => undefined);
      return datos;
    } catch (error) {
      if (!(error instanceof ErrorSinConexion)) throw error;
      const copia = await this.almacen.leerCache<T>(clave).catch(() => null);
      if (copia) return copia.datos;
      const alterno = respaldo ? await respaldo().catch(() => undefined) : undefined;
      if (alterno !== undefined) return alterno;
      throw error;
    }
  }

  async copia<T>(clave: string): Promise<T | undefined> {
    const entrada = await this.almacen.leerCache<T>(clave).catch(() => null);
    return entrada?.datos;
  }
}

// ---------------------------------------------------------------------------
// Ajustes provisionales de existencias
// ---------------------------------------------------------------------------

interface AjusteStock {
  sucursal_id: Id;
  calzado_id: Id;
  /** Cambio en la cantidad disponible. */
  disponible: number;
  /** Cambio en la cantidad apartada. */
  apartada: number;
}

const CLAVE_AJUSTES = 'ajustes-stock-provisionales';

function ajustesDe(operacion: OperacionOffline): AjusteStock[] {
  switch (operacion.tipo) {
    case 'VENTA':
      return operacion.carga.renglones.map((r) => ({
        sucursal_id: operacion.carga.sucursal_id,
        calzado_id: r.calzado_id,
        disponible: -r.cantidad,
        apartada: 0,
      }));
    case 'APARTADO':
      return [{ sucursal_id: operacion.carga.sucursal_id, calzado_id: operacion.carga.calzado_id, disponible: -1, apartada: 1 }];
    case 'MOVIMIENTO': {
      const m = operacion.carga;
      const signo = efectoMovimiento(m.tipo) === 'SUMA' ? 1 : -1;
      const ajustes: AjusteStock[] = [{ sucursal_id: m.sucursal_id, calzado_id: m.calzado_id, disponible: signo * m.cantidad, apartada: 0 }];
      if (m.tipo === 'CAMBIO_TALLA' && m.calzado_destino_id) {
        ajustes.push({ sucursal_id: m.sucursal_id, calzado_id: m.calzado_destino_id, disponible: m.cantidad, apartada: 0 });
      }
      return ajustes;
    }
    case 'ABONO':
      // Un abono no cambia la existencia disponible (el par ya estaba reservado).
      return [];
  }
}

export class SincronizacionConAjustes implements RepositorioSincronizacion {
  constructor(private readonly base: RepositorioSincronizacion) {}

  private async leerAjustes(): Promise<Record<string, AjusteStock[]>> {
    return (await this.base.leerCache<Record<string, AjusteStock[]>>(CLAVE_AJUSTES).catch(() => null))?.datos ?? {};
  }

  private async quitarAjuste(id: string): Promise<void> {
    const ajustes = await this.leerAjustes();
    if (!(id in ajustes)) return;
    delete ajustes[id];
    await this.base.guardarCache(CLAVE_AJUSTES, ajustes);
  }

  /** Aplica a una lista de existencias los descuentos de las operaciones que siguen en la cola. */
  async aplicar(existencias: ExistenciaSucursal[]): Promise<ExistenciaSucursal[]> {
    const pendientes = Object.values(await this.leerAjustes()).flat();
    if (pendientes.length === 0) return existencias;
    return existencias.map((e) => {
      const propios = pendientes.filter((a) => a.sucursal_id === e.sucursal_id && a.calzado_id === e.calzado_id);
      if (propios.length === 0) return e;
      const disponible = propios.reduce((s, a) => s + a.disponible, 0);
      const apartada = propios.reduce((s, a) => s + a.apartada, 0);
      return { ...e, cantidad: Math.max(0, e.cantidad + disponible), cantidad_apartada: Math.max(0, e.cantidad_apartada + apartada) };
    });
  }

  // --- Contrato RepositorioSincronizacion (delegado) ---

  estaEnLinea(): boolean {
    return this.base.estaEnLinea();
  }

  alCambiarConexion(callback: (enLinea: boolean) => void): () => void {
    return this.base.alCambiarConexion(callback);
  }

  async encolar(operacion: OperacionOffline, sucursalId: Id): Promise<OperacionPendiente> {
    const pendiente = await this.base.encolar(operacion, sucursalId);
    const ajustes = await this.leerAjustes();
    if (!(pendiente.id in ajustes)) {
      ajustes[pendiente.id] = ajustesDe(operacion);
      await this.base.guardarCache(CLAVE_AJUSTES, ajustes);
    }
    return pendiente;
  }

  listarPendientes(): Promise<OperacionPendiente[]> {
    return this.base.listarPendientes();
  }

  async marcarSincronizada(id: string): Promise<void> {
    await this.base.marcarSincronizada(id);
    await this.quitarAjuste(id);
  }

  marcarError(id: string, mensaje: string, conflicto: boolean): Promise<void> {
    return this.base.marcarError(id, mensaje, conflicto);
  }

  async descartar(id: string): Promise<void> {
    await this.base.descartar(id);
    await this.quitarAjuste(id);
  }

  registrarSincronizacion(fecha: FechaISO): Promise<void> {
    return this.base.registrarSincronizacion(fecha);
  }

  obtenerUltimaSincronizacion(): Promise<FechaISO | null> {
    return this.base.obtenerUltimaSincronizacion();
  }

  guardarCache<T>(clave: string, datos: T): Promise<void> {
    return this.base.guardarCache(clave, datos);
  }

  leerCache<T>(clave: string): Promise<EntradaCache<T> | null> {
    return this.base.leerCache<T>(clave);
  }

  async limpiarCache(): Promise<void> {
    // Conserva los ajustes de operaciones que siguen en la cola.
    const ajustes = await this.leerAjustes();
    await this.base.limpiarCache();
    if (Object.keys(ajustes).length > 0) await this.base.guardarCache(CLAVE_AJUSTES, ajustes);
  }
}
