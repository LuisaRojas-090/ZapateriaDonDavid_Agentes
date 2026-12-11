/**
 * Controlador HTTP de `/api/auth/*` (agente 04). Sin SQL ni reglas de negocio: traduce la
 * petición al caso de uso y envuelve el resultado en `{ exito: true, datos }`. Los errores
 * se propagan (Express 5 reenvía las promesas rechazadas a `next`) y los traduce el
 * manejador global del agente 09.
 *
 * Montaje esperado (agente 09, `src/interfaz_http/rutas/`):
 *
 *   const autenticar = verificarAutenticacion(casos.verificarSesion);
 *   router.post('/login',       c.iniciarSesion);
 *   router.post('/recuperar',   autenticacionOpcional(casos.verificarSesion), c.solicitarRecuperacion);
 *   router.post('/restablecer', c.restablecerContrasena);
 *   router.get ('/perfil',      autenticar, c.perfil);
 *   router.get ('/sesion',      autenticar, c.sesion);
 *   router.post('/logout',      autenticar, c.cerrarSesion);
 *   router.post('/registro',    autenticar, autorizarRoles('DUENO'), c.registrarEmpleado);
 *
 * Además, `app.use(interceptorSanitizacionCostos)` de forma global.
 */
import type { RequestHandler, Response } from 'express';
import type { RespuestaExito } from '../../dominio/index.js';
import type { CasosUsoAutenticacion } from '../../aplicacion/casos-uso/autenticacion/index.js';
import { usuarioDe } from '../middlewares/contexto_peticion.js';

function responder<T>(res: Response, estado: 200 | 201, datos: T): void {
  const cuerpo: RespuestaExito<T> = { exito: true, datos };
  res.status(estado).json(cuerpo);
}

export class AuthControlador {
  constructor(private readonly casos: CasosUsoAutenticacion) {}

  /** POST /api/auth/login (público). Las respuestas con token no se guardan en caché. */
  iniciarSesion: RequestHandler = async (req, res) => {
    const resultado = await this.casos.iniciarSesion.ejecutar(req.body);
    res.setHeader('Cache-Control', 'no-store');
    responder(res, 200, resultado);
  };

  /** POST /api/auth/logout. */
  cerrarSesion: RequestHandler = async (req, res) => {
    responder(res, 200, await this.casos.cerrarSesion.ejecutar(usuarioDe(req)));
  };

  /** GET /api/auth/perfil. */
  perfil: RequestHandler = async (req, res) => {
    const usuario = usuarioDe(req);
    const perfil = await this.casos.consultarPerfil.ejecutar({ ...usuario, expira_en: usuario.sesion_expira_en });
    res.setHeader('Cache-Control', 'no-store');
    responder(res, 200, perfil);
  };

  /**
   * GET /api/auth/sesion: sesión activa con la misma forma que `login` (perfil + token), para
   * que el frontend restaure la sesión al recargar. Sin sesión válida, `verificarAutenticacion`
   * responde 401 antes de llegar aquí. El token devuelto es el mismo que envió el cliente.
   */
  sesion: RequestHandler = async (req, res) => {
    const usuario = usuarioDe(req);
    const perfil = await this.casos.consultarPerfil.ejecutar({ ...usuario, expira_en: usuario.sesion_expira_en });
    const token = /^Bearer\s+(\S+)$/i.exec(req.get('authorization')?.trim() ?? '')?.[1];
    res.setHeader('Cache-Control', 'no-store');
    responder(res, 200, { ...(token ? { token, tipo_token: 'Bearer' as const } : {}), ...perfil });
  };

  /** POST /api/auth/registro (solo DUENO) → 201. */
  registrarEmpleado: RequestHandler = async (req, res) => {
    responder(res, 201, await this.casos.registrarEmpleado.ejecutar(usuarioDe(req), req.body));
  };

  /** POST /api/auth/recuperar (público; DUENO/GERENTE con sesión obtienen el código). */
  solicitarRecuperacion: RequestHandler = async (req, res) => {
    const resultado = await this.casos.solicitarRecuperacion.ejecutar(req.body, req.usuario ?? null);
    res.setHeader('Cache-Control', 'no-store');
    responder(res, 200, resultado);
  };

  /** POST /api/auth/restablecer (público, con el código entregado en persona). */
  restablecerContrasena: RequestHandler = async (req, res) => {
    responder(res, 200, await this.casos.restablecerContrasena.ejecutar(req.body));
  };
}
