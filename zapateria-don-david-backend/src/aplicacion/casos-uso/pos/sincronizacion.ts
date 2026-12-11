/**
 * POST /api/sincronizacion/lote (agente 06) — cola offline idempotente.
 *
 * - Valida el lote (máx. 200 operaciones, UUID únicos dentro del lote).
 * - Las procesa en orden cronológico de `capturada_en`, una transacción por operación: un
 *   conflicto de stock en una no revierte las demás.
 * - Cada operación exige el mismo rol que su endpoint en línea (`ROLES_POR_OPERACION_OFFLINE`).
 * - Si su `operacion_offline_uuid` ya existe → DUPLICADA, sin repetir ventas ni descontar
 *   stock otra vez (comprobación + bloqueo del UUID + UNIQUE en BD).
 * - Errores de negocio → RECHAZADA con el mismo `codigo`/`mensaje`/`erroresPorCampo` que
 *   el endpoint en línea. Errores internos → RECHAZADA con `ERROR_INTERNO` sin detalles.
 */
import {
  ROLES_POR_OPERACION_OFFLINE,
  asegurarPermiso,
  asegurarValido,
  esErrorAplicacion,
  normalizarOperacionOffline,
  validarLoteSincronizacion,
  type OperacionOffline,
} from '../../../dominio/index.js';
import type { ResultadoOperacionOffline } from '../../puertos/index.js';
import type { GestionApartados } from './apartados.js';
import type { ContextoOperacion, ResultadoRegistro } from './dependencias.js';
import type { GestionVentas } from './ventas.js';

/** Procesador de `MOVIMIENTO_ALMACEN` (lo aporta el agente 07 al cablear el contenedor). */
export type ProcesadorMovimientoOffline = (
  contexto: ContextoOperacion,
  operacion: OperacionOffline,
) => Promise<ResultadoRegistro<{ id: string }>>;

export interface ResumenLote {
  procesadas: number;
  duplicadas: number;
  rechazadas: number;
  resultados: ResultadoOperacionOffline[];
}

export class SincronizarLote {
  constructor(
    private readonly ventas: GestionVentas,
    private readonly apartados: GestionApartados,
    private readonly movimientos: ProcesadorMovimientoOffline | null = null,
  ) {}

  async ejecutar(contexto: ContextoOperacion, entrada: unknown): Promise<ResumenLote> {
    asegurarPermiso(contexto.actor, 'sincronizacion.enviar');
    asegurarValido(validarLoteSincronizacion(entrada));
    const operaciones = ((entrada as { operaciones: unknown[] }).operaciones)
      .map(normalizarOperacionOffline)
      // Orden cronológico estable: así una venta capturada antes toma el stock primero.
      .map((operacion, indice) => ({ operacion, indice }))
      .sort((a, b) => a.operacion.capturada_en.getTime() - b.operacion.capturada_en.getTime() || a.indice - b.indice)
      .map(({ operacion }) => operacion);

    const resultados: ResultadoOperacionOffline[] = [];
    for (const operacion of operaciones) {
      resultados.push(await this.#procesar(contexto, operacion));
    }
    return {
      procesadas: resultados.filter((r) => r.estado === 'PROCESADA').length,
      duplicadas: resultados.filter((r) => r.estado === 'DUPLICADA').length,
      rechazadas: resultados.filter((r) => r.estado === 'RECHAZADA').length,
      resultados,
    };
  }

  async #procesar(contexto: ContextoOperacion, operacion: OperacionOffline): Promise<ResultadoOperacionOffline> {
    const uuid = operacion.operacion_offline_uuid;
    try {
      if (!ROLES_POR_OPERACION_OFFLINE[operacion.tipo].includes(contexto.actor.rol)) {
        return rechazada(uuid, 'SIN_PERMISO', 'Tu rol no puede registrar este tipo de operación.');
      }
      // El UUID del sobre manda sobre el que traiga el payload.
      const payload: Record<string, unknown> = { ...operacion.payload, operacion_offline_uuid: uuid };
      const opciones = { capturadaEn: operacion.capturada_en };

      switch (operacion.tipo) {
        case 'VENTA': {
          const { datos, duplicada } = await this.ventas.registrar(contexto, payload, opciones);
          return exito(uuid, duplicada, datos.venta.id, datos.venta.folio);
        }
        case 'APARTADO': {
          const { datos, duplicada } = await this.apartados.crear(contexto, payload, opciones);
          return exito(uuid, duplicada, datos.id, datos.folio);
        }
        case 'ABONO_APARTADO': {
          const apartadoId = payload['apartado_id'];
          if (typeof apartadoId !== 'string' || apartadoId.trim() === '') {
            return rechazada(uuid, 'VALIDACION', 'Falta el apartado del abono.', {
              apartado_id: ['El campo «Apartado» es obligatorio.'],
            });
          }
          const { datos, duplicada } = await this.apartados.abonar(contexto, apartadoId, payload, opciones);
          return exito(uuid, duplicada, datos.id, datos.folio);
        }
        case 'MOVIMIENTO_ALMACEN': {
          if (!this.movimientos) {
            return rechazada(uuid, 'CONFLICTO', 'Los movimientos de almacén offline aún no están habilitados.');
          }
          const { datos, duplicada } = await this.movimientos(contexto, { ...operacion, payload });
          return exito(uuid, duplicada, datos.id, null);
        }
      }
    } catch (error) {
      if (esErrorAplicacion(error)) {
        return rechazada(uuid, error.codigo, error.mensaje, error.erroresPorCampo);
      }
      console.error(`[sincronizacion] Error interno en la operación ${uuid}:`, error);
      return rechazada(uuid, 'ERROR_INTERNO', 'No se pudo procesar la operación. Intenta sincronizar de nuevo.');
    }
  }
}

function exito(uuid: string, duplicada: boolean, entidadId: string, folio: string | null): ResultadoOperacionOffline {
  return {
    operacion_offline_uuid: uuid,
    estado: duplicada ? 'DUPLICADA' : 'PROCESADA',
    entidad_id: entidadId,
    folio,
    error: null,
  };
}

function rechazada(
  uuid: string,
  codigo: string,
  mensaje: string,
  erroresPorCampo?: Record<string, string[]>,
): ResultadoOperacionOffline {
  return {
    operacion_offline_uuid: uuid,
    estado: 'RECHAZADA',
    entidad_id: null,
    folio: null,
    error: { codigo, mensaje, ...(erroresPorCampo && { erroresPorCampo }) },
  };
}
