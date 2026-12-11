/** Puerto del territorio del agente 07: movimientos de almacén y traspasos. */
import type { Calzado, EstadoTraspaso, MovimientoAlmacen, TipoMovimiento, Traspaso } from '../../dominio/index.js';
import type { AlcanceSucursal, Paginacion, RangoFechas, ResultadoPaginado } from './comunes.js';
import type { ContextoTransaccional } from './transaccion.js';

export interface FiltrosMovimientos {
  alcance: AlcanceSucursal;
  tipo?: TipoMovimiento;
  calzado_id?: string;
  rango?: RangoFechas;
}

export interface FiltrosTraspasos {
  /** La sucursal aparece como origen o como destino. */
  alcance: AlcanceSucursal;
  estado?: EstadoTraspaso;
}

export interface RepositorioLogistica {
  buscarCalzado(calzadoId: string): Promise<Calzado | null>;
  existeSucursalActiva(sucursalId: string): Promise<boolean>;

  /** SELECT … FOR UPDATE de la existencia (0 si no hay registro). */
  bloquearExistencia(contexto: ContextoTransaccional, sucursalId: string, calzadoId: string): Promise<number>;
  /** Crea el registro de existencia si no existe (p. ej. destino de un traspaso o de un cambio de talla). */
  ajustarExistencia(contexto: ContextoTransaccional, sucursalId: string, calzadoId: string, delta: number): Promise<number>;

  // Movimientos
  insertarMovimiento(contexto: ContextoTransaccional, movimiento: MovimientoAlmacen): Promise<MovimientoAlmacen>;
  /** Para responder el movimiento original cuando la cola offline lo reenvía. */
  buscarMovimientoPorId(movimientoId: string): Promise<MovimientoAlmacen | null>;
  listarMovimientos(filtros: FiltrosMovimientos, paginacion: Paginacion): Promise<ResultadoPaginado<MovimientoAlmacen>>;

  // Traspasos
  insertarTraspaso(contexto: ContextoTransaccional, traspaso: Traspaso): Promise<Traspaso>;
  buscarTraspasoPorId(traspasoId: string): Promise<Traspaso | null>;
  buscarTraspasoParaActualizar(contexto: ContextoTransaccional, traspasoId: string): Promise<Traspaso | null>;
  listarTraspasos(filtros: FiltrosTraspasos, paginacion: Paginacion): Promise<ResultadoPaginado<Traspaso>>;
  /** Solo cambia el estado; el movimiento de stock lo hace el caso de uso con `ajustarExistencia`. */
  resolverTraspaso(
    contexto: ContextoTransaccional,
    traspasoId: string,
    resolucion: {
      estado: Extract<EstadoTraspaso, 'AUTORIZADO' | 'RECHAZADO'>;
      autorizador_id: string;
      fecha_resolucion: Date;
      motivo_rechazo: string | null;
    },
  ): Promise<Traspaso>;
}
