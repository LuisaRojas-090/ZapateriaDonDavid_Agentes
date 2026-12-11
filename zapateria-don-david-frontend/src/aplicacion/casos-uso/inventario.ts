import {
  ESQUEMA_CALZADO,
  ESQUEMA_MODIFICACION_PRECIO,
  ESQUEMA_MOVIMIENTO,
  ESQUEMA_RESOLUCION_TRASPASO,
  ESQUEMA_SOLICITUD_TRASPASO,
  ErrorPermisos,
  ErrorValidacion,
  claveCalzado,
  entero,
  exigirAccesoSucursal,
  exigirPermiso,
  generarUuid,
  moneda,
  numero,
  puedeOperarSucursal,
  puedeVerCostos,
  sanitizarCalzado,
  sanitizarListaCalzado,
  sucursalDeConsulta,
  unoDeEstricto,
  validarStockDisponible,
  TIPOS_MOVIMIENTO,
  type CambiosCalzado,
  type Calzado,
  type DatosCalzado,
  type Empleado,
  type ExistenciaSucursal,
  type FiltroCalzado,
  type FiltroMovimientos,
  type FiltroTraspasos,
  type HistorialPrecio,
  type Id,
  type MovimientoAlmacen,
  type NuevoMovimiento,
  type Repositorios,
  type ResultadoOperacion,
  type Traspaso,
  type ValoresCalzado,
  type ValoresModificacionPrecio,
  type ValoresMovimiento,
  type ValoresResolucionTraspaso,
  type ValoresSolicitudTraspaso,
} from '@/dominio';
import { ejecutarConRespaldoOffline, errorEnCampo, exigirValido, obtenerOFallar, textoOpcional } from '../comun';

// ===========================================================================
// Inventario (módulo 5 · F06)
// ===========================================================================

type DepsInventario = Pick<Repositorios, 'calzado' | 'sucursales'>;

export interface ArticuloInventario {
  calzado: Calzado;
  existencias: ExistenciaSucursal[];
  total_disponible: number;
  total_apartado: number;
}

function armarArticulo(calzado: Calzado, existencias: ExistenciaSucursal[]): ArticuloInventario {
  const propias = existencias.filter((e) => e.calzado_id === calzado.id);
  return {
    calzado,
    existencias: propias,
    total_disponible: propias.reduce((s, e) => s + e.cantidad, 0),
    total_apartado: propias.reduce((s, e) => s + e.cantidad_apartada, 0),
  };
}

async function errorClaveDuplicada(
  repos: DepsInventario,
  clave: Pick<Calzado, 'marca' | 'modelo' | 'color' | 'talla'>,
  excluirId?: Id,
): Promise<Record<string, string>> {
  const existente = await repos.calzado.buscarPorClave(clave);
  return existente && existente.id !== excluirId
    ? { modelo: 'Ya existe un calzado con la misma marca, modelo, color y talla.' }
    : {};
}

/** Consulta instantánea multisucursal. El costo se omite para Vendedor y Almacenista. */
export class ListarInventario {
  constructor(private readonly repos: DepsInventario) {}

  async ejecutar(actor: Empleado, filtro?: FiltroCalzado): Promise<ArticuloInventario[]> {
    exigirPermiso(actor, 'inventario.ver');
    const [calzados, existencias] = await Promise.all([this.repos.calzado.listar(filtro), this.repos.calzado.listarExistencias()]);
    return sanitizarListaCalzado(calzados, actor.rol).map((c) => armarArticulo(c, existencias));
  }
}

export class ObtenerArticuloInventario {
  constructor(private readonly repos: DepsInventario) {}

  async ejecutar(actor: Empleado, id: Id): Promise<ArticuloInventario> {
    exigirPermiso(actor, 'inventario.ver');
    const calzado = await obtenerOFallar(this.repos.calzado.obtenerPorId(id), 'el calzado');
    const existencias = await this.repos.calzado.listarExistencias({ calzado_id: id });
    return armarArticulo(sanitizarCalzado(calzado, actor.rol), existencias);
  }
}

/** Existencias de una sucursal (para punto de venta, apartados y traspasos). */
export class ListarExistenciasSucursal {
  constructor(private readonly repos: DepsInventario) {}

  ejecutar(actor: Empleado, sucursalId: Id): Promise<ExistenciaSucursal[]> {
    exigirPermiso(actor, 'inventario.ver');
    return this.repos.calzado.listarExistencias({ sucursal_id: sucursalId });
  }
}

