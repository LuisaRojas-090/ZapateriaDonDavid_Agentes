import { ErrorNegocio, type Repositorios, type RepositorioSincronizacion } from '@/dominio';

export interface ConfiguracionHttp {
  apiBaseUrl: string;
  intervaloSincronizacionMs: number;
}

/**
 * Punto de conexión con la API REST real (Node.js + Express + PostgreSQL).
 *
 * Pendiente del agente 12-integrador_api: implementar aquí `HttpClient` y un repositorio HTTP
 * por cada contrato de `src/dominio/repositorios`, siguiendo docs/CONTRATOS.md. Debe devolver
 * el mismo objeto `Repositorios`; ninguna pantalla ni caso de uso cambia.
 */
export function crearRepositoriosHttp(config: ConfiguracionHttp, sincronizacion: RepositorioSincronizacion): Repositorios {
  void config;
  void sincronizacion;
  throw new ErrorNegocio(
    'La conexión con la API REST aún no está implementada (agente 12-integrador_api). Usa VITE_USE_MOCKS=true mientras tanto.',
    'API_NO_CONFIGURADA',
  );
}
