/**
 * Enrutador central de la API (agente 09). Se monta en `/api` desde `aplicacion.ts`.
 *
 * Cada prefijo corresponde a un territorio de la Fase 3 y todas sus rutas están declaradas
 * en `CONTRATO_REST` (dominio/contrato/contrato_rest.ts), que es la referencia de QA y del
 * integrador del frontend.
 *
 *   /publico               09  público, con rate limiting
 *   /salud                 09  público (healthcheck del servidor y PostgreSQL)
 *   /auth                  04
 *   /sucursales            05
 *   /empleados             05
 *   /clientes              05
 *   /inventario            05
 *   /calzado               05  (forma del frontend sobre los casos de uso de inventario)
 *   /existencias           05
 *   /historial-precios     05
 *   /ventas                06
 *   /devoluciones          06  (forma del frontend sobre la devolución total de ventas)
 *   /apartados             06
 *   /abonos                06
 *   /sincronizacion        06  (+ movimientos offline del 07)
 *   /movimientos-almacen   07
 *   /traspasos             07
 *   /caja                  08
 *   /cortes-caja           08  (forma del frontend sobre el corte de caja)
 *   /informes              08
 *
 * Pendiente: `/dashboard/resumen` (agente 08) aún no tiene caso de uso ni controlador; el
 * repositorio ya expone `resumenDashboard`. Hasta entonces responde el 404 global.
 */
import { Router } from 'express';
import type { CasosUso } from '../../contenedor.js';
import { AuthControlador } from '../controladores/AuthControlador.js';
import { adaptadorFormaPago } from '../middlewares/adaptadorFormaPago.js';
import { autorizarRoles } from '../middlewares/autorizarRoles.js';
import { verificarAutenticacion } from '../middlewares/verificarAutenticacion.js';
import { crearRutasAuth } from './auth.js';
import { crearRutasCatalogos } from './catalogos.js';
import { crearRutasLogistica } from './logistica.js';
import { crearRutasPos } from './pos.js';
import { crearRutaSalud, crearRutasPublico } from './publico.js';
import { crearRutasReportes } from './reportes.js';

export function crearAppRouter(casos: Readonly<CasosUso>): Router {
  const autenticar = verificarAutenticacion(casos.autenticacion.verificarSesion);

  const catalogos = crearRutasCatalogos(casos.catalogos, autenticar);
  const pos = crearRutasPos(casos.pos, autenticar);
  const logistica = crearRutasLogistica(casos.logistica, autenticar);
  const reportes = crearRutasReportes(casos.reportes, autenticar);

  const router = Router();

  // `forma_pago` del frontend ⇄ `metodo_pago` del backend en cuerpos y respuestas.
  router.use(adaptadorFormaPago);

  // ── Públicas ──
  router.use('/publico', crearRutasPublico(casos.publico));
  router.use('/salud', crearRutaSalud(casos.publico));

  // ── Autenticación ──
  router.use('/auth', crearRutasAuth(casos.autenticacion));

  // ── Catálogos maestros ──
  router.use('/sucursales', catalogos.sucursales);
  // Alta de empleados desde el frontend: mismo caso de uso que POST /auth/registro (solo DUENO).
  router.post('/empleados', autenticar, autorizarRoles('DUENO'), new AuthControlador(casos.autenticacion).registrarEmpleado);
  router.use('/empleados', catalogos.empleados);
  router.use('/clientes', catalogos.clientes);
  router.use('/inventario', catalogos.inventario);
  router.use('/calzado', catalogos.calzado);
  router.use('/existencias', catalogos.existencias);
  router.use('/historial-precios', catalogos.historialPrecios);

  // ── Punto de venta, apartados y cola offline ──
  router.use('/ventas', pos.ventas);
  router.use('/devoluciones', pos.devoluciones);
  router.use('/apartados', pos.apartados);
  router.use('/abonos', pos.abonos);
  router.use('/sincronizacion', pos.sincronizacion);

  // ── Logística ──
  router.use('/movimientos-almacen', logistica.movimientosAlmacen);
  router.use('/traspasos', logistica.traspasos);

  // ── Caja e informes ──
  router.use('/caja', reportes.caja);
  router.use('/cortes-caja', reportes.cortesCaja);
  router.use('/informes', reportes.informes);

  return router;
}