/** Alta de calzado (Dueño y Gerente, porque requiere costo de adquisición). Crea existencias en 0. */
export class CrearCalzado {
  constructor(private readonly repos: DepsInventario) {}

  async ejecutar(actor: Empleado, valores: ValoresCalzado): Promise<Calzado> {
    exigirPermiso(actor, 'inventario.alta');
    const clave = { marca: valores.marca ?? '', modelo: valores.modelo ?? '', color: valores.color ?? '', talla: numero(valores.talla) };
    exigirValido(ESQUEMA_CALZADO, valores, { modo: 'crear', incluir_costo: true }, await errorClaveDuplicada(this.repos, clave));
    const datos: DatosCalzado = {
      marca: valores.marca.trim(),
      modelo: valores.modelo.trim(),
      color: valores.color.trim(),
      talla: numero(valores.talla),
      costo_adquisicion: moneda(valores.costo_adquisicion),
      precio_publico: moneda(valores.precio_publico),
      precio_minimo: moneda(valores.precio_minimo),
      precio_fijo: valores.precio_fijo ?? false,
      en_oferta: valores.en_oferta,
      visible_catalogo: valores.visible_catalogo,
      imagen_url: textoOpcional(valores.imagen_url),
      descripcion: textoOpcional(valores.descripcion),
    };
    return sanitizarCalzado(await this.repos.calzado.crear(datos), actor.rol);
  }
}

/**
 * Edición de datos descriptivos, oferta y visibilidad en catálogo.
 * Los precios no se editan aquí (ver ModificarPrecio). El Almacenista no puede tocar el costo.
 */
export class ActualizarCalzado {
  constructor(private readonly repos: DepsInventario) {}

  async ejecutar(actor: Empleado, id: Id, valores: ValoresCalzado): Promise<Calzado> {
    exigirPermiso(actor, 'inventario.editar');
    const actual = await obtenerOFallar(this.repos.calzado.obtenerPorId(id), 'el calzado');
    const incluirCosto = puedeVerCostos(actor.rol);
    const clave = { marca: valores.marca ?? '', modelo: valores.modelo ?? '', color: valores.color ?? '', talla: numero(valores.talla) };
    const cambiaClave = claveCalzado(clave) !== claveCalzado(actual);
    exigirValido(
      ESQUEMA_CALZADO,
      { ...valores, precio_publico: undefined, precio_minimo: undefined, precio_fijo: undefined },
      { modo: 'editar', incluir_costo: incluirCosto },
      cambiaClave ? await errorClaveDuplicada(this.repos, clave, id) : {},
    );
    const cambios: CambiosCalzado = {
      marca: valores.marca.trim(),
      modelo: valores.modelo.trim(),
      color: valores.color.trim(),
      talla: numero(valores.talla),
      en_oferta: valores.en_oferta,
      visible_catalogo: valores.visible_catalogo,
      imagen_url: textoOpcional(valores.imagen_url),
      descripcion: textoOpcional(valores.descripcion),
    };
    if (incluirCosto && valores.costo_adquisicion !== undefined && valores.costo_adquisicion !== null && valores.costo_adquisicion !== '') {
      cambios.costo_adquisicion = moneda(valores.costo_adquisicion);
    }
    return sanitizarCalzado(await this.repos.calzado.actualizar(id, cambios), actor.rol);
  }
}

/** Baja lógica: conserva historial de ventas y movimientos. */
export class CambiarEstadoCalzado {
  constructor(private readonly repos: DepsInventario) {}

  async ejecutar(actor: Empleado, id: Id, activo: boolean): Promise<Calzado> {
    exigirPermiso(actor, 'inventario.alta');
    await obtenerOFallar(this.repos.calzado.obtenerPorId(id), 'el calzado');
    return sanitizarCalzado(await this.repos.calzado.actualizar(id, { activo }), actor.rol);
  }
}

// ===========================================================================
// Precios (módulo 9 · F07)
// ===========================================================================

type DepsPrecios = Pick<Repositorios, 'precios' | 'calzado'>;

/** Cada guardado crea un registro inmutable en la bitácora de precios. */
export class ModificarPrecio {
  constructor(private readonly repos: DepsPrecios) {}

