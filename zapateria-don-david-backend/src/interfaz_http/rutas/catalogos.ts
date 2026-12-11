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
  ClientesControlador,
  EmpleadosControlador,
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
}

export function crearRutasCatalogos(casos: CasosUsoCatalogos, autenticar: RequestHandler): RutasCatalogos {
  const D = autorizarRoles('DUENO');
  const DG = autorizarRoles('DUENO', 'GERENTE');
  const DGV = autorizarRoles('DUENO', 'GERENTE', 'VENDEDOR');
  const DGA = autorizarRoles('DUENO', 'GERENTE', 'ALMACENISTA');
  const TODOS = autorizarRoles('DUENO', 'GERENTE', 'VENDEDOR', 'ALMACENISTA');
  const alcanceEnId = validarAlcanceSucursalEn({ parametros: ['id'] });

  // ── Sucursales ──
  const s = new SucursalesControlador(casos.sucursales);
  const sucursales = Router();
  sucursales.use(autenticar);
  sucursales.get('/', DG, s.listar);
  sucursales.post('/', D, s.crear);
  sucursales.get('/:id', DG, alcanceEnId, s.obtener);
  sucursales.put('/:id', D, s.actualizar);
  sucursales.get('/:id/reglas-comerciales', DGV, alcanceEnId, s.obtenerReglas);
  sucursales.put('/:id/reglas-comerciales', DG, alcanceEnId, s.actualizarReglas);

  // ── Empleados ── (el body `sucursal_id` del GERENTE debe ser su sucursal)
  const e = new EmpleadosControlador(casos.empleados);
  const empleados = Router();
  empleados.use(autenticar, DG);
  empleados.get('/', e.listar);
  empleados.get('/:id', e.obtener);
  empleados.put('/:id', validarAlcanceSucursal, e.actualizar);
  empleados.patch('/:id/estado', e.cambiarEstado);

  // ── Clientes ──
  const c = new ClientesControlador(casos.clientes);
  const clientes = Router();
  clientes.use(autenticar, DGV);
  clientes.get('/', c.listar);
  clientes.post('/', c.crear);
  clientes.get('/:id', c.obtener);
  clientes.put('/:id', c.actualizar);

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

  return { sucursales, empleados, clientes, inventario };
}
