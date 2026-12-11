/**
 * Routers de movimientos de almacén y traspasos (agente 07), según `CONTRATO_REST`.
 *
 * Montaje (agente 09):
 *   const casosLogistica = crearCasosUsoLogistica(depsLogistica);
 *   const rutasLogistica = crearRutasLogistica(casosLogistica, autenticar);
 *   app.use('/api/movimientos-almacen', rutasLogistica.movimientosAlmacen);
 *   app.use('/api/traspasos', rutasLogistica.traspasos);
 *   // y la cola offline: crearCasosUsoPos(depsPos, casosLogistica.movimientosOffline)
 *
 * Capas de defensa: `autorizarRoles` (403 por rol; el Almacenista recibe 403 en
 * autorizar/rechazar) → alcance de sucursal → caso de uso (`asegurarPermiso` y, en
 * traspasos, la regla "el Gerente solo resuelve los de su sucursal origen").
 */
import { Router, type RequestHandler } from 'express';
import type { CasosUsoLogistica } from '../../aplicacion/casos-uso/logistica/index.js';
import { MovimientosAlmacenControlador, TraspasosControlador } from '../controladores/LogisticaControladores.js';
import { autorizarRoles } from '../middlewares/autorizarRoles.js';
import { validarAlcanceSucursal, validarAlcanceSucursalEn } from '../middlewares/validarAlcanceSucursal.js';

export interface RutasLogistica {
  movimientosAlmacen: Router;
  traspasos: Router;
}

export function crearRutasLogistica(casos: CasosUsoLogistica, autenticar: RequestHandler): RutasLogistica {
  const DG = autorizarRoles('DUENO', 'GERENTE');
  const DGA = autorizarRoles('DUENO', 'GERENTE', 'ALMACENISTA');

  // ── Movimientos: siempre sobre una sola sucursal (?sucursal_id= o cuerpo.sucursal_id). ──
  const m = new MovimientosAlmacenControlador(casos.movimientos);
  const movimientosAlmacen = Router();
  movimientosAlmacen.use(autenticar, DGA, validarAlcanceSucursal);
  movimientosAlmacen.get('/', m.listar);
  movimientosAlmacen.post('/', m.registrar);

  // ── Traspasos: origen ≠ destino, así que el cuerpo no se revisa aquí (regla propia en el
  //    caso de uso); solo el filtro ?sucursal_id= del listado. ──
  const t = new TraspasosControlador(casos.traspasos);
  const alcanceSoloConsulta = validarAlcanceSucursalEn({ parametros: [], cuerpo: [] });
  const traspasos = Router();
  traspasos.use(autenticar);
  traspasos.get('/', DGA, alcanceSoloConsulta, t.listar);
  traspasos.post('/', DGA, alcanceSoloConsulta, t.solicitar);
  traspasos.get('/:id', DGA, t.obtener);
  traspasos.patch('/:id/resolucion', DG, t.resolver);
  traspasos.patch('/:id/autorizar', DG, t.autorizar);
  traspasos.patch('/:id/rechazar', DG, t.rechazar);

  return { movimientosAlmacen, traspasos };
}
