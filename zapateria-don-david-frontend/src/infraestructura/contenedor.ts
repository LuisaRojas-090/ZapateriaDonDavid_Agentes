/**
 * Contenedor único de inyección de dependencias.
 *
 * Es el ÚNICO lugar donde se decide si la aplicación usa datos simulados o la API real:
 *   VITE_USE_MOCKS=true  (o sin definir) → src/infraestructura/mocks
 *   VITE_USE_MOCKS=false                 → src/infraestructura/http (agente 12-integrador_api)
 *
 * La presentación solo importa desde aquí: `casosUso`, `modoDatos`, `servicioSincronizacion`
 * (cola offline e indicador de conexión) y `sesionApi` (sucursal activa y aviso de sesión expirada).
 */
import { crearCasosUso, type CasosUso } from '@/aplicacion';
import type { Repositorios } from '@/dominio';
import { RepositorioSincronizacionLocal } from './almacenamientoLocal/RepositorioSincronizacionLocal';
import { configuracion } from './configuracion';
import { crearRepositoriosHttp, type ControlSesionApi } from './http';
import { CLAVE_SIMULAR_SIN_CONEXION, crearRepositoriosMock } from './mocks';
import { OfflineSyncService } from './sincronizacion/OfflineSyncService';

function conexionSimulada(): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  try {
    return localStorage.getItem(CLAVE_SIMULAR_SIN_CONEXION) !== '1';
  } catch {
    return true;
  }
}

/** En mocks no hay sesión HTTP que controlar. */
const SESION_SIN_API: ControlSesionApi = {
  establecerSucursalActiva: () => undefined,
  alExpirarSesion: () => () => undefined,
};

function crearRepositorios(): { repositorios: Repositorios; control: ControlSesionApi } {
  if (configuracion.usarMocks) {
    return {
      repositorios: crearRepositoriosMock(new RepositorioSincronizacionLocal(conexionSimulada), configuracion.latenciaMockMs),
      control: SESION_SIN_API,
    };
  }
  return crearRepositoriosHttp(
    {
      apiBaseUrl: configuracion.apiBaseUrl,
      intervaloSincronizacionMs: configuracion.intervaloSincronizacionMs,
      timeoutMs: configuracion.timeoutApiMs,
    },
    new RepositorioSincronizacionLocal(),
  );
}

const conexion = crearRepositorios();

export const modoDatos: 'mocks' | 'api' = configuracion.usarMocks ? 'mocks' : 'api';

export const repositorios: Repositorios = conexion.repositorios;

export const casosUso: CasosUso = crearCasosUso(repositorios);

export const intervaloSincronizacionMs = configuracion.intervaloSincronizacionMs;

/** Cola offline + sincronización automática; la consume el `IndicadorConexion` de la barra superior. */
export const servicioSincronizacion = new OfflineSyncService(casosUso, repositorios.sincronizacion, configuracion.intervaloSincronizacionMs);

/** Control de la sesión HTTP (sin efecto con mocks). */
export const sesionApi: ControlSesionApi = conexion.control;
