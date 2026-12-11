/**
 * Routers de Punto de Venta, apartados y sincronización (agente 06), según `CONTRATO_REST`.
 *
 * Montaje (agente 09):
 *   const rutasPos = crearRutasPos(crearCasosUsoPos(depsPos), autenticar);
 *   app.use('/api/ventas', rutasPos.ventas);
 *   app.use('/api/apartados', rutasPos.apartados);
 *   app.use('/api/sincronizacion', rutasPos.sincronizacion);
 *
 * `validarAlcanceSucursal` fija `req.sucursalActiva` a la sucursal del token para GERENTE y
 * VENDEDOR; el Dueño opera con `X-Sucursal-Activa`. Los casos de uso verifican además que
 * la venta o el apartado tratado pertenezca a esa sucursal.
 */
import { Router, type RequestHandler } from 'express';
import type { CasosUsoPos } from '../../aplicacion/casos-uso/pos/index.js';
import { ApartadosControlador, SincronizacionControlador, VentasControlador } from '../controladores/PosControladores.js';
import { autorizarRoles } from '../middlewares/autorizarRoles.js';
import { validarAlcanceSucursal } from '../middlewares/validarAlcanceSucursal.js';

export interface RutasPos {
  ventas: Router;
  apartados: Router;
  sincronizacion: Router;
}

export function crearRutasPos(casos: CasosUsoPos, autenticar: RequestHandler): RutasPos {
  const DGV = autorizarRoles('DUENO', 'GERENTE', 'VENDEDOR');
  const TODOS = autorizarRoles('DUENO', 'GERENTE', 'VENDEDOR', 'ALMACENISTA');

  const v = new VentasControlador(casos.ventas);
  const ventas = Router();
  ventas.use(autenticar, DGV, validarAlcanceSucursal);
  ventas.post('/', v.registrar);
  ventas.get('/', v.listar);
  ventas.get('/:id', v.obtener);
  ventas.post('/:id/devoluciones', v.devolver);

  const a = new ApartadosControlador(casos.apartados);
  const apartados = Router();
  apartados.use(autenticar, DGV, validarAlcanceSucursal);
  apartados.get('/', a.listar);
  apartados.post('/', a.crear);
  apartados.get('/:id', a.obtener);
  apartados.post('/:id/abonos', a.abonar);
  apartados.patch('/:id/cancelar', a.cancelar);

  // Cada operación del lote exige además el rol de su endpoint en línea.
  const s = new SincronizacionControlador(casos.sincronizacion);
  const sincronizacion = Router();
  sincronizacion.post('/lote', autenticar, TODOS, validarAlcanceSucursal, s.lote);

  return { ventas, apartados, sincronizacion };
}
