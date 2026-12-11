/**
 * `npm run healthcheck`: sonda para Docker HEALTHCHECK, systemd, PM2 o un balanceador.
 *
 * Consulta `GET /api/salud` del servidor en ejecución y termina con:
 *   0  si responde 200 (API viva y PostgreSQL conectado);
 *   1  si responde otro estado (503 = sin base de datos), no responde o excede el tiempo.
 *
 * Variables de entorno:
 *   HEALTHCHECK_URL         URL completa a sondear (por omisión http://127.0.0.1:${PORT}/api/salud).
 *   PORT                    Puerto del servidor (por omisión 3000), igual que `servidor.ts`.
 *   HEALTHCHECK_TIMEOUT_MS  Tiempo máximo de espera (por omisión 5000).
 *
 * No abre conexiones a PostgreSQL por sí mismo: verifica el proceso real que atiende tráfico.
 */
import 'dotenv/config';

const TIEMPO_POR_DEFECTO_MS = 5_000;

function urlSalud(): string {
  const explicita = process.env['HEALTHCHECK_URL']?.trim();
  if (explicita) return explicita;
  const puerto = process.env['PORT']?.trim() || '3000';
  return `http://127.0.0.1:${puerto}/api/salud`;
}

function tiempoMaximo(): number {
  const texto = process.env['HEALTHCHECK_TIMEOUT_MS']?.trim();
  const valor = texto ? Number(texto) : TIEMPO_POR_DEFECTO_MS;
  return Number.isInteger(valor) && valor > 0 ? valor : TIEMPO_POR_DEFECTO_MS;
}

async function sondear(): Promise<number> {
  const url = urlSalud();
  try {
    const respuesta = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(tiempoMaximo()),
    });
    const cuerpo = await respuesta.text();
    if (respuesta.status === 200) {
      console.log(`[healthcheck] OK ${url} → ${cuerpo}`);
      return 0;
    }
    console.error(`[healthcheck] FALLA ${url} → HTTP ${respuesta.status} ${cuerpo}`);
    return 1;
  } catch (error) {
    console.error(`[healthcheck] FALLA ${url} → ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
}

process.exitCode = await sondear();
