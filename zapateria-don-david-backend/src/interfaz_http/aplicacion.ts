/**
 * Construcción de la aplicación Express (agente 09), separada de `servidor.ts` para poder
 * probarla sin abrir un puerto.
 *
 * Orden de middlewares:
 *   1. `trust proxy` (si `TRUST_PROXY` lo indica) → `req.ip` real para el rate limiting.
 *   2. `helmet` → cabeceras de seguridad (API solo JSON).
 *   3. `cors` → orígenes de `CORS_ORIGIN` (por omisión el Vite local en desarrollo).
 *   4. `express.json` → cuerpo JSON con límite de tamaño.
 *   5. `interceptorSanitizacionCostos` → global, ANTES de los routers: elimina costos y
 *      márgenes de cualquier respuesta a roles sin `costos.ver` y a visitantes.
 *   6. `/api` → enrutador central.
 *   7. 404 global y manejador global de errores.
 */
import cors, { type CorsOptions } from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { CABECERA_SUCURSAL_ACTIVA } from '../dominio/index.js';
import type { Contenedor } from '../contenedor.js';
import { CABECERA_EXPIRACION_SESION } from './middlewares/contexto_peticion.js';
import { interceptorSanitizacionCostos } from './middlewares/interceptorSanitizacionCostos.js';
import { manejadorErrores, rutaNoEncontrada } from './middlewares/manejadorErrores.js';
import { crearAppRouter } from './rutas/appRouter.js';

export interface OpcionesAplicacion {
  /** Orígenes permitidos por CORS. Lista vacía = ningún origen cruzado. */
  origenesCors: readonly string[];
  /** Valor de `trust proxy` de Express (`false` si la API se expone directamente). */
  trustProxy: boolean | number | string;
  /** Tamaño máximo del cuerpo JSON (el lote offline es el más grande). */
  limiteCuerpo: string;
}

const ORIGENES_DESARROLLO = ['http://localhost:5173', 'http://127.0.0.1:5173'];

/** Lee la configuración HTTP de las variables de entorno. */
export function opcionesAplicacionDesdeEntorno(): OpcionesAplicacion {
  const produccion = process.env['NODE_ENV'] === 'production';
  // `CORS_ORIGIN` es el nombre oficial; `CORS_ORIGENES` se acepta por compatibilidad.
  const textoOrigenes = (process.env['CORS_ORIGIN'] ?? process.env['CORS_ORIGENES'])?.trim();
  const origenesCors = textoOrigenes
    ? textoOrigenes.split(',').map((origen) => origen.trim()).filter((origen) => origen !== '')
    : produccion
      ? []
      : ORIGENES_DESARROLLO;

  const textoProxy = process.env['TRUST_PROXY']?.trim();
  let trustProxy: boolean | number | string = false;
  if (textoProxy === 'true') trustProxy = true;
  else if (textoProxy && /^\d+$/.test(textoProxy)) trustProxy = Number(textoProxy);
  else if (textoProxy && textoProxy !== 'false') trustProxy = textoProxy;

  return { origenesCors, trustProxy, limiteCuerpo: process.env['LIMITE_CUERPO_JSON']?.trim() || '1mb' };
}

function opcionesCors(origenes: readonly string[]): CorsOptions {
  const permitidos = new Set(origenes);
  return {
    // Peticiones sin `Origin` (curl, healthchecks, mismo origen) no son de navegador cruzado.
    origin: (origen, listo) => listo(null, origen === undefined || permitidos.has(origen)),
    // El frontend usa `credentials: 'include'`: sin esto el navegador descarta la respuesta.
    // Es seguro porque `origin` refleja solo orígenes de la lista blanca (nunca `*`).
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Authorization', 'Content-Type', CABECERA_SUCURSAL_ACTIVA],
    exposedHeaders: [CABECERA_EXPIRACION_SESION, 'Retry-After', 'RateLimit-Limit', 'RateLimit-Remaining', 'RateLimit-Reset'],
    maxAge: 600,
  };
}

export function crearAplicacion(contenedor: Contenedor, opciones: OpcionesAplicacion): Express {
  const app = express();

  app.set('trust proxy', opciones.trustProxy);
  app.disable('x-powered-by');

  app.use(helmet());
  app.use(cors(opcionesCors(opciones.origenesCors)));
  app.use(express.json({ limit: opciones.limiteCuerpo }));
  app.use(interceptorSanitizacionCostos);

  app.use('/api', crearAppRouter(contenedor.casosUso));

  app.use(rutaNoEncontrada);
  app.use(manejadorErrores);
  return app;
}
