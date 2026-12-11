/** Variables de entorno de Vite con valores por defecto seguros. */

const env = import.meta.env;

const numeroEnv = (valor: string | undefined, porDefecto: number) => {
  const n = Number(valor);
  return Number.isFinite(n) && n >= 0 ? n : porDefecto;
};

export const configuracion = {
  /** Por defecto se usan mocks; solo `VITE_USE_MOCKS=false` activa la API real. */
  usarMocks: env.VITE_USE_MOCKS !== 'false',
  apiBaseUrl: env.VITE_API_BASE_URL ?? 'http://localhost:3000/api',
  intervaloSincronizacionMs: numeroEnv(env.VITE_SYNC_INTERVAL_MS, 30_000),
  /** Tiempo máximo de espera por petición antes de considerar caída la red (y usar la cola offline). */
  timeoutApiMs: Math.max(1_000, numeroEnv(env.VITE_API_TIMEOUT_MS, 8_000)),
  latenciaMockMs: numeroEnv(env.VITE_MOCK_LATENCIA_MS, 250),
} as const;
