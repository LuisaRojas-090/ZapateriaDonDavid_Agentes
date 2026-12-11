import type { Repositorios } from '@/dominio';
import {
  CerrarSesion,
  IniciarSesion,
  ObtenerSesionActual,
  RestablecerContrasena,
  SolicitarRecuperacionContrasena,
} from './casos-uso/autenticacion';
import { CerrarCorteCaja, GenerarInforme, ListarCortesCaja, ObtenerPreCorte, ObtenerResumenPanel } from './casos-uso/cajaPanel';
import {
  ConsultarApartadoPublico,
  ConsultarCatalogoPublico,
  DescartarOperacionPendiente,
  ListarOperacionesPendientes,
  ListarSucursalesPublicas,
  ObtenerEstadoSincronizacion,
  ObtenerOpcionesCatalogo,
  ObtenerProductoCatalogo,
  SincronizarOperacionesPendientes,
} from './casos-uso/catalogoSincronizacion';
import {
  ActualizarCalzado,
  CambiarEstadoCalzado,
  CrearCalzado,
  ListarExistenciasSucursal,
  ListarHistorialPrecios,
  ListarInventario,
  ListarMovimientosAlmacen,
  ListarTraspasos,
  ModificarPrecio,
  ObtenerArticuloInventario,
  RegistrarMovimientoAlmacen,
  ResolverTraspaso,
  SolicitarTraspaso,
} from './casos-uso/inventario';
import {
  AbrirApartado,
  CancelarApartado,
  CotizarVenta,
  ListarApartados,
  ListarDevoluciones,
  ListarVentas,
  ObtenerDetalleApartado,
  ObtenerVentaPorFolio,
  RegistrarAbonoApartado,
  RegistrarDevolucion,
  RegistrarVenta,
  ResolverDevolucion,
} from './casos-uso/operaciones';
import {
  ActualizarCliente,
  ActualizarEmpleado,
  ActualizarSucursal,
  CambiarEstadoEmpleado,
  CrearCliente,
  CrearEmpleado,
  CrearSucursal,
  EliminarCliente,
  ListarClientes,
  ListarEmpleados,
  ListarSucursales,
  ObtenerHistorialCliente,
  ObtenerSucursal,
} from './casos-uso/organizacion';

/** Crea todos los casos de uso con los repositorios inyectados. Lo invoca únicamente el contenedor. */
export function crearCasosUso(repos: Repositorios) {
  return {
    autenticacion: {
      iniciarSesion: new IniciarSesion(repos),
      cerrarSesion: new CerrarSesion(repos),
      obtenerSesionActual: new ObtenerSesionActual(repos),
      solicitarRecuperacion: new SolicitarRecuperacionContrasena(repos),
      restablecerContrasena: new RestablecerContrasena(repos),
    },
    sucursales: {
      listar: new ListarSucursales(repos),
      obtener: new ObtenerSucursal(repos),
      crear: new CrearSucursal(repos),
      actualizar: new ActualizarSucursal(repos),
    },
    empleados: {
      listar: new ListarEmpleados(repos),
      crear: new CrearEmpleado(repos),
      actualizar: new ActualizarEmpleado(repos),
      cambiarEstado: new CambiarEstadoEmpleado(repos),
    },
    clientes: {
      listar: new ListarClientes(repos),
      obtenerHistorial: new ObtenerHistorialCliente(repos),
      crear: new CrearCliente(repos),
      actualizar: new ActualizarCliente(repos),
      eliminar: new EliminarCliente(repos),
    },
    inventario: {
      listar: new ListarInventario(repos),
      obtener: new ObtenerArticuloInventario(repos),
      listarExistenciasSucursal: new ListarExistenciasSucursal(repos),
      crear: new CrearCalzado(repos),
      actualizar: new ActualizarCalzado(repos),
      cambiarEstado: new CambiarEstadoCalzado(repos),
    },
    precios: {
      modificar: new ModificarPrecio(repos),
      listarHistorial: new ListarHistorialPrecios(repos),
    },
    movimientos: {
      registrar: new RegistrarMovimientoAlmacen(repos),
      listar: new ListarMovimientosAlmacen(repos),
    },
    traspasos: {
      solicitar: new SolicitarTraspaso(repos),
      resolver: new ResolverTraspaso(repos),
      listar: new ListarTraspasos(repos),
    },
    ventas: {
      cotizar: new CotizarVenta(repos),
      registrar: new RegistrarVenta(repos),
      listar: new ListarVentas(repos),
      obtenerPorFolio: new ObtenerVentaPorFolio(repos),
      registrarDevolucion: new RegistrarDevolucion(repos),
      resolverDevolucion: new ResolverDevolucion(repos),
      listarDevoluciones: new ListarDevoluciones(repos),
    },
    apartados: {
      abrir: new AbrirApartado(repos),
      registrarAbono: new RegistrarAbonoApartado(repos),
      cancelar: new CancelarApartado(repos),
      listar: new ListarApartados(repos),
      obtenerDetalle: new ObtenerDetalleApartado(repos),
    },
    caja: {
      obtenerPreCorte: new ObtenerPreCorte(repos),
      cerrarCorte: new CerrarCorteCaja(repos),
      listarCortes: new ListarCortesCaja(repos),
      generarInforme: new GenerarInforme(repos),
    },
    panel: {
      obtenerResumen: new ObtenerResumenPanel(repos),
    },
    catalogo: {
      consultar: new ConsultarCatalogoPublico(repos),
      obtenerProducto: new ObtenerProductoCatalogo(repos),
      obtenerOpciones: new ObtenerOpcionesCatalogo(repos),
      listarSucursales: new ListarSucursalesPublicas(repos),
      consultarApartado: new ConsultarApartadoPublico(repos),
    },
    sincronizacion: {
      obtenerEstado: new ObtenerEstadoSincronizacion(repos),
      sincronizar: new SincronizarOperacionesPendientes(repos),
      listarPendientes: new ListarOperacionesPendientes(repos),
      descartar: new DescartarOperacionPendiente(repos),
    },
  };
}

export type CasosUso = ReturnType<typeof crearCasosUso>;

export type { ArticuloInventario } from './casos-uso/inventario';
export type { CotizacionVenta, DetalleApartado, EntradaVenta, RenglonCotizado } from './casos-uso/operaciones';
export type { HistorialCliente } from './casos-uso/organizacion';
export type { PreCorte, ResumenPanel } from './casos-uso/cajaPanel';
export { MENSAJE_CODIGO_ENVIADO } from './casos-uso/autenticacion';
