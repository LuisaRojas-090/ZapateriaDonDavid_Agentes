/**
 * Contenedor único de inyección de dependencias.
 *
 * Es el ÚNICO lugar donde se decide si la aplicación usa datos simulados o la API real:
 *   VITE_USE_MOCKS=true  (o sin definir) → src/infraestructura/mocks
 *   VITE_USE_MOCKS=false                 → src/infraestructura/http (agente 12-integrador_api)
 *
 * La presentación solo importa `casosUso` (y, si lo necesita, `modoDatos`) desde aquí.
 */
import { crearCasosUso, type CasosUso } from '@/aplicacion';
import type { Repositorios } from '@/dominio';
import { RepositorioSincronizacionLocal } from './almacenamientoLocal/RepositorioSincronizacionLocal';
import { configuracion } from './configuracion';
import { crearRepositoriosHttp } from './http';
import { CLAVE_SIMULAR_SIN_CONEXION, crearRepositoriosMock } from './mocks';

function conexionSimulada(): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  try {
    return localStorage.getItem(CLAVE_SIMULAR_SIN_CONEXION) !== '1';
  } catch {
    return true;
  }
}

function crearRepositorios(): Repositorios {
  if (configuracion.usarMocks) {
    return crearRepositoriosMock(new RepositorioSincronizacionLocal(conexionSimulada), configuracion.latenciaMockMs);
  }
  return crearRepositoriosHttp(
    { apiBaseUrl: configuracion.apiBaseUrl, intervaloSincronizacionMs: configuracion.intervaloSincronizacionMs },
    new RepositorioSincronizacionLocal(),
  );
}

export const modoDatos: 'mocks' | 'api' = configuracion.usarMocks ? 'mocks' : 'api';

export const repositorios: Repositorios = crearRepositorios();

export const casosUso: CasosUso = crearCasosUso(repositorios);

export const intervaloSincronizacionMs = configuracion.intervaloSincronizacionMs;
