/**
 * Punto de entrada del servidor HTTP (agente 09).
 *
 * Variables de entorno (además de las de BD y JWT que leen sus módulos):
 *   PORT              Puerto HTTP (por omisión 3000, el que espera el frontend).
 *   CORS_ORIGIN       Orígenes permitidos separados por comas (desarrollo: Vite en :5173).
 *                     `CORS_ORIGENES` se acepta como alias heredado.
 *   TRUST_PROXY       `true`, número de saltos o lista de IPs del proxy inverso.
 *   WHATSAPP_TIENDA   WhatsApp general (12–13 dígitos) para el detalle del catálogo público.
 *   LIMITE_CUERPO_JSON  Tamaño máximo del cuerpo JSON (por omisión 1mb).
 *
 * Apagado ordenado con SIGINT / SIGTERM: deja de aceptar conexiones y cierra el pool.
 */
import 'dotenv/config';
import type { Server } from 'node:http';
import { FORMATOS } from './dominio/index.js';
import { crearContenedorPg } from './contenedor.js';
import { cerrarPool } from './infraestructura/bd/conexion.js';
import { crearAplicacion, opcionesAplicacionDesdeEntorno } from './interfaz_http/aplicacion.js';

const PUERTO_POR_DEFECTO = 3000;
const ESPERA_APAGADO_MS = 10_000;

function leerPuerto(): number {
  const texto = process.env['PORT']?.trim();
  if (!texto) return PUERTO_POR_DEFECTO;
  const puerto = Number(texto);
  if (!Number.isInteger(puerto) || puerto < 1 || puerto > 65_535) {
    throw new Error('La variable de entorno PORT debe ser un entero entre 1 y 65535.');
  }
  return puerto;
}

function leerWhatsappTienda(): string | null {
  const texto = process.env['WHATSAPP_TIENDA']?.trim();
  if (!texto) return null;
  if (!FORMATOS.whatsapp.test(texto)) {
    throw new Error('WHATSAPP_TIENDA debe tener 12 o 13 dígitos sin "+" (p. ej. 5215512345678).');
  }
  return texto;
}

function registrarApagado(servidor: Server): void {
  let apagando = false;
  const apagar = (senal: NodeJS.Signals): void => {
    if (apagando) return;
    apagando = true;
    console.log(`[servidor] ${senal} recibido: cerrando conexiones…`);
    const forzar = setTimeout(() => {
      console.error('[servidor] El apagado tardó demasiado; se fuerza la salida.');
      process.exit(1);
    }, ESPERA_APAGADO_MS);
    forzar.unref();

    servidor.close(() => {
      cerrarPool()
        .catch((error: unknown) => console.error('[servidor] Error al cerrar el pool de PostgreSQL:', error))
        .finally(() => process.exit(0));
    });
    servidor.closeIdleConnections();
  };
  process.on('SIGINT', apagar);
  process.on('SIGTERM', apagar);
}

function iniciar(): void {
  const puerto = leerPuerto();
  const contenedor = crearContenedorPg({ whatsappTienda: leerWhatsappTienda() });
  const opciones = opcionesAplicacionDesdeEntorno();
  if (opciones.origenesCors.length === 0) {
    console.warn('[servidor] CORS_ORIGIN está vacío: ningún origen de navegador externo podrá usar la API.');
  }

  const app = crearAplicacion(contenedor, opciones);
  const servidor = app.listen(puerto, () => {
    console.log(`[servidor] API de Zapatería Don David escuchando en http://localhost:${puerto}/api`);
  });
  servidor.on('error', (error) => {
    console.error('[servidor] No se pudo iniciar el servidor HTTP:', error);
    process.exit(1);
  });
  registrarApagado(servidor);
}

try {
  iniciar();
} catch (error) {
  console.error('[servidor] Configuración inválida:', error instanceof Error ? error.message : error);
  process.exit(1);
}
