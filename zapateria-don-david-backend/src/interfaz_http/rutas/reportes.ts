/**
 * Routers del corte de caja y los informes tabulares (agente 08), según `CONTRATO_REST`.
 *
 * Montaje (agente 09):
 *   const casosReportes = crearCasosUsoReportes({ reportes, uuid, reloj, transacciones });
 *   const rutasReportes = crearRutasReportes(casosReportes, autenticar);
 *   app.use('/api/caja', rutasReportes.caja);
 *   app.use('/api/informes', rutasReportes.informes);
 *
 * Capas de defensa: `autorizarRoles('DUENO', 'GERENTE')` (403 para Vendedor y Almacenista)
 * → `validarAlcanceSucursal` (403 si un Gerente nombra otra sucursal en ?sucursal_id= o en
 * el cuerpo) → caso de uso (`asegurarPermiso` y alcance de la consulta).
 */
import { Router, type RequestHandler } from 'express';
import type { CasosUsoReportes } from '../../aplicacion/casos-uso/reportes/index.js';
import {
  CajaControlador,
  CortesCajaControlador,
  InformeTabularControlador,
  InformesControlador,
} from '../controladores/ReportesControladores.js';
import { autorizarRoles } from '../middlewares/autorizarRoles.js';
import { validarAlcanceSucursal } from '../middlewares/validarAlcanceSucursal.js';

export interface RutasReportes {
  caja: Router;
  informes: Router;
  /** `/api/cortes-caja` */
  cortesCaja: Router;
}

export function crearRutasReportes(casos: CasosUsoReportes, autenticar: RequestHandler): RutasReportes {
  const DG = autorizarRoles('DUENO', 'GERENTE');

  const c = new CajaControlador(casos.caja);
  const caja = Router();
  caja.use(autenticar, DG, validarAlcanceSucursal);
  caja.get('/corte', c.consultar);
  caja.post('/corte/cerrar', c.cerrar);

  const i = new InformesControlador(casos.informes);
  const informes = Router();
  informes.use(autenticar, DG, validarAlcanceSucursal);
  informes.get('/', new InformeTabularControlador(casos.informes).generar);
  informes.get('/ventas-periodo', i.ventasPeriodo);
  informes.get('/ventas-vendedor', i.ventasVendedor);
  informes.get('/ventas-producto', i.ventasProducto);
  informes.get('/rotacion-inventario', i.rotacionInventario);

  // `/api/cortes-caja`: cortes con la forma de la entidad `CorteCaja` del frontend.
  const k = new CortesCajaControlador(casos.caja);
  const cortesCaja = Router();
  cortesCaja.use(autenticar, DG);
  cortesCaja.get('/', validarAlcanceSucursal, k.listar);
  cortesCaja.post('/', validarAlcanceSucursal, k.cerrar);
  cortesCaja.get('/:sucursal_id/:fecha', validarAlcanceSucursal, k.obtener);

  return { caja, informes, cortesCaja };
}
