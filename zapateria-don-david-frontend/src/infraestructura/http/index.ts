/**
 * Conexión con la API REST real (Node.js + Express + PostgreSQL) · agente 12-integrador_api.
 *
 * Devuelve el mismo objeto `Repositorios` que los mocks: ninguna pantalla ni caso de uso cambia.
 * El contenedor (`../contenedor.ts`) decide con `VITE_USE_MOCKS` cuál se usa.
 */
import type { Id, Repositorios, RepositorioSincronizacion } from '@/dominio';
import { CacheLectura, SincronizacionConAjustes } from './cacheLocal';
import { HttpClient } from './HttpClient';
import {
  ApartadosHttp,
  AutenticacionHttp,
  CajaHttp,
  CalzadoHttp,
  CatalogoPublicoHttp,
  ClientesHttp,
  EmpleadosHttp,
  InformesHttp,
  MovimientosHttp,
  PreciosHttp,
  SucursalesHttp,
  TraspasosHttp,
  VentasHttp,
} from './repositorios';

export interface ConfiguracionHttp {
  apiBaseUrl: string;
  intervaloSincronizacionMs: number;
  timeoutMs: number;
  fetch?: typeof fetch;
}

/** Control de la sesión HTTP que la presentación usa a través del contenedor. */
export interface ControlSesionApi {
  /** Sucursal enviada en `X-Sucursal-Activa` (`null` = consolidado del Dueño). */
  establecerSucursalActiva(sucursalId: Id | null): void;
  /** Aviso cuando el servidor responde 401 a una petición con sesión. */
  alExpirarSesion(oyente: () => void): () => void;
}

export interface ConexionHttp {
  repositorios: Repositorios;
  control: ControlSesionApi;
}

export function crearRepositoriosHttp(config: ConfiguracionHttp, sincronizacionLocal: RepositorioSincronizacion): ConexionHttp {
  const http = new HttpClient({ apiBaseUrl: config.apiBaseUrl, timeoutMs: config.timeoutMs, fetch: config.fetch });
  const sincronizacion = new SincronizacionConAjustes(sincronizacionLocal);
  const d = { http, cache: new CacheLectura(sincronizacion), sincronizacion };

  return {
    repositorios: {
      autenticacion: new AutenticacionHttp(d),
      sucursales: new SucursalesHttp(d),
      empleados: new EmpleadosHttp(d),
      clientes: new ClientesHttp(d),
      calzado: new CalzadoHttp(d),
      precios: new PreciosHttp(d),
      ventas: new VentasHttp(d),
      apartados: new ApartadosHttp(d),
      movimientos: new MovimientosHttp(d),
      traspasos: new TraspasosHttp(d),
      caja: new CajaHttp(d),
      informes: new InformesHttp(d),
      catalogoPublico: new CatalogoPublicoHttp(d),
      sincronizacion,
    },
    control: {
      establecerSucursalActiva: (sucursalId) => http.establecerSucursalActiva(sucursalId),
      alExpirarSesion: (oyente) => http.alExpirarSesion(oyente),
    },
  };
}

export { HttpClient } from './HttpClient';
export { CacheLectura, SincronizacionConAjustes } from './cacheLocal';
