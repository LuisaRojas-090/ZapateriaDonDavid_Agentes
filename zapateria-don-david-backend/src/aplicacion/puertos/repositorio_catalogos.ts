/**
 * Puerto del territorio del agente 05: sucursales, configuración comercial, empleados,
 * clientes, inventario e historial de precios.
 */
import type {
  AbonoApartado,
  Apartado,
  Calzado,
  Centavos,
  Cliente,
  ConfiguracionSucursal,
  Empleado,
  ExistenciaSucursal,
  HistorialPrecio,
  RolUsuario,
  Sucursal,
} from '../../dominio/index.js';
import type { AlcanceSucursal, Paginacion, ResultadoPaginado } from './comunes.js';
import type { ContextoTransaccional } from './transaccion.js';

// ── Sucursales y reglas comerciales ──
export interface FiltrosSucursales {
  /** GERENTE: solo su sucursal (hallazgo 7.11). */
  sucursal_id?: string;
  solo_activas?: boolean;
}

/** Vista del Dueño en `GET /api/sucursales`: personal activo y pares en stock por tienda. */
export interface SucursalConResumen extends Sucursal {
  personal_activo: number;
  pares_en_stock: number;
}

// ── Empleados ──
export interface FiltrosEmpleados {
  alcance: AlcanceSucursal;
  rol?: RolUsuario;
  activo?: boolean;
  busqueda?: string;
}

export type CambiosEmpleado = Pick<Empleado, 'nombre_completo' | 'correo' | 'telefono' | 'rol' | 'sucursal_id'>;

// ── Clientes ──
export interface FiltrosClientes {
  /** Nombre o teléfono. */
  busqueda?: string;
  /** Sucursal con la que se calcula el resumen de apartados (`null` = todas). */
  alcance?: AlcanceSucursal;
}

/** Fila del directorio: cliente con el resumen de sus apartados VIGENTES. */
export interface ClienteConResumen extends Cliente {
  apartados_vigentes: number;
  /** Suma de `saldo_restante` de sus apartados VIGENTES, en centavos. */
  saldo_pendiente_total: Centavos;
}

export interface ClienteConApartados extends Cliente {
  apartados: (Apartado & { abonos: AbonoApartado[] })[];
  /** Suma de `saldo_restante` de sus apartados VIGENTES, en centavos. */
  saldo_pendiente_total: Centavos;
}

export type CambiosCliente = Pick<Cliente, 'nombre_completo' | 'telefono' | 'observaciones'>;

// ── Inventario ──
export interface FiltrosInventario {
  alcance: AlcanceSucursal;
  con_stock?: boolean;
  marca?: string;
  modelo?: string;
  color?: string;
  talla?: number;
  activo?: boolean;
  visible_catalogo?: boolean;
  busqueda?: string;
}

/** Calzado con la existencia de la sucursal consultada y el desglose por sucursal. */
export interface CalzadoConExistencias extends Calzado {
  /** Unidades en la sucursal del alcance (`null` en la vista consolidada del Dueño). */
  existencia_sucursal: number | null;
  /** Suma de todas las sucursales. */
  existencia_total: number;
  existencias: (Pick<ExistenciaSucursal, 'sucursal_id' | 'cantidad'> & { sucursal_nombre: string })[];
}

/** Filtros de `GET /api/existencias` (`alcance` null = todas las sucursales). */
export interface FiltrosExistencias {
  alcance: AlcanceSucursal;
  calzado_id?: string;
  /** Quien no administra el catálogo solo ve existencias de calzado activo. */
  solo_calzado_activo?: boolean;
}

/**
 * Existencia de un SKU en una sucursal. `cantidad` ya es lo disponible (abrir un apartado
 * descuenta la unidad); `cantidad_apartada` son las unidades reservadas por apartados VIGENTES.
 */
export interface ExistenciaConApartados extends Pick<ExistenciaSucursal, 'id' | 'sucursal_id' | 'calzado_id' | 'cantidad'> {
  cantidad_apartada: number;
}

/** Registro de la bitácora con los nombres legibles de quién y desde dónde. */
export interface HistorialPrecioDetallado extends HistorialPrecio {
  usuario_nombre: string;
  sucursal_nombre: string | null;
}

export type CambiosDescriptivosCalzado = Pick<
  Calzado,
  'marca' | 'modelo' | 'color' | 'talla' | 'descripcion' | 'imagen_url' | 'visible_catalogo'
>;

export type CambiosPreciosCalzado = Pick<
  Calzado,
  'costo_adquisicion' | 'precio_publico' | 'precio_minimo' | 'precio_fijo' | 'en_oferta'