  async ejecutar(actor: Empleado, calzadoId: Id, valores: ValoresModificacionPrecio): Promise<{ calzado: Calzado; historial: HistorialPrecio }> {
    exigirPermiso(actor, 'precios.modificar');
    await obtenerOFallar(this.repos.calzado.obtenerPorId(calzadoId), 'el calzado');
    exigirValido(ESQUEMA_MODIFICACION_PRECIO, valores, undefined);
    const resultado = await this.repos.precios.registrarCambio({
      calzado_id: calzadoId,
      usuario_id: actor.id,
      precio_publico: moneda(valores.precio_publico),
      precio_minimo: moneda(valores.precio_minimo),
      precio_fijo: valores.precio_fijo,
      motivo: valores.motivo.trim(),
    });
    return { ...resultado, calzado: sanitizarCalzado(resultado.calzado, actor.rol) };
  }
}

export class ListarHistorialPrecios {
  constructor(private readonly repos: DepsPrecios) {}

  ejecutar(actor: Empleado, calzadoId?: Id): Promise<HistorialPrecio[]> {
    exigirPermiso(actor, 'precios.ver_historial');
    return this.repos.precios.listarHistorial({ calzado_id: calzadoId });
  }
}

// ===========================================================================
// Movimientos de almacén (módulo 6 · F08)
// ===========================================================================

type DepsMovimientos = Pick<Repositorios, 'movimientos' | 'calzado' | 'sucursales' | 'sincronizacion'>;

/** Entrada, merma, dañado o cambio de talla. Elegible para modo offline. */
export class RegistrarMovimientoAlmacen {
  constructor(private readonly repos: DepsMovimientos) {}

  async ejecutar(actor: Empleado, valores: ValoresMovimiento): Promise<ResultadoOperacion<MovimientoAlmacen>> {
    exigirPermiso(actor, 'movimientos.registrar');
    if (valores.sucursal_id) exigirAccesoSucursal(actor, valores.sucursal_id);

    const sucursal = valores.sucursal_id ? await this.repos.sucursales.obtenerPorId(valores.sucursal_id) : null;
    if (valores.sucursal_id && (!sucursal || !sucursal.activa)) errorEnCampo('sucursal_id', 'Selecciona una sucursal activa.');
    const calzado = valores.calzado_id ? await this.repos.calzado.obtenerPorId(valores.calzado_id) : null;
    if (valores.calzado_id && (!calzado || !calzado.activo)) errorEnCampo('calzado_id', 'Selecciona un calzado activo.');

    const existencia =
      calzado && sucursal ? ((await this.repos.calzado.obtenerExistencia(sucursal.id, calzado.id))?.cantidad ?? 0) : null;
    let destino: Calzado | null = null;
    if (valores.tipo === 'CAMBIO_TALLA' && calzado && valores.talla_destino !== undefined && valores.talla_destino !== null && valores.talla_destino !== '') {
      destino = await this.repos.calzado.buscarPorClave({ ...calzado, talla: numero(valores.talla_destino) });
    }
    exigirValido(ESQUEMA_MOVIMIENTO, valores, {
      existencia,
      talla_origen: calzado?.talla ?? null,
      existe_talla_destino: valores.tipo === 'CAMBIO_TALLA' && calzado ? destino !== null && destino.activo : null,
    });

    const nuevo: NuevoMovimiento = {
      operacion_offline_uuid: generarUuid(),
      tipo: unoDeEstricto(valores.tipo, TIPOS_MOVIMIENTO, 'tipo'),
      sucursal_id: valores.sucursal_id,
      calzado_id: valores.calzado_id,
      calzado_destino_id: destino?.id ?? null,
      cantidad: entero(valores.cantidad),
      motivo: valores.motivo.trim(),
      usuario_id: actor.id,
      fecha: new Date().toISOString(),
    };
    return ejecutarConRespaldoOffline(
      this.repos.sincronizacion,
      { tipo: 'MOVIMIENTO', carga: nuevo },
      nuevo.sucursal_id,
      () => this.repos.movimientos.registrar(nuevo),
      () => ({ ...nuevo, id: nuevo.operacion_offline_uuid, pendiente_sincronizacion: true }),
    );
  }
}

export class ListarMovimientosAlmacen {
  constructor(private readonly repos: DepsMovimientos) {}

  ejecutar(actor: Empleado, filtro: FiltroMovimientos = {}): Promise<MovimientoAlmacen[]> {
    exigirPermiso(actor, 'movimientos.ver');
    return this.repos.movimientos.listar({ ...filtro, sucursal_id: sucursalDeConsulta(actor, filtro.sucursal_id) });
  }
}

