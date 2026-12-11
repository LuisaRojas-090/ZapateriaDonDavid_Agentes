/**
 * Repositorios HTTP reales (docs/CONTRATOS.md §8). Cada respuesta pasa por el normalizador del
 * dominio antes de llegar a los casos de uso; las lecturas que el mostrador necesita sin internet
 * se guardan en la caché local.
 */
import {
  lista,
  normalizarAbonoApartado,
  normalizarApartado,
  normalizarApartadoPublico,
  normalizarCalzado,
  normalizarCliente,
  normalizarCorteCaja,
  normalizarDevolucion,
  normalizarEmpleado,
  normalizarExistenciaSucursal,
  normalizarHistorialPrecio,
  normalizarMovimientoAlmacen,
  normalizarProductoCatalogo,
  normalizarSesion,
  normalizarSucursal,
  normalizarSucursalPublica,
  normalizarTraspaso,
  normalizarVenta,
  numero,
  texto,
  type AbonoApartado,
  type Apartado,
  type ApartadoPublico,
  type Calzado,
  type CambioPrecio,
  type CambiosCalzado,
  type CambiosEmpleado,
  type CancelacionApartado,
  type Cliente,
  type CorteCaja,
  type CredencialesAcceso,
  type DatosCalzado,
  type DatosCliente,
  type DatosSucursal,
  type Devolucion,
  type Empleado,
  type ExistenciaSucursal,
  type FechaCorta,
  type FiltroApartados,
  type FiltroCalzado,
  type FiltroDevoluciones,
  type FiltroEmpleados,
  type FiltroExistencias,
  type FiltroMovimientos,
  type FiltroPeriodo,
  type FiltroTraspasos,
  type FiltroVentas,
  type FiltrosCatalogo,
  type FiltrosInforme,
  type HistorialPrecio,
  type Id,
  type InformeTabular,
  type MovimientoAlmacen,
  type NuevaDevolucion,
  type NuevaVenta,
  type NuevoAbono,
  type NuevoApartado,
  type NuevoCorte,
  type NuevoEmpleado,
  type NuevoMovimiento,
  type NuevoTraspaso,
  type OpcionesFiltroCatalogo,
  type ProductoCatalogo,
  type RepositorioApartados,
  type RepositorioAutenticacion,
  type RepositorioCaja,
  type RepositorioCalzado,
  type RepositorioCatalogoPublico,
  type RepositorioClientes,
  type RepositorioEmpleados,
  type RepositorioInformes,
  type RepositorioMovimientos,
  type RepositorioPrecios,
  type RepositorioSucursales,
  type RepositorioTraspasos,
  type RepositorioVentas,
  type ResolucionDevolucion,
  type ResolucionTraspaso,
  type Sesion,
  type SolicitudRestablecimiento,
  type Sucursal,
  type SucursalPublica,
  type Traspaso,
  type Venta,
} from '@/dominio';
import type { CacheLectura, SincronizacionConAjustes } from './cacheLocal';
import type { Consulta, HttpClient } from './HttpClient';

const id = (valor: Id) => encodeURIComponent(valor);

/** Fechas `AAAA-MM-DD` de un filtro de periodo. */
const periodo = (f: FiltroPeriodo = {}): Consulta => ({ desde: f.desde, hasta: f.hasta });

const comoObjeto = (valor: unknown): Record<string, unknown> => (valor && typeof valor === 'object' ? (valor as Record<string, unknown>) : {});

