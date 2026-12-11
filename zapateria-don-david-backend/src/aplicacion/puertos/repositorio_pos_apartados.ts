/** Puerto del territorio del agente 06: ventas, devoluciones, apartados y abonos. */
import type {
  AbonoApartado,
  Apartado,
  Calzado,
  ConfiguracionSucursal,
  EstadoApartado,
  EstadoVenta,
  Sucursal,
  Venta,
} from '../../dominio/index.js';
import type { AlcanceSucursal, Paginacion, RangoFechas, ResultadoPaginado } from './comunes.js';
import type { ContextoTransaccional } from './transaccion.js';

export interface FiltrosVentas {
  alcance: AlcanceSucursal;
  folio?: string;
  estado?: EstadoVenta;
  vendedor_id?: string;
  rango?: RangoFechas;
}

export interface FiltrosApartados {
  alcance: AlcanceSucursal;
  folio?: string;
  cliente_id?: string;
  estado?: EstadoApartado;
}

export interface FiltrosAbonos {
  alcance: AlcanceSucursal;
  apartado_id?: string;
  desde?: Date;
  hasta?: Date;
}

/** Abono con la sucursal de su apartado y si fue el anticipo con el que se abrió. */
export interface AbonoConContexto extends AbonoApartado {
  sucursal_id: string;
  es_anticipo: boolean;
}

export interface RepositorioPosApartados {
  // Datos de referencia para validar dentro de la transacción
  buscarSucursal(sucursalId: string): Promise<Sucursal | null>;
  obtenerConfiguracion(sucursalId: string): Promise<ConfiguracionSucursal | null>;
  /** Solo calzado activo. */
  buscarCalzados(calzadoIds: readonly string[]): Promise<Calzado[]>;

  /**
   * Bloquea (SELECT … FOR UPDATE) y devuelve la existencia de cada calzado en la sucursal.
   * Los SKU sin registro de existencia vuelven con 0.
   */
  bloquearExistencias(
    contexto: ContextoTransaccional,
    sucursalId: string,
    calzadoIds: readonly string[],
  ): Promise<Map<string, number>>;
  /** `delta` negativo descuenta, positivo reintegra. El CHECK `cantidad >= 0` es la última defensa. */
  ajustarExistencia(contexto: ContextoTransaccional, sucursalId: string, calzadoId: string, delta: number): Promise<number>;

  // Ventas
  insertarVenta(contexto: ContextoTransaccional, venta: Venta): Promise<Venta>;
  buscarVentaPorId(ventaId: string): Promise<Venta | null>;
  buscarVentaParaActualizar(contexto: ContextoTransaccional, ventaId: string): Promise<Venta | null>;
  listarVentas(filtros: FiltrosVentas, paginacion: Paginacion): Promise<ResultadoPaginado<Venta>>;
  marcarVentaDevuelta(
    contexto: ContextoTransaccional,
    ventaId: string,
    devolucion: { devuelta_en: Date; devuelta_por: string; motivo_devolucion: string },
  ): Promise<Venta>;

  // Apartados
  insertarApartado(contexto: ContextoTransaccional, apartado: Apartado, anticipo: AbonoApartado): Promise<Apartado>;
  buscarApartadoPorId(apartadoId: string): Promise<Apartado | null>;
  buscarApartadoParaActualizar(contexto: ContextoTransaccional, apartadoId: string): Promise<Apartado | null>;
  listarApartados(filtros: FiltrosApartados, paginacion: Paginacion): Promise<ResultadoPaginado<Apartado>>;
  /** Abonos (anticipos incluidos) del alcance, del más reciente al más antiguo. */
  listarAbonos(filtros: FiltrosAbonos): Promise<AbonoConContexto[]>;
  /** Inserta el abono y actualiza total_abonado, saldo_restante y estado del apartado. */
  registrarAbono(
    contexto: ContextoTransaccional,
    abono: AbonoApartado,
    resultado: Pick<Apartado, 'total_abonado' | 'saldo_restante' | 'estado'>,
  ): Promise<Apartado>;
  cancelarApartado(
    contexto: ContextoTransaccional,
    apartadoId: string,
    cancelacion: { cancelado_en: Date; motivo_cancelacion: string },
  ): Promise<Apartado>;
}
