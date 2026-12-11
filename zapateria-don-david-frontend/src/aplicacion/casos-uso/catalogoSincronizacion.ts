import {
  ESQUEMA_FILTROS_CATALOGO,
  ErrorAutenticacion,
  ErrorSinConexion,
  esErrorNegocio,
  numero,
  soloDigitos,
  type ApartadoPublico,
  type EstadoSincronizacion,
  type FiltrosCatalogo,
  type Id,
  type OpcionesFiltroCatalogo,
  type OperacionPendiente,
  type ProductoCatalogo,
  type Repositorios,
  type ResultadoSincronizacion,
  type SucursalPublica,
  type ValoresFiltrosCatalogo,
} from '@/dominio';
import { exigirValido, obtenerOFallar, textoOpcional } from '../comun';

// ===========================================================================
// Catálogo web público (módulo 12 · F18) — sin sesión
// ===========================================================================

type DepsCatalogo = Pick<Repositorios, 'catalogoPublico'>;

export class ConsultarCatalogoPublico {
  constructor(private readonly repos: DepsCatalogo) {}

  ejecutar(valores: ValoresFiltrosCatalogo = {}): Promise<ProductoCatalogo[]> {
    exigirValido(ESQUEMA_FILTROS_CATALOGO, valores, undefined);
    const filtros: FiltrosCatalogo = {};
    const busqueda = textoOpcional(valores.busqueda);
    if (busqueda) filtros.busqueda = busqueda;
    if (textoOpcional(valores.marca)) filtros.marca = valores.marca!.trim();
    if (textoOpcional(valores.color)) filtros.color = valores.color!.trim();
    if (textoOpcional(valores.sucursal_id)) filtros.sucursal_id = valores.sucursal_id!.trim();
    if (valores.talla !== undefined && valores.talla !== null && valores.talla !== '') filtros.talla = numero(valores.talla);
    if (valores.solo_ofertas) filtros.solo_ofertas = true;
    return this.repos.catalogoPublico.listarProductos(filtros);
  }
}

export class ObtenerProductoCatalogo {
  constructor(private readonly repos: DepsCatalogo) {}

  ejecutar(id: Id): Promise<ProductoCatalogo> {
    return obtenerOFallar(this.repos.catalogoPublico.obtenerProducto(id), 'el producto');
  }
}

export class ObtenerOpcionesCatalogo {
  constructor(private readonly repos: DepsCatalogo) {}

  ejecutar(): Promise<OpcionesFiltroCatalogo> {
    return this.repos.catalogoPublico.obtenerOpcionesFiltro();
  }
}

/** Directorio público de sucursales activas con horarios, ubicación y WhatsApp. */
export class ListarSucursalesPublicas {
  constructor(private readonly repos: DepsCatalogo) {}

  ejecutar(): Promise<SucursalPublica[]> {
    return this.repos.catalogoPublico.listarSucursales();
  }
}

/** Consulta pública de un apartado con folio y teléfono del cliente. */
export class ConsultarApartadoPublico {
  constructor(private readonly repos: DepsCatalogo) {}

  ejecutar(folio: string, telefono: string): Promise<ApartadoPublico> {
    return obtenerOFallar(
      this.repos.catalogoPublico.consultarApartado(folio.trim().toUpperCase(), soloDigitos(telefono)),
      'un apartado con ese folio y teléfono',
    );
  }
}

// ===========================================================================
// Sincronización offline (sección 2.3)
// ===========================================================================

type DepsSincronizacion = Pick<Repositorios, 'sincronizacion' | 'ventas' | 'apartados' | 'movimientos'>;

export class ObtenerEstadoSincronizacion {
  constructor(private readonly repos: DepsSincronizacion) {}

  async ejecutar(): Promise<EstadoSincronizacion> {
    const pendientes = await this.repos.sincronizacion.listarPendientes();
    return {
      en_linea: this.repos.sincronizacion.estaEnLinea(),
      pendientes: pendientes.length,
      con_conflicto: pendientes.filter((p) => p.estado === 'CONFLICTO').length,
      ultima_sincronizacion: await this.repos.sincronizacion.obtenerUltimaSincronizacion(),
    };
  }
}

/**
 * Envía en orden cronológico las operaciones encoladas. Se detiene si vuelve a caer la red;
 * las rechazadas por reglas de negocio (ej. stock insuficiente) quedan en CONFLICTO para revisión.
 * Es idempotente: el servidor reconoce el `operacion_offline_uuid` y no duplica registros.
 */
export class SincronizarOperacionesPendientes {
  constructor(private readonly repos: DepsSincronizacion) {}

  private enviar(op: OperacionPendiente): Promise<unknown> {
    switch (op.tipo) {
      case 'VENTA':
        return this.repos.ventas.registrar(op.carga);
      case 'APARTADO':
        return this.repos.apartados.abrir(op.carga);
      case 'ABONO':
        return this.repos.apartados.registrarAbono(op.carga);
      case 'MOVIMIENTO':
        return this.repos.movimientos.registrar(op.carga);
    }
  }

  async ejecutar(): Promise<ResultadoSincronizacion> {
    const cola = (await this.repos.sincronizacion.listarPendientes()).filter((p) => p.estado !== 'CONFLICTO');
    let sincronizadas = 0;
    let conflictos = 0;
    let interrumpida = false;

    for (const op of cola) {
      try {
        await this.enviar(op);
        await this.repos.sincronizacion.marcarSincronizada(op.id);
        sincronizadas += 1;
      } catch (error) {
        // Sin red o con la sesión caducada no es un conflicto: la operación se reintenta después.
        if (error instanceof ErrorSinConexion || error instanceof ErrorAutenticacion) {
          interrumpida = true;
          break;
        }
        const mensaje = esErrorNegocio(error) ? error.message : 'Error desconocido al sincronizar.';
        await this.repos.sincronizacion.marcarError(op.id, mensaje, esErrorNegocio(error));
        if (esErrorNegocio(error)) conflictos += 1;
      }
    }
    if (sincronizadas > 0) await this.repos.sincronizacion.registrarSincronizacion(new Date().toISOString());
    const restantes = await this.repos.sincronizacion.listarPendientes();
    return { sincronizadas, con_conflicto: conflictos, pendientes: restantes.length, interrumpida };
  }
}

/** Descarta una operación en conflicto después de que el usuario la revisó. */
export class DescartarOperacionPendiente {
  constructor(private readonly repos: DepsSincronizacion) {}

  ejecutar(id: string): Promise<void> {
    return this.repos.sincronizacion.descartar(id);
  }
}

export class ListarOperacionesPendientes {
  constructor(private readonly repos: DepsSincronizacion) {}

  ejecutar(): Promise<OperacionPendiente[]> {
    return this.repos.sincronizacion.listarPendientes();
  }
}
