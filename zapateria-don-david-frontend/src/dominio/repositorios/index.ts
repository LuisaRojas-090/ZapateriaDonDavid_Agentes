/**
 * Contratos de acceso a datos (puertos). La infraestructura los implementa con mocks,
 * con HTTP (agente 12-integrador_api) o con almacenamiento local.
 *
 * Reglas para cualquier implementación:
 * - Devolver siempre entidades pasadas por su normalizador del dominio.
 * - Las operaciones que afectan inventario o dinero son atómicas: una sola llamada
 *   = una sola transacción en el servidor (ej. `ventas.registrar` descuenta stock y crea la venta).
 * - Traducir fallas a errores de negocio: 400 → ErrorValidacion, 401 → ErrorAutenticacion,
 *   403 → ErrorPermisos, 404 → ErrorRecursoNoEncontrado, red caída / 5xx → ErrorSinConexion.
 * - Las operaciones con `operacion_offline_uuid` son idempotentes: repetir el mismo uuid
 *   devuelve el registro ya creado sin duplicarlo.
 */

import type { FechaCorta, FechaISO, Id } from '../comun/tipos';
import type {
  AbonoApartado,
  Apartado,
  CancelacionApartado,
  EstadoApartado,
  NuevoAbono,
  NuevoApartado,
} from '../entidades/Apartado';
import type { CambiosCalzado, Calzado, DatosCalzado } from '../entidades/Calzado';
import type {
  ApartadoPublico,
  FiltrosCatalogo,
  OpcionesFiltroCatalogo,
  ProductoCatalogo,
  SucursalPublica,
} from '../entidades/Catalogo';
import type { Cliente, DatosCliente } from '../entidades/Cliente';
import type { CorteCaja, NuevoCorte } from '../entidades/CorteCaja';
import type { Devolucion, EstadoDevolucion, NuevaDevolucion, ResolucionDevolucion } from '../entidades/Devolucion';
import type { CambiosEmpleado, Empleado, NuevoEmpleado } from '../entidades/Empleado';
import type { ExistenciaSucursal } from '../entidades/ExistenciaSucursal';
import type { CambioPrecio, HistorialPrecio } from '../entidades/HistorialPrecio';
import type { FiltrosInforme, InformeTabular } from '../entidades/Informe';
import type { MovimientoAlmacen, NuevoMovimiento, TipoMovimiento } from '../entidades/MovimientoAlmacen';
import type { RolUsuario } from '../entidades/RolUsuario';
import type { CredencialesAcceso, Sesion, SolicitudRestablecimiento } from '../entidades/Sesion';
import type { OperacionOffline, OperacionPendiente } from '../entidades/Sincronizacion';
import type { DatosSucursal, Sucursal } from '../entidades/Sucursal';
import type { EstadoTraspaso, NuevoTraspaso, ResolucionTraspaso, Traspaso } from '../entidades/Traspaso';
import type { NuevaVenta, Venta } from '../entidades/Venta';

// ---------------------------------------------------------------------------
// Filtros comunes
// ---------------------------------------------------------------------------

export interface FiltroPeriodo {
  desde?: FechaCorta | null;
  hasta?: FechaCorta | null;
}

// ---------------------------------------------------------------------------
// Autenticación (módulo 1)
// ---------------------------------------------------------------------------

export interface RepositorioAutenticacion {
  /** Lanza ErrorAutenticacion con mensaje genérico si falla, o si la cuenta está suspendida. */
  iniciarSesion(credenciales: CredencialesAcceso): Promise<Sesion>;
  cerrarSesion(): Promise<void>;
  /** Sesión vigente (cookie o token guardado), o `null`. */
  obtenerSesionActual(): Promise<Sesion | null>;
  /** Siempre resuelve igual, exista o no el correo (no revela cuentas). */
  solicitarCodigoRecuperacion(correo: string): Promise<void>;
  restablecerContrasena(solicitud: SolicitudRestablecimiento): Promise<void>;
}