/** Clave de caché estable a partir de ruta + consulta. */
const claveCache = (ruta: string, consulta: Consulta = {}) =>
  `${ruta}?${Object.entries(consulta)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${String(v)}`)
    .join('&')}`;

interface Dependencias {
  http: HttpClient;
  cache: CacheLectura;
  sincronizacion: SincronizacionConAjustes;
}

// ===========================================================================
// Autenticación
// ===========================================================================

/** Acepta `Sesion` del contrato o el perfil del backend (`{ token, empleado, ... }` sin `iniciada_en`). */
function aSesion(crudo: unknown): Sesion {
  const o = comoObjeto(crudo);
  return normalizarSesion({ ...o, iniciada_en: o.iniciada_en ?? new Date().toISOString() });
}

export class AutenticacionHttp implements RepositorioAutenticacion {
  constructor(private readonly d: Dependencias) {}

  async iniciarSesion(credenciales: CredencialesAcceso): Promise<Sesion> {
    const crudo = await this.d.http.post(
      '/auth/login',
      // `correo` lo pide el backend actual; `usuario_o_correo` es el campo del contrato (F01).
      { usuario_o_correo: credenciales.usuario_o_correo, correo: credenciales.usuario_o_correo, contrasena: credenciales.contrasena },
      { sinAvisoSesion: true },
    );
    const sesion = aSesion(crudo);
    this.d.http.establecerToken(sesion.token || null);
    // La caché de otro usuario (con otros permisos) no se reutiliza.
    await this.d.sincronizacion.limpiarCache().catch(() => undefined);
    return sesion;
  }

  async cerrarSesion(): Promise<void> {
    try {
      await this.d.http.post('/auth/logout', undefined, { sinAvisoSesion: true });
    } finally {
      this.d.http.establecerToken(null);
      this.d.http.establecerSucursalActiva(null);
      await this.d.sincronizacion.limpiarCache().catch(() => undefined);
    }
  }

  async obtenerSesionActual(): Promise<Sesion | null> {
    try {
      const crudo = await this.d.http.get('/auth/sesion', { sinAvisoSesion: true });
      const o = comoObjeto(crudo);
      // Con cookie `httpOnly` el servidor puede no reenviar el token: se conserva el guardado.
      return aSesion({ ...o, token: o.token ?? 'cookie' });
    } catch (error) {
      const codigo = (error as { codigo?: string }).codigo;
      if (codigo === 'ERROR_AUTENTICACION' || codigo === 'ERROR_NO_ENCONTRADO') {
        this.d.http.establecerToken(null);
        return null;
      }
      throw error;
    }
  }

  async solicitarCodigoRecuperacion(correo: string): Promise<void> {
    await this.d.http.post('/auth/recuperar', { correo }, { sinAvisoSesion: true });
  }

  async restablecerContrasena(solicitud: SolicitudRestablecimiento): Promise<void> {
    await this.d.http.post('/auth/restablecer', solicitud, { sinAvisoSesion: true });
  }
}

// ===========================================================================
// Organización
// ===========================================================================

export class SucursalesHttp implements RepositorioSucursales {
  constructor(private readonly d: Dependencias) {}

  listar(filtro: { solo_activas?: boolean } = {}): Promise<Sucursal[]> {
    const consulta = { solo_activas: filtro.solo_activas };
    return this.d.cache.leer(claveCache('/sucursales', consulta), async () =>
      lista(await this.d.http.get('/sucursales', { consulta }), normalizarSucursal),
    );
  }

  obtenerPorId(sucursalId: Id): Promise<Sucursal | null> {
    return this.d.cache.leer(
      claveCache(`/sucursales/${sucursalId}`),
      async () => {
        const crudo = await this.d.http.getONulo(`/sucursales/${id(sucursalId)}`, { recurso: 'la sucursal' });
        return crudo === null ? null : normalizarSucursal(crudo);
      },
      async () => (await this.d.cache.copia<Sucursal[]>(claveCache('/sucursales')))?.find((s) => s.id === sucursalId),
    );
  }

  async crear(datos: DatosSucursal): Promise<Sucursal> {
    return normalizarSucursal(await this.d.http.post('/sucursales', datos));
  }

  async actualizar(sucursalId: Id, cambios: Partial<DatosSucursal>): Promise<Sucursal> {
    return normalizarSucursal(await this.d.http.patch(`/sucursales/${id(sucursalId)}`, cambios, { recurso: 'la sucursal' }));
  }
}

export class EmpleadosHttp implements RepositorioEmpleados {
  constructor(private readonly d: Dependencias) {}

  async listar(filtro: FiltroEmpleados = {}): Promise<Empleado[]> {
    return lista(await this.d.http.get('/empleados', { consulta: { ...filtro } }), normalizarEmpleado);
  }

  async obtenerPorId(empleadoId: Id): Promise<Empleado | null> {
    const crudo = await this.d.http.getONulo(`/empleados/${id(empleadoId)}`, { recurso: 'el empleado' });
    return crudo === null ? null : normalizarEmpleado(crudo);
  }

  async existeCorreo(correo: string, excluirId?: Id): Promise<boolean> {
    const r = comoObjeto(await this.d.http.get('/empleados/existe-correo', { consulta: { correo, excluir_id: excluirId } }));
    return r.existe === true;
  }

  async crear(datos: NuevoEmpleado): Promise<Empleado> {
    return normalizarEmpleado(await this.d.http.post('/empleados', datos));
  }

  async actualizar(empleadoId: Id, cambios: CambiosEmpleado): Promise<Empleado> {
    return normalizarEmpleado(await this.d.http.patch(`/empleados/${id(empleadoId)}`, cambios, { recurso: 'el empleado' }));
  }
}

export class ClientesHttp implements RepositorioClientes {
  constructor(private readonly d: Dependencias) {}

  listar(filtro: { busqueda?: string } = {}): Promise<Cliente[]> {
    const consulta = { busqueda: filtro.busqueda?.trim() };
    return this.d.cache.leer(claveCache('/clientes', consulta), async () =>
      lista(await this.d.http.get('/clientes', { consulta }), normalizarCliente),
    );
  }

  obtenerPorId(clienteId: Id): Promise<Cliente | null> {
    return this.d.cache.leer(
      claveCache(`/clientes/${clienteId}`),
      async () => {
        const crudo = await this.d.http.getONulo(`/clientes/${id(clienteId)}`, { recurso: 'el cliente' });
        return crudo === null ? null : normalizarCliente(crudo);
      },
      async () => (await this.d.cache.copia<Cliente[]>(claveCache('/clientes')))?.find((c) => c.id === clienteId),
    );
  }

  async buscarPorTelefono(telefono: string): Promise<Cliente | null> {
    const crudo = await this.d.http.getONulo(`/clientes/telefono/${id(telefono)}`, { recurso: 'el cliente' });
    return crudo === null ? null : normalizarCliente(crudo);
  }

  async crear(datos: DatosCliente): Promise<Cliente> {
    return normalizarCliente(await this.d.http.post('/clientes', datos));
  }

  async actualizar(clienteId: Id, cambios: Partial<DatosCliente>): Promise<Cliente> {
    return normalizarCliente(await this.d.http.patch(`/clientes/${id(clienteId)}`, cambios, { recurso: 'el cliente' }));
  }

  async eliminar(clienteId: Id): Promise<void> {
    await this.d.http.delete(`/clientes/${id(clienteId)}`, { recurso: 'el cliente' });
  }
}

// ===========================================================================
// Inventario, precios, movimientos y traspasos
// ===========================================================================

export class CalzadoHttp implements RepositorioCalzado {
  constructor(private readonly d: Dependencias) {}

  listar(filtro: FiltroCalzado = {}): Promise<Calzado[]> {
    const consulta = { ...filtro };
    return this.d.cache.leer(claveCache('/calzado', consulta), async () =>
      lista(await this.d.http.get('/calzado', { consulta }), normalizarCalzado),
    );
  }

  obtenerPorId(calzadoId: Id): Promise<Calzado | null> {
    return this.d.cache.leer(
      claveCache(`/calzado/${calzadoId}`),
      async () => {
        const crudo = await this.d.http.getONulo(`/calzado/${id(calzadoId)}`, { recurso: 'el calzado' });
        return crudo === null ? null : normalizarCalzado(crudo);
      },
      async () => (await this.d.cache.copia<Calzado[]>(claveCache('/calzado')))?.find((c) => c.id === calzadoId),
    );
  }

  async buscarPorClave(clave: Pick<Calzado, 'marca' | 'modelo' | 'color' | 'talla'>): Promise<Calzado | null> {
    const crudo = await this.d.http.getONulo('/calzado/clave', { consulta: { ...clave }, recurso: 'el calzado' });
    return crudo === null ? null : normalizarCalzado(crudo);
  }

  async crear(datos: DatosCalzado): Promise<Calzado> {
    return normalizarCalzado(await this.d.http.post('/calzado', datos));
  }

  async actualizar(calzadoId: Id, cambios: CambiosCalzado): Promise<Calzado> {
    return normalizarCalzado(await this.d.http.patch(`/calzado/${id(calzadoId)}`, cambios, { recurso: 'el calzado' }));
  }

  /** Existencias del servidor menos lo que aún está en la cola local (ventas, apartados y movimientos sin sincronizar). */
  async listarExistencias(filtro: FiltroExistencias = {}): Promise<ExistenciaSucursal[]> {
    const consulta = { ...filtro };
    const existencias = await this.d.cache.leer(
      claveCache('/existencias', consulta),
      async () => lista(await this.d.http.get('/existencias', { consulta }), normalizarExistenciaSucursal),
      async () => {
        // Sin copia exacta: se filtra la lista completa o la de la sucursal.
        const base =
          (await this.d.cache.copia<ExistenciaSucursal[]>(claveCache('/existencias', { sucursal_id: filtro.sucursal_id }))) ??
          (await this.d.cache.copia<ExistenciaSucursal[]>(claveCache('/existencias')));
        return base?.filter(
          (e) => (!filtro.sucursal_id || e.sucursal_id === filtro.sucursal_id) && (!filtro.calzado_id || e.calzado_id === filtro.calzado_id),
        );
      },
    );
    return this.d.sincronizacion.aplicar(existencias);
  }

  async obtenerExistencia(sucursalId: Id, calzadoId: Id): Promise<ExistenciaSucursal | null> {
    const existencia = await this.d.cache.leer(
      claveCache(`/existencias/${sucursalId}/${calzadoId}`),
      async () => {
        const crudo = await this.d.http.getONulo(`/existencias/${id(sucursalId)}/${id(calzadoId)}`, { recurso: 'la existencia' });
        return crudo === null ? null : normalizarExistenciaSucursal(crudo);
      },
      async () => {
        for (const consulta of [{ sucursal_id: sucursalId }, {}]) {
          const encontrada = (await this.d.cache.copia<ExistenciaSucursal[]>(claveCache('/existencias', consulta)))?.find(
            (e) => e.sucursal_id === sucursalId && e.calzado_id === calzadoId,
          );
          if (encontrada) return encontrada;
        }
        return undefined;
      },
    );
    return existencia ? ((await this.d.sincronizacion.aplicar([existencia]))[0] ?? null) : null;
  }
}

export class PreciosHttp implements RepositorioPrecios {
  constructor(private readonly d: Dependencias) {}

  async registrarCambio(cambio: CambioPrecio): Promise<{ calzado: Calzado; historial: HistorialPrecio }> {
    const r = comoObjeto(await this.d.http.post(`/calzado/${id(cambio.calzado_id)}/precios`, cambio, { recurso: 'el calzado' }));
    return { calzado: normalizarCalzado(r.calzado), historial: normalizarHistorialPrecio(r.historial) };
  }

  async listarHistorial(filtro: { calzado_id?: Id } & FiltroPeriodo = {}): Promise<HistorialPrecio[]> {
    return lista(await this.d.http.get('/historial-precios', { consulta: { calzado_id: filtro.calzado_id, ...periodo(filtro) } }), normalizarHistorialPrecio);
  }
}

export class MovimientosHttp implements RepositorioMovimientos {
  constructor(private readonly d: Dependencias) {}

  async registrar(movimiento: NuevoMovimiento): Promise<MovimientoAlmacen> {
    return normalizarMovimientoAlmacen(await this.d.http.post('/movimientos-almacen', movimiento));
  }

  async listar(filtro: FiltroMovimientos = {}): Promise<MovimientoAlmacen[]> {
    const consulta = { sucursal_id: filtro.sucursal_id, tipo: filtro.tipo, calzado_id: filtro.calzado_id, ...periodo(filtro) };
    return lista(await this.d.http.get('/movimientos-almacen', { consulta }), normalizarMovimientoAlmacen);
  }
}

export class TraspasosHttp implements RepositorioTraspasos {
  constructor(private readonly d: Dependencias) {}

  async solicitar(traspaso: NuevoTraspaso): Promise<Traspaso> {
    return normalizarTraspaso(await this.d.http.post('/traspasos', traspaso));
  }

  async resolver(resolucion: ResolucionTraspaso): Promise<Traspaso> {
    return normalizarTraspaso(
      await this.d.http.patch(`/traspasos/${id(resolucion.traspaso_id)}/resolucion`, resolucion, { recurso: 'el traspaso' }),
    );
  }

  async listar(filtro: FiltroTraspasos = {}): Promise<Traspaso[]> {
    return lista(await this.d.http.get('/traspasos', { consulta: { sucursal_id: filtro.sucursal_id, estado: filtro.estado } }), normalizarTraspaso);
  }

  async obtenerPorId(traspasoId: Id): Promise<Traspaso | null> {
    const crudo = await this.d.http.getONulo(`/traspasos/${id(traspasoId)}`, { recurso: 'el traspaso' });
    return crudo === null ? null : normalizarTraspaso(crudo);
  }
}

// ===========================================================================
// Ventas, devoluciones y apartados
// ===========================================================================

export class VentasHttp implements RepositorioVentas {
  constructor(private readonly d: Dependencias) {}

  async registrar(venta: NuevaVenta): Promise<Venta> {
    return normalizarVenta(await this.d.http.post('/ventas', venta));
  }

  async listar(filtro: FiltroVentas = {}): Promise<Venta[]> {
    const consulta = { sucursal_id: filtro.sucursal_id, vendedor_id: filtro.vendedor_id, cliente_id: filtro.cliente_id, ...periodo(filtro) };
    return lista(await this.d.http.get('/ventas', { consulta }), normalizarVenta);
  }

  async obtenerPorId(ventaId: Id): Promise<Venta | null> {
    const crudo = await this.d.http.getONulo(`/ventas/${id(ventaId)}`, { recurso: 'la venta' });
    return crudo === null ? null : normalizarVenta(crudo);
  }

  async obtenerPorFolio(folio: string): Promise<Venta | null> {
    const crudo = await this.d.http.getONulo(`/ventas/folio/${id(folio)}`, { recurso: 'la venta' });
    return crudo === null ? null : normalizarVenta(crudo);
  }

  async registrarDevolucion(devolucion: NuevaDevolucion): Promise<Devolucion> {
    return normalizarDevolucion(await this.d.http.post('/devoluciones', devolucion));
  }

  async resolverDevolucion(resolucion: ResolucionDevolucion): Promise<Devolucion> {
    return normalizarDevolucion(
      await this.d.http.patch(`/devoluciones/${id(resolucion.devolucion_id)}/resolucion`, resolucion, { recurso: 'la devolución' }),
    );
  }

  async obtenerDevolucion(devolucionId: Id): Promise<Devolucion | null> {
    const crudo = await this.d.http.getONulo(`/devoluciones/${id(devolucionId)}`, { recurso: 'la devolución' });
    return crudo === null ? null : normalizarDevolucion(crudo);
  }

  async listarDevoluciones(filtro: FiltroDevoluciones = {}): Promise<Devolucion[]> {
    const consulta = { sucursal_id: filtro.sucursal_id, estado: filtro.estado, ...periodo(filtro) };
    return lista(await this.d.http.get('/devoluciones', { consulta }), normalizarDevolucion);
  }
}

export class ApartadosHttp implements RepositorioApartados {
  constructor(private readonly d: Dependencias) {}

  async abrir(apartado: NuevoApartado): Promise<Apartado> {
    return normalizarApartado(await this.d.http.post('/apartados', apartado));
  }

  async registrarAbono(abono: NuevoAbono): Promise<{ apartado: Apartado; abono: AbonoApartado }> {
    const r = comoObjeto(await this.d.http.post(`/apartados/${id(abono.apartado_id)}/abonos`, abono, { recurso: 'el apartado' }));
    return { apartado: normalizarApartado(r.apartado), abono: normalizarAbonoApartado(r.abono) };
  }

  async cancelar(cancelacion: CancelacionApartado): Promise<Apartado> {
    return normalizarApartado(
      await this.d.http.post(`/apartados/${id(cancelacion.apartado_id)}/cancelacion`, cancelacion, { recurso: 'el apartado' }),
    );
  }

  /** Se guardan en caché para poder abonar sin conexión (el caso de uso lee el apartado antes de encolar). */
  listar(filtro: FiltroApartados = {}): Promise<Apartado[]> {
    const consulta = { sucursal_id: filtro.sucursal_id, cliente_id: filtro.cliente_id, estado: filtro.estado };
    return this.d.cache.leer(claveCache('/apartados', consulta), async () =>
      lista(await this.d.http.get('/apartados', { consulta }), normalizarApartado),
    );
  }

  obtenerPorId(apartadoId: Id): Promise<Apartado | null> {
    return this.d.cache.leer(
      claveCache(`/apartados/${apartadoId}`),
      async () => {
        const crudo = await this.d.http.getONulo(`/apartados/${id(apartadoId)}`, { recurso: 'el apartado' });
        return crudo === null ? null : normalizarApartado(crudo);
      },
      async () => {
        for (const clave of [claveCache('/apartados'), claveCache('/apartados', { estado: 'VIGENTE' })]) {
          const encontrado = (await this.d.cache.copia<Apartado[]>(clave))?.find((a) => a.id === apartadoId);
          if (encontrado) return encontrado;
        }
        return undefined;
      },
    );
  }

  async obtenerPorFolio(folio: string): Promise<Apartado | null> {
    const crudo = await this.d.http.getONulo(`/apartados/folio/${id(folio)}`, { recurso: 'el apartado' });
    return crudo === null ? null : normalizarApartado(crudo);
  }

  async listarAbonos(filtro: { apartado_id?: Id; sucursal_id?: Id | null } & FiltroPeriodo = {}): Promise<AbonoApartado[]> {
    const consulta = { apartado_id: filtro.apartado_id, sucursal_id: filtro.sucursal_id, ...periodo(filtro) };
    return lista(await this.d.http.get('/abonos', { consulta }), normalizarAbonoApartado);
  }
}

// ===========================================================================
// Caja e informes
// ===========================================================================

export class CajaHttp implements RepositorioCaja {
  constructor(private readonly d: Dependencias) {}

  async cerrarCorte(corte: NuevoCorte): Promise<CorteCaja> {
    return normalizarCorteCaja(await this.d.http.post('/cortes-caja', corte));
  }

  async obtenerCorte(sucursalId: Id, fecha: FechaCorta): Promise<CorteCaja | null> {
    const crudo = await this.d.http.getONulo(`/cortes-caja/${id(sucursalId)}/${id(fecha)}`, { recurso: 'el corte de caja' });
    return crudo === null ? null : normalizarCorteCaja(crudo);
  }

  async listarCortes(filtro: { sucursal_id?: Id | null } & FiltroPeriodo = {}): Promise<CorteCaja[]> {
    return lista(await this.d.http.get('/cortes-caja', { consulta: { sucursal_id: filtro.sucursal_id, ...periodo(filtro) } }), normalizarCorteCaja);
  }
}

const TIPOS_COLUMNA = new Set(['texto', 'entero', 'moneda', 'fecha', 'porcentaje']);

/** `InformeTabular` no tiene normalizador en el dominio: se valida su forma aquí (solo tablas). */
function normalizarInforme(crudo: unknown, filtros: FiltrosInforme): InformeTabular {
  const o = comoObjeto(crudo);
  const fila = (valor: unknown) =>
    Object.fromEntries(
      Object.entries(comoObjeto(valor)).map(([k, v]) => [k, typeof v === 'number' ? v : typeof v === 'string' ? v : texto(v)]),
    ) as Record<string, string | number>;
  return {
    tipo: filtros.tipo_informe,
    titulo: texto(o.titulo),
    filtros,
    columnas: lista(o.columnas, (c) => {
      const col = comoObjeto(c);
      const tipo = texto(col.tipo);
      return { clave: texto(col.clave), etiqueta: texto(col.etiqueta), tipo: (TIPOS_COLUMNA.has(tipo) ? tipo : 'texto') as InformeTabular['columnas'][number]['tipo'] };
    }),
    filas: lista(o.filas, fila),
    totales: o.totales ? fila(o.totales) : null,
    generado_en: texto(o.generado_en, new Date().toISOString()),
  };
}

export class InformesHttp implements RepositorioInformes {
  constructor(private readonly d: Dependencias) {}

  async generar(filtros: FiltrosInforme): Promise<InformeTabular> {
    return normalizarInforme(await this.d.http.get('/informes', { consulta: { ...filtros } }), filtros);
  }
}

// ===========================================================================
// Catálogo público (sin sesión)
// ===========================================================================

export class CatalogoPublicoHttp implements RepositorioCatalogoPublico {
  constructor(private readonly d: Dependencias) {}

  listarProductos(filtros: FiltrosCatalogo = {}): Promise<ProductoCatalogo[]> {
    const consulta = { ...filtros };
    return this.d.cache.leer(claveCache('/publico/catalogo', consulta), async () =>
      lista(await this.d.http.get('/publico/catalogo', { consulta, sinAvisoSesion: true }), normalizarProductoCatalogo),
    );
  }

  obtenerProducto(productoId: Id): Promise<ProductoCatalogo | null> {
    return this.d.cache.leer(
      claveCache(`/publico/catalogo/${productoId}`),
      async () => {
        const crudo = await this.d.http.getONulo(`/publico/catalogo/${id(productoId)}`, { recurso: 'el producto', sinAvisoSesion: true });
        return crudo === null ? null : normalizarProductoCatalogo(crudo);
      },
      async () => (await this.d.cache.copia<ProductoCatalogo[]>(claveCache('/publico/catalogo')))?.find((p) => p.id === productoId),
    );
  }

  obtenerOpcionesFiltro(): Promise<OpcionesFiltroCatalogo> {
    return this.d.cache.leer(claveCache('/publico/catalogo/opciones'), async () => {
      const o = comoObjeto(await this.d.http.get('/publico/catalogo/opciones', { sinAvisoSesion: true }));
      return {
        marcas: lista(o.marcas, (v) => texto(v)).filter(Boolean),
        colores: lista(o.colores, (v) => texto(v)).filter(Boolean),
        tallas: lista(o.tallas, (v) => numero(v)).filter((t) => t > 0),
      };
    });
  }

  listarSucursales(): Promise<SucursalPublica[]> {
    return this.d.cache.leer(claveCache('/publico/sucursales'), async () =>
      lista(await this.d.http.get('/publico/sucursales', { sinAvisoSesion: true }), normalizarSucursalPublica),
    );
  }

  /** Datos personales: no se guardan en caché. */
  async consultarApartado(folio: string, telefono: string): Promise<ApartadoPublico | null> {
    const crudo = await this.d.http.getONulo('/publico/apartados', { consulta: { folio, telefono }, recurso: 'el apartado', sinAvisoSesion: true });
    return crudo === null ? null : normalizarApartadoPublico(crudo);
  }
}
