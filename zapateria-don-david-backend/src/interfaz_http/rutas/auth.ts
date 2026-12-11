/**
 * Router de `/api/auth/*` (agente 04, ensamblado por el agente 09) según `CONTRATO_REST`.
 *
 * Las rutas públicas de credenciales llevan un limitador por IP contra fuerza bruta. El de
 * login es holgado porque los empleados de una misma tienda suelen compartir IP pública.
 */
import { Router } from 'express';
import type { CasosUsoAutenticacion } from '../../aplicacion/casos-uso/autenticacion/index.js';
import { AuthControlador } from '../controladores/AuthControlador.js';
import { autorizarRoles } from '../middlewares/autorizarRoles.js';
import { limitadorSolicitudes } from '../middlewares/limitadorSolicitudes.js';
import { autenticacionOpcional, verificarAutenticacion } from '../middlewares/verificarAutenticacion.js';

const QUINCE_MINUTOS = 15 * 60 * 1000;

export function crearRutasAuth(casos: CasosUsoAutenticacion): Router {
  const c = new AuthControlador(casos);
  const autenticar = verificarAutenticacion(casos.verificarSesion);

  const limiteLogin = limitadorSolicitudes({
    nombre: 'auth-login',
    ventanaMs: QUINCE_MINUTOS,
    maximo: 30,
    mensaje: 'Demasiados intentos de inicio de sesión. Espera unos minutos e inténtalo de nuevo.',
  });
  const limiteRecuperacion = limitadorSolicitudes({
    nombre: 'auth-recuperacion',
    ventanaMs: QUINCE_MINUTOS,
    maximo: 10,
    mensaje: 'Demasiados intentos de recuperación. Espera unos minutos e inténtalo de nuevo.',
  });

  const router = Router();
  router.post('/login', limiteLogin, c.iniciarSesion);
  router.post('/recuperar', limiteRecuperacion, autenticacionOpcional(casos.verificarSesion), c.solicitarRecuperacion);
  router.post('/restablecer', limiteRecuperacion, c.restablecerContrasena);
  router.get('/perfil', autenticar, c.perfil);
  router.get('/sesion', autenticar, c.sesion);
  router.post('/logout', autenticar, c.cerrarSesion);
  router.post('/registro', autenticar, autorizarRoles('DUENO'), c.registrarEmpleado);
  return router;
}