>;

export interface RepositorioCatalogos {
  // Sucursales
  listarSucursales(filtros: FiltrosSucursales): Promise<Sucursal[]>;
  listarSucursalesConResumen(filtros: FiltrosSucursales): Promise<SucursalConResumen[]>;
  buscarSucursalPorId(sucursalId: string): Promise<Sucursal | null>;
  existeClaveSucursal(clave: string, excluirId?: string): Promise<boolean>;
  existeNombreSucursal(nombre: string, excluirId?: string): Promise<boolean>;
  /**
   * Crea la sucursal, su `ConfiguracionSucursal` provisional y sus existencias en 0 para
   * todo el catálogo, en la misma transacción.
   */
  crearSucursal(contexto: ContextoTransaccional, sucursal: Sucursal, configuracion: ConfiguracionSucursal): Promise<Sucursal>;
  actualizarSucursal(contexto: ContextoTransaccional, sucursal: Sucursal): Promise<Sucursal>;

  // Configuración comercial
  obtenerConfiguracion(sucursalId: string): Promise<ConfiguracionSucursal | null>;
  guardarConfiguracion(contexto: ContextoTransaccional, configuracion: ConfiguracionSucursal): Promise<ConfiguracionSucursal>;

  // Empleados
  listarEmpleados(filtros: FiltrosEmpleados, paginacion: Paginacion): Promise<ResultadoPaginado<Empleado>>;
  buscarEmpleadoPorId(empleadoId: string): Promise<Empleado | null>;
  actualizarEmpleado(contexto: ContextoTransaccional, empleadoId: string, cambios: CambiosEmpleado): Promise<Empleado>;
  cambiarEstadoEmpleado(contexto: ContextoTransaccional, empleadoId: string, activo: boolean): Promise<Empleado>;

  // Clientes
  listarClientes(filtros: FiltrosClientes, paginacion: Paginacion): Promise<ResultadoPaginado<ClienteConResumen>>;
  buscarClientePorId(clienteId: string): Promise<Cliente | null>;
  buscarClienteConApartados(clienteId: string, alcance: AlcanceSucursal): Promise<ClienteConApartados | null>;
  crearCliente(contexto: ContextoTransaccional, cliente: Cliente): Promise<Cliente>;
  actualizarCliente(contexto: ContextoTransaccional, clienteId: string, cambios: CambiosCliente): Promise<Cliente>;

  // Inventario
  listarInventario(filtros: FiltrosInventario, paginacion: Paginacion): Promise<ResultadoPaginado<CalzadoConExistencias>>;
  buscarCalzadoPorId(calzadoId: string, alcance?: AlcanceSucursal): Promise<CalzadoConExistencias | null>;
  /** Existencias por sucursal con las unidades reservadas por apartados VIGENTES. */
  listarExistencias(filtros: FiltrosExistencias): Promise<ExistenciaConApartados[]>;
  /** `SELECT … FOR UPDATE`: fija los precios vigentes mientras dura la transacción. */
  bloquearCalzado(contexto: ContextoTransaccional, calzadoId: string): Promise<Calzado | null>;
  /** Índice único (marca, modelo, color, talla). */
  existeCombinacionCalzado(
    combinacion: Pick<Calzado, 'marca' | 'modelo' | 'color' | 'talla'>,
    excluirId?: string,
  ): Promise<boolean>;
  /** Mueve stock: crea el SKU y sus existencias iniciales en la misma transacción. */
  crearCalzado(
    contexto: ContextoTransaccional,
    calzado: Calzado,
    existenciasIniciales: Pick<ExistenciaSucursal, 'id' | 'sucursal_id' | 'cantidad'>[],
  ): Promise<CalzadoConExistencias>;
  actualizarDatosCalzado(
    contexto: ContextoTransaccional,
    calzadoId: string,
    cambios: CambiosDescriptivosCalzado,
  ): Promise<Calzado>;
  cambiarEstadoCalzado(contexto: ContextoTransaccional, calzadoId: string, activo: boolean): Promise<Calzado>;
  cambiarVisibilidadCalzado(contexto: ContextoTransaccional, calzadoId: string, visible: boolean): Promise<Calzado>;
  /** Mueve dinero: actualiza precios y registra el historial en la misma transacción. */
  actualizarPreciosCalzado(
    contexto: ContextoTransaccional,
    calzadoId: string,
    precios: CambiosPreciosCalzado,
    historial: HistorialPrecio,
  ): Promise<Calzado>;
  listarHistorialPrecios(calzadoId: string, paginacion: Paginacion): Promise<ResultadoPaginado<HistorialPrecioDetallado>>;
}