// ===========================================================================
// Traspasos (módulo 7 · F09 y F10)
// ===========================================================================

type DepsTraspasos = Pick<Repositorios, 'traspasos' | 'calzado' | 'sucursales'>;

const participa = (actor: Empleado, t: Pick<Traspaso, 'sucursal_origen_id' | 'sucursal_destino_id'>) =>
  puedeOperarSucursal(actor, t.sucursal_origen_id) || puedeOperarSucursal(actor, t.sucursal_destino_id);

/** Crea la solicitud en PENDIENTE; no modifica inventario. Gerente y Almacenista solo si participa su sucursal. */
export class SolicitarTraspaso {
  constructor(private readonly repos: DepsTraspasos) {}

  async ejecutar(actor: Empleado, valores: ValoresSolicitudTraspaso): Promise<Traspaso> {
    exigirPermiso(actor, 'traspasos.solicitar');
    if (valores.sucursal_origen_id && valores.sucursal_destino_id && !participa(actor, valores)) {
      throw new ErrorPermisos('Solo puedes solicitar traspasos en los que participe tu sucursal.');
    }
    const extra: Record<string, string> = {};
    const activas = new Set((await this.repos.sucursales.listar({ solo_activas: true })).map((s) => s.id));
    if (valores.sucursal_origen_id && !activas.has(valores.sucursal_origen_id)) extra.sucursal_origen_id = 'Selecciona una sucursal activa.';
    if (valores.sucursal_destino_id && !activas.has(valores.sucursal_destino_id)) extra.sucursal_destino_id = 'Selecciona una sucursal activa.';

    const existencia =
      valores.sucursal_origen_id && valores.calzado_id
        ? ((await this.repos.calzado.obtenerExistencia(valores.sucursal_origen_id, valores.calzado_id))?.cantidad ?? 0)
        : null;
    exigirValido(ESQUEMA_SOLICITUD_TRASPASO, valores, { existencia_origen: existencia }, extra);

    return this.repos.traspasos.solicitar({
      sucursal_origen_id: valores.sucursal_origen_id,
      sucursal_destino_id: valores.sucursal_destino_id,
      calzado_id: valores.calzado_id,
      cantidad: entero(valores.cantidad),
      observaciones: textoOpcional(valores.observaciones),
      solicitante_id: actor.id,
    });
  }
}

/** Autoriza (mueve stock de forma atómica) o rechaza. El Gerente solo si participa su sucursal. */
export class ResolverTraspaso {
  constructor(private readonly repos: DepsTraspasos) {}

  async ejecutar(actor: Empleado, traspasoId: Id, valores: ValoresResolucionTraspaso): Promise<Traspaso> {
    exigirPermiso(actor, 'traspasos.resolver');
    const traspaso = await obtenerOFallar(this.repos.traspasos.obtenerPorId(traspasoId), 'el traspaso');
    if (!participa(actor, traspaso)) throw new ErrorPermisos('Solo puedes resolver traspasos en los que participe tu sucursal.');
    exigirValido(ESQUEMA_RESOLUCION_TRASPASO, valores, { estado: traspaso.estado });

    if (valores.decision === 'AUTORIZADO') {
      const existencia = (await this.repos.calzado.obtenerExistencia(traspaso.sucursal_origen_id, traspaso.calzado_id))?.cantidad ?? 0;
      const error = validarStockDisponible(existencia, traspaso.cantidad);
      if (error) throw new ErrorValidacion(`No se puede autorizar. ${error}`, { decision: error });
    }
    return this.repos.traspasos.resolver({
      traspaso_id: traspasoId,
      decision: valores.decision === 'AUTORIZADO' ? 'AUTORIZADO' : 'RECHAZADO',
      autorizador_id: actor.id,
      motivo_rechazo: valores.decision === 'RECHAZADO' ? textoOpcional(valores.motivo_rechazo) : null,
    });
  }
}

export class ListarTraspasos {
  constructor(private readonly repos: DepsTraspasos) {}

  ejecutar(actor: Empleado, filtro: FiltroTraspasos = {}): Promise<Traspaso[]> {
    exigirPermiso(actor, 'traspasos.ver');
    return this.repos.traspasos.listar({ ...filtro, sucursal_id: sucursalDeConsulta(actor, filtro.sucursal_id) });
  }
}
