/**
 * Dependencias y utilidades de los casos de uso de POS, apartados y sincronización (agente 06).
 * Solo dependen del dominio y de los puertos: nada de `express` ni `pg`.
 */
import {
  CONFIGURACION_COMERCIAL_PROVISIONAL,
  ErrorConflictoNegocio,
  ErrorValidacion,
  tieneAlcanceGlobal,
  type ConfiguracionSucursal,
  type Sucursal,
  type TipoOperacionOffline,
} from '../../../dominio/index.js';
import type {
  ContextoTransaccional,
  EjecutorTransaccional,
  GeneradorFolio,
  GeneradorUuid,
  OperacionYaProcesada,
  Reloj,
  RepositorioCatalogos,
  RepositorioPosApartados,
  RepositorioSincronizacion,
} from '../../puertos/index.js';
import type { ContextoOperacion } from '../catalogos/dependencias.js';

export type { Actor, ContextoOperacion, ListadoPaginado } from '../catalogos/dependencias.js';
export { paginado, texto, textoOpcional, existeOFalla } from '../catalogos/dependencias.js';

export interface DependenciasPos {
  pos: RepositorioPosApartados;
  sincronizacion: RepositorioSincronizacion;
  /** Para validar con un mensaje claro que el cliente del apartado/venta existe. */
  clientes: Pick<RepositorioCatalogos, 'buscarClientePorId'>;
  folios: GeneradorFolio;
  uuid: GeneradorUuid;
  reloj: Reloj;
  transacciones: EjecutorTransaccional;
}

/** Opciones de una operación que llega desde la cola offline. */
export interface OpcionesOperacion {
  /** Instante en que se capturó sin conexión (fecha de la venta/abono y del folio). */
  capturadaEn?: Date;
}

/** Resultado de un registro idempotente: `duplicada` si el UUID offline ya existía. */
export interface ResultadoRegistro<T> {
  datos: T;
  duplicada: boolean;
}

/**
 * Sucursal con la que opera una venta o apartado. El Dueño en vista consolidada debe elegir
 * una con `X-Sucursal-Activa`; los demás roles usan siempre la de su token.
 */
export async function sucursalOperativa(deps: DependenciasPos, contexto: ContextoOperacion): Promise<Sucursal> {
  const sucursalId = contexto.sucursalActiva;
  if (!sucursalId) {
    throw new ErrorValidacion(
      tieneAlcanceGlobal(contexto.actor.rol)
        ? 'Selecciona la sucursal activa (cabecera X-Sucursal-Activa) para operar en mostrador.'
        : 'Tu cuenta no tiene una sucursal asignada.',
    );
  }
  const sucursal = await deps.pos.buscarSucursal(sucursalId);
  if (!sucursal || !sucursal.activa) {
    throw new ErrorValidacion('La sucursal activa no existe o está inactiva.');
  }
  return sucursal;
}

export async function configuracionDe(deps: DependenciasPos, sucursalId: string): Promise<Pick<ConfiguracionSucursal, 'pct_max_descuento' | 'pct_anticipo_minimo'>> {
  return (await deps.pos.obtenerConfiguracion(sucursalId)) ?? CONFIGURACION_COMERCIAL_PROVISIONAL;
}

/**
 * Instante de la operación: el de captura offline si es pasado (nunca futuro, para no
 * adelantar folios ni cortes de caja), o el del servidor.
 */
export function instanteOperacion(deps: DependenciasPos, opciones: OpcionesOperacion): Date {
  const ahora = deps.reloj.ahora();
  const capturada = opciones.capturadaEn;
  return capturada && capturada.getTime() < ahora.getTime() ? capturada : ahora;
}

/**
 * Dentro de la transacción: si el UUID offline ya se procesó devuelve la operación previa
 * (409 si el UUID se usó para otro tipo de operación). Bloquea el UUID hasta el COMMIT.
 */
export async function operacionPrevia(
  deps: DependenciasPos,
  contexto: ContextoTransaccional,
  uuid: string | null,
  tipo: TipoOperacionOffline,
): Promise<OperacionYaProcesada | null> {
  if (!uuid) return null;
  const previa = await deps.sincronizacion.buscarOperacionProcesadaParaActualizar(contexto, uuid);
  if (previa && previa.tipo !== tipo) {
    throw new ErrorConflictoNegocio('El identificador de operación offline ya se usó para otra operación.');
  }
  return previa;
}
