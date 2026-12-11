/**
 * Routers de catálogos maestros (agente 05), alineados con `CONTRATO_REST`.
 *
 * Montaje (agente 09, en la app Express, después de `interceptorSanitizacionCostos`):
 *
 *   const autenticar = verificarAutenticacion(casosAuth.verificarSesion);
 *   const rutas = crearRutasCatalogos(crearCasosUsoCatalogos(deps), autenticar);
 *   app.use('/api/sucursales', rutas.sucursales);
 *   app.use('/api/empleados',  rutas.empleados);
 *   app.use('/api/clientes',   rutas.clientes);
 *   app.use('/api/inventario', rutas.inventario);
 *
 * Capas de defensa: `autorizarRoles` (403 por rol) → `validarAlcanceSucursal` (403 por
 * sucursal ajena) → caso de uso (`asegurarPermiso`, reglas de alcance finas y sanitización
 * de costos por rol).
 */
import { Router, type RequestHandler } from 'express';
import type { CasosUsoCatalogos } from '../../aplicacion/casos-uso/catalogos/index.js';
import {
  CalzadoControlador,
  CatalogosParcialesControlador,
  ClientesControlador,
  EmpleadosControlador,
  ExistenciasControlador,
  InventarioControlador,
  SucursalesControlador,
} from '../controladores/CatalogosControladores.js';
import { autorizarRoles } from '../middlewares/autorizarRoles.js';
import { validarAlcanceSucursal, validarAlcanceSucursalEn } from '../middlewares/validarAlcanceSucursal.js';

export interface RutasCatalogos {
  sucursales: Router;
  empleados: Router;
  clientes: Router;
  inventario: Router;
  /** `/api/calzado`: catálogo maestro con la forma que consume el frontend. */
  calzado: Router;
  /** `/api/existencias`: stock por sucursal con unidades apartadas. */
  existencias: Router;
  /** `/api/historial-precios`: bitácora de precios de un calzado. */
  historialPrecios: Router;
}

export function crearRutasCatalogos(casos: CasosUsoCatalogos, autenticar: RequestHandler): RutasCatalogos {
  const D = autorizarRoles('DUENO');
  const DG = autorizarRoles('DUENO', 'GERENTE');
  const DGV = autorizarRoles('DUENO', 'GERENTE', 'VENDEDOR');
  const DGA = autorizarRoles('DUENO', 'GERENTE', 'ALMACENISTA');
  const TODOS = autorizarRoles('DUENO', 'GERENTE', 'VENDEDOR', 'ALMACENISTA');
  const alcanceEnId = validarAlcanceSucursalEn({ parametros: ['id'] });
  const parciales = new CatalogosParcialesControlador(casos);

  // ── Sucursales ──
  const s = new SucursalesControlador(casos.sucursales);
  const sucursales = Router();
  sucursales.use(autenticar);
  sucursales.get('/', DG, s.listar);
  sucursales.post('/', D, s.crear);
  sucursales.get('/:id', DG, alcanceEnId, s.obtener);
  sucursales.put('/:id', D, s.actualizar);
  sucursales.patch('/:id', D, parciales.actualizarSucursal);
  sucursales.get('/:id/reglas-comerciales', DGV, alcanceEnId, s.obtenerReglas);
  sucursales.put('/:id/reglas-comerciales', DG, alcanceEnId, s.actualizarReglas);

  // ── Empleados ── (el body `sucursal_id` del GERENTE debe ser su sucursal)
  const e = new EmpleadosControlador(casos.empleados);
  const empleados = Router();
  empleados.use(autenticar, DG);
  empleados.get('/', e.listar);
  empleados.get('/existe-correo', parciales.existeCorreo);
  empleados.get('/:id', e.obtener);
  empleados.put('/:id', validarAlcanceSucursal, e.actualizar);
  empleados.patch('/:id', validarAlcanceSucursal, parciales.actualizarEmpleado);
  empleados.patch('/:id/estado', e.cambiarEstado);

  // ── Clientes ──
  const c = new ClientesControlador(casos.clientes);
  const clientes = Router();
  clientes.use(autenticar, DGV);
  clientes.get('/', c.listar);
  clientes.post('/', c.crear);
  clientes.get('/telefono/:telefono', parciales.porTelefono);
  clientes.get('/:id', c.obtener);
  clientes.put('/:id', c.actualizar);
  clientes.patch('/:id', parciales.actualizarCliente);

  // ── Inventario y precios ──
  const i = new InventarioControlador(casos.inventario);
  const inventario = Router();
  inventario.use(autenticar);
  inventario.get('/', TODOS, validarAlcanceSucursal, i.listar);
  inventario.post('/', DGA, i.crear);
  inventario.get('/:id', TODOS, validarAlcanceSucursal, i.obtener);
  inventario.put('/:id', DGA, i.actualizar);
  inventario.patch('/:id/estado', DG, i.cambiarEstado);
  inventario.patch('/:id/visibilidad', DGA, i.cambiarVisibilidad);
  inventario.patch('/:id/precios', DG, validarAlcanceSucursal, i.actualizarPrecios);
  inventario.get('/:id/historial-precios', DG, i.historialPrecios);

  // ── Calzado (forma del frontend; mismos casos de uso, permisos y sanitización que /inventario) ──
  const z = new CalzadoControlador(casos.inventario);
  const calzado = Router();
  calzado.use(autenticar);
  calzado.get('/', TODOS, validarAlcanceSucursal, z.listar);
  calzado.post('/', DGA, z.crear);
  calzado.get('/clave', TODOS, validarAlcanceSucursal, z.porClave);
  calzado.get('/:id', TODOS, validarAlcanceSucursal, z.obtener);
  calzado.patch('/:id', DGA, z.actualizar);
  calzado.post('/:id/precios', DG, validarAlcanceSucursal, z.registrarPrecio);

  // ── Existencias: el stock de todas las tiendas ya es visible en el desglose de /inventario. ──
  const x = new ExistenciasControlador(casos.inventario);
  const existencias = Router();
  existencias.use(autenticar, TODOS);
  existencias.get('/', x.listar);
  existencias.get('/:sucursal_id/:calzado_id', x.obtener);

  // ── Bitácora de precios (?calzado_id= obligatorio) ──
  const historialPrecios = Router();
  historialPrecios.get('/', autenticar, DG, z.historial);

  return { sucursales, empleados, clientes, inventario, calzado, existencias, historialPrecios };
}