// ---------------------------------------------------------------------------
// Sucursales (módulo 2)
// ---------------------------------------------------------------------------

export interface RepositorioSucursales {
  listar(filtro?: { solo_activas?: boolean }): Promise<Sucursal[]>;
  obtenerPorId(id: Id): Promise<Sucursal | null>;
  crear(datos: DatosSucursal): Promise<Sucursal>;
  actualizar(id: Id, cambios: Partial<DatosSucursal>): Promise<Sucursal>;
}

// ---------------------------------------------------------------------------
// Empleados (módulo 3)
// ---------------------------------------------------------------------------

export interface FiltroEmpleados {
  sucursal_id?: Id | null;
  rol?: RolUsuario;
  solo_activos?: boolean;
}

export interface RepositorioEmpleados {
  listar(filtro?: FiltroEmpleados): Promise<Empleado[]>;
  obtenerPorId(id: Id): Promise<Empleado | null>;
  /** ¿Hay otro empleado con ese correo? (`excluirId` para ediciones). */
  existeCorreo(correo: string, excluirId?: Id): Promise<boolean>;
  crear(datos: NuevoEmpleado): Promise<Empleado>;
  actualizar(id: Id, cambios: CambiosEmpleado): Promise<Empleado>;
}

// ---------------------------------------------------------------------------
// Clientes (módulo 4)
// ---------------------------------------------------------------------------

export interface RepositorioClientes {
  /** Busca por nombre o teléfono. */
  listar(filtro?: { busqueda?: string }): Promise<Cliente[]>;
  obtenerPorId(id: Id): Promise<Cliente | null>;
  buscarPorTelefono(telefono: string): Promise<Cliente | null>;
  crear(datos: DatosCliente): Promise<Cliente>;
  actualizar(id: Id, cambios: Partial<DatosCliente>): Promise<Cliente>;
  eliminar(id: Id): Promise<void>;
}

// ---------------------------------------------------------------------------
// Inventario (módulo 5)
// ---------------------------------------------------------------------------

export interface FiltroCalzado {
  busqueda?: string;
  marca?: string;
  color?: string;
  talla?: number;
  /** Solo artículos con existencia > 0 en esa sucursal. */
  con_existencia_en?: Id;
  incluir_inactivos?: boolean;
}

export interface FiltroExistencias {
  sucursal_id?: Id;
  calzado_id?: Id;
}

/**
 * Las implementaciones devuelven `costo_adquisicion`; los casos de uso lo omiten
 * según el rol con `sanitizarCalzado` (y el backend también debe omitirlo por rol).
 */
export interface RepositorioCalzado {
  listar(filtro?: FiltroCalzado): Promise<Calzado[]>;
  obtenerPorId(id: Id): Promise<Calzado | null>;
  buscarPorClave(clave: Pick<Calzado, 'marca' | 'modelo' | 'color' | 'talla'>): Promise<Calzado | null>;
  /** Crea el calzado y su existencia en 0 para cada sucursal activa. */
  crear(datos: DatosCalzado): Promise<Calzado>;
  actualizar(id: Id, cambios: CambiosCalzado): Promise<Calzado>;
  listarExistencias(filtro?: FiltroExistencias): Promise<ExistenciaSucursal[]>;
  obtenerExistencia(sucursalId: Id, calzadoId: Id): Promise<ExistenciaSucursal | null>;
}

// ---------------------------------------------------------------------------
// Precios (módulo 9)
// ---------------------------------------------------------------------------

export interface RepositorioPrecios {
  /** Actualiza precios del calzado y agrega el registro a la bitácora en una sola transacción. */
  registrarCambio(cambio: CambioPrecio): Promise<{ calzado: Calzado; historial: HistorialPrecio }>;
  listarHistorial(filtro?: { calzado_id?: Id } & FiltroPeriodo): Promise<HistorialPrecio[]>;
}

