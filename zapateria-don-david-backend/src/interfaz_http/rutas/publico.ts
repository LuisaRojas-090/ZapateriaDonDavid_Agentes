/**
 * Router de `/api/publico/*` (agente 09): solo lectura y sin token JWT.
 *
 * - Limitador general por IP contra scraping masivo del catálogo.
 * - Limitador estricto para la consulta de apartados (evita adivinar folio + teléfono).
 * - Solo `GET`: cualquier otro método cae en el 404 global.
 */
import { Router } from 'express';
import type { CasosUsoPublico } from '../../aplicacion/casos-uso/publico/index.js';
import { PublicoControlador } from '../controladores/PublicoControlador.js';
import { limitadorSolicitudes } from '../middlewares/limitadorSolicitudes.js';

const UN_MINUTO = 60 * 1000;
const QUINCE_MINUTOS = 15 * UN_MINUTO;

export function crearRutasPublico(casos: CasosUsoPublico): Router {
  const c = new PublicoControlador(casos.consultas);

  const limiteGeneral = limitadorSolicitudes({ nombre: 'publico', ventanaMs: UN_MINUTO, maximo: 120 });
  const limiteConsultaApartado = limitadorSolicitudes({
    nombre: 'publico-apartados',
    ventanaMs: QUINCE_MINUTOS,
    maximo: 20,
    mensaje: 'Hiciste demasiadas consultas de apartado. Espera unos minutos e inténtalo de nuevo.',
  });

  const router = Router();
  router.use(limiteGeneral);
  router.get('/catalogo', c.catalogo);
  router.get('/catalogo/opciones', c.opciones);
  router.get('/catalogo/:id', c.producto);
  router.get('/apartados/consulta', limiteConsultaApartado, c.consultarApartado);
  // Ruta que usa el frontend (?folio=&telefono=), con el mismo limitador estricto.
  router.get('/apartados', limiteConsultaApartado, c.consultarApartado);
  router.get('/sucursales', c.sucursales);
  return router;
}

/** Controlador de `/api/salud` (fuera de `/api/publico` y sin limitador). */
export function crearRutaSalud(casos: CasosUsoPublico): Router {
  const c = new PublicoControlador(casos.consultas);
  const router = Router();
  router.get('/', c.salud);
  return router;
}
