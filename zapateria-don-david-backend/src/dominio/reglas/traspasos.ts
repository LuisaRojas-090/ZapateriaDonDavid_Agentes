/** Reglas puras de traspasos entre sucursales (encargo §4.4). */
import { ErrorConflictoNegocio, ErrorPermisos } from '../errores/errores.js';
import type { EstadoTraspaso, Traspaso } from '../entidades/traspaso.js';
import type { ActorAutenticado } from '../permisos/permisos.js';
import { tienePermiso } from '../permisos/permisos.js';

const TRANSICIONES_TRASPASO: Readonly<Record<EstadoTraspaso, readonly EstadoTraspaso[]>> = {
  PENDIENTE: ['AUTORIZADO', 'RECHAZADO'],
  AUTORIZADO: [],
  RECHAZADO: [],
};

export function esTransicionTraspasoValida(actual: EstadoTraspaso, nuevo: EstadoTraspaso): boolean {
  return TRANSICIONES_TRASPASO[actual].includes(nuevo);
}

/** Lanza 409 si el traspaso ya no está PENDIENTE. */
export function asegurarTransicionTraspaso(traspaso: Pick<Traspaso, 'estado'>, nuevo: EstadoTraspaso): void {
  if (!esTransicionTraspasoValida(traspaso.estado, nuevo)) {
    throw new ErrorConflictoNegocio(`El traspaso ya está ${traspaso.estado} y no puede pasar a ${nuevo}.`);
  }
}

/**
 * Solo DUENO y GERENTE resuelven traspasos. El Gerente únicamente los de su sucursal
 * ORIGEN, porque es su stock el que sale (regla del Orquestador). Lanza 403.
 */
export function asegurarPuedeResolverTraspaso(
  actor: Pick<ActorAutenticado, 'rol' | 'sucursal_id'>,
  traspaso: Pick<Traspaso, 'sucursal_origen_id'>,
): void {
  if (!tienePermiso(actor.rol, 'traspasos.resolver')) {
    throw new ErrorPermisos('Tu rol no puede autorizar ni rechazar traspasos.');
  }
  if (actor.rol === 'GERENTE' && actor.sucursal_id !== traspaso.sucursal_origen_id) {
    throw new ErrorPermisos('Solo el gerente de la sucursal de origen puede resolver este traspaso.');
  }
}