// ---------------------------------------------------------------------------
// Ventas y devoluciones (módulo 8)
// ---------------------------------------------------------------------------

export interface FiltroVentas extends FiltroPeriodo {
  sucursal_id?: Id | null;
  vendedor_id?: Id | null;
  cliente_id?: Id | null;
}

export interface FiltroDevoluciones extends FiltroPeriodo {
  sucursal_id?: Id | null;
  estado?: EstadoDevolucion;
}

export interface RepositorioVentas {
  /** Recalcula importes, valida stock, descuenta existencias y genera folio. Idempotente por uuid. */
  registrar(venta: NuevaVenta): Promise<Venta>;
  listar(filtro?: FiltroVentas): Promise<Venta[]>;
  obtenerPorId(id: Id): Promise<Venta | null>;
  obtenerPorFolio(folio: string): Promise<Venta | null>;
  /** Crea la devolución; si viene autorizada reintegra stock en la misma transacción. */
  registrarDevolucion(devolucion: NuevaDevolucion): Promise<Devolucion>;
  resolverDevolucion(resolucion: ResolucionDevolucion): Promise<Devolucion>;
  obtenerDevolucion(id: Id): Promise<Devolucion | null>;
  /** El periodo se aplica a la fecha de resolución si está autorizada, o de captura si no. */
  listarDevoluciones(filtro?: FiltroDevoluciones): Promise<Devolucion[]>;
}

// ---------------------------------------------------------------------------
// Apartados (módulo 10)
// ---------------------------------------------------------------------------

export interface FiltroApartados {
  sucursal_id?: Id | null;
  cliente_id?: Id;
  estado?: EstadoApartado;
}

export interface RepositorioApartados {
  /** Reserva 1 par (disponible → apartado), registra el anticipo como primer abono. Idempotente por uuid. */
  abrir(apartado: NuevoApartado): Promise<Apartado>;
  /** Registra el abono; al llegar a saldo 0 liquida y la unidad sale del inventario. Idempotente por uuid. */
  registrarAbono(abono: NuevoAbono): Promise<{ apartado: Apartado; abono: AbonoApartado }>;
  /** Pasa a CANCELADO y reintegra la unidad a la existencia disponible. */
  cancelar(cancelacion: CancelacionApartado): Promise<Apartado>;
  listar(filtro?: FiltroApartados): Promise<Apartado[]>;
  obtenerPorId(id: Id): Promise<Apartado | null>;
  obtenerPorFolio(folio: string): Promise<Apartado | null>;
  listarAbonos(filtro?: { apartado_id?: Id; sucursal_id?: Id | null } & FiltroPeriodo): Promise<AbonoApartado[]>;
}

// ---------------------------------------------------------------------------
// Movimientos de almacén (módulo 6)
// ---------------------------------------------------------------------------

export interface FiltroMovimientos extends FiltroPeriodo {
  sucursal_id?: Id | null;
  tipo?: TipoMovimiento;
  calzado_id?: Id;
}

export interface RepositorioMovimientos {
  /** Aplica el efecto en existencias y guarda el registro inmutable. Idempotente por uuid. */
  registrar(movimiento: NuevoMovimiento): Promise<MovimientoAlmacen>;
  listar(filtro?: FiltroMovimientos): Promise<MovimientoAlmacen[]>;
}

// ---------------------------------------------------------------------------
// Traspasos (módulo 7)
// ---------------------------------------------------------------------------

export interface FiltroTraspasos {
  /** Traspasos donde la sucursal es origen o destino. */
  sucursal_id?: Id | null;
  estado?: EstadoTraspaso;
}

export interface RepositorioTraspasos {
  /** Crea en PENDIENTE sin tocar inventario. */
  solicitar(traspaso: NuevoTraspaso): Promise<Traspaso>;
  /** Al autorizar revalida stock en origen y mueve origen → destino de forma atómica. */
  resolver(resolucion: ResolucionTraspaso): Promise<Traspaso>;
  listar(filtro?: FiltroTraspasos): Promise<Traspaso[]>;
  obtenerPorId(id: Id): Promise<Traspaso | null>;
}

// ---------------------------------------------------------------------------
// Caja e informes (módulo 11)
// ---------------------------------------------------------------------------

export interface RepositorioCaja {
  /** Calcula el desglose del día en el servidor y guarda el corte. Uno por sucursal y fecha. */
  cerrarCorte(corte: NuevoCorte): Promise<CorteCaja>;
  obtenerCorte(sucursalId: Id, fecha: FechaCorta): Promise<CorteCaja | null>;
  listarCortes(filtro?: { sucursal_id?: Id | null } & FiltroPeriodo): Promise<CorteCaja[]>;
}

export interface RepositorioInformes {
  generar(filtros: FiltrosInforme): Promise<InformeTabular>;
}

// ---------------------------------------------------------------------------
// Catálogo público (módulo 12) — sin sesión, solo lectura
// ---------------------------------------------------------------------------

export interface RepositorioCatalogoPublico {
  /** Solo calzado activo, `visible_catalogo = true` y de sucursales activas. Nunca expone costos ni precio mínimo. */
  listarProductos(filtros?: FiltrosCatalogo): Promise<ProductoCatalogo[]>;
  obtenerProducto(id: Id): Promise<ProductoCatalogo | null>;
  obtenerOpcionesFiltro(): Promise<OpcionesFiltroCatalogo>;
  listarSucursales(): Promise<SucursalPublica[]>;
  /** Consulta por folio + teléfono del cliente; `null` si no coinciden. */
  consultarApartado(folio: string, telefono: string): Promise<ApartadoPublico | null>;
}

// ---------------------------------------------------------------------------
// Persistencia local y sincronización offline (sección 2.3)
// ---------------------------------------------------------------------------

export interface EntradaCache<T> {
  datos: T;
  guardado_en: FechaISO;
}

/**
 * Puerto para operar con internet intermitente: caché de lectura local y cola de
 * operaciones pendientes (ventas, apartados, abonos y movimientos).
 */
export interface RepositorioSincronizacion {
  estaEnLinea(): boolean;
  /** Suscribe un aviso de cambio de conectividad; devuelve la función para cancelar. */
  alCambiarConexion(callback: (enLinea: boolean) => void): () => void;

  encolar(operacion: OperacionOffline, sucursalId: Id): Promise<OperacionPendiente>;
  /** En orden cronológico de creación. */
  listarPendientes(): Promise<OperacionPendiente[]>;
  marcarSincronizada(id: string): Promise<void>;
  marcarError(id: string, mensaje: string, conflicto: boolean): Promise<void>;
  descartar(id: string): Promise<void>;
  registrarSincronizacion(fecha: FechaISO): Promise<void>;
  obtenerUltimaSincronizacion(): Promise<FechaISO | null>;

  guardarCache<T>(clave: string, datos: T): Promise<void>;
  leerCache<T>(clave: string): Promise<EntradaCache<T> | null>;
  limpiarCache(): Promise<void>;
}

// ---------------------------------------------------------------------------
// Conjunto inyectado por el contenedor
// ---------------------------------------------------------------------------

export interface Repositorios {
  autenticacion: RepositorioAutenticacion;
  sucursales: RepositorioSucursales;
  empleados: RepositorioEmpleados;
  clientes: RepositorioClientes;
  calzado: RepositorioCalzado;
  precios: RepositorioPrecios;
  ventas: RepositorioVentas;
  apartados: RepositorioApartados;
  movimientos: RepositorioMovimientos;
  traspasos: RepositorioTraspasos;
  caja: RepositorioCaja;
  informes: RepositorioInformes;
  catalogoPublico: RepositorioCatalogoPublico;
  sincronizacion: RepositorioSincronizacion;
}
