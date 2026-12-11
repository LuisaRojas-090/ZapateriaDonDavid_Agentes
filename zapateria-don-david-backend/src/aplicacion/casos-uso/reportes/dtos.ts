/**
 * Cálculo y serialización del corte de caja (agente 08). Los cálculos se hacen en centavos
 * enteros; la salida JSON va en pesos con 2 decimales (`centavosAPesos`).
 */
import {
  METODOS_PAGO,
  calcularTotalNetoCorte,
  centavosAPesos,
  type Centavos,
  type CorteCaja,
  type FechaCalendario,
  type MetodoPago,
} from '../../../dominio/index.js';
import type {
  FilaRotacionInventario,
  FilaVentasPeriodo,
  FilaVentasProducto,
  FilaVentasVendedor,
  ImportesPorMetodo,
  MovimientosCajaSucursal,
} from '../../puertos/index.js';

// ─────────────────────────────── Cálculo en centavos ───────────────────────────────

/** Totales del corte en centavos (mismos campos que `cortes_caja`). */
export type TotalesCorteCaja = Pick<
  CorteCaja,
  | 'total_efectivo'
  | 'total_transferencia'
  | 'total_terminal'
  | 'total_abonos'
  | 'total_devoluciones'
  | 'total_neto'
  | 'numero_ventas'
>;

const CLAVE_METODO: Readonly<Record<MetodoPago, keyof ImportesPorMetodo>> = {
  EFECTIVO: 'efectivo',
  TRANSFERENCIA: 'transferencia',
  TERMINAL_EXTERNA: 'terminal',
};

function sumaImportes(importes: ImportesPorMetodo): Centavos {
  return importes.efectivo + importes.transferencia + importes.terminal;
}

/**
 * - total_efectivo / total_transferencia / total_terminal: ventas cobradas en el día por método.
 * - total_abonos: abonos de apartados del día (todos los métodos).
 * - total_devoluciones: ventas devueltas en el día (todos los métodos).
 * - total_neto = efectivo + transferencia + terminal + abonos − devoluciones.
 */
export function totalesCorte(movimientos: MovimientosCajaSucursal): TotalesCorteCaja {
  const base = {
    total_efectivo: movimientos.ventas.efectivo,
    total_transferencia: movimientos.ventas.transferencia,
    total_terminal: movimientos.ventas.terminal,
    total_abonos: sumaImportes(movimientos.abonos),
    total_devoluciones: sumaImportes(movimientos.devoluciones),
  };
  return { ...base, total_neto: calcularTotalNetoCorte(base), numero_ventas: movimientos.numero_ventas };
}

/** Suma los movimientos de varias sucursales (vista consolidada del Dueño). */
export function consolidarMovimientos(
  fecha: FechaCalendario,
  sucursales: readonly MovimientosCajaSucursal[],
): Omit<MovimientosCajaSucursal, 'sucursal_id' | 'clave_sucursal' | 'nombre_sucursal'> {
  const vacio = (): ImportesPorMetodo => ({ efectivo: 0, transferencia: 0, terminal: 0 });
  const sumar = (a: ImportesPorMetodo, b: ImportesPorMetodo): ImportesPorMetodo => ({
    efectivo: a.efectivo + b.efectivo,
    transferencia: a.transferencia + b.transferencia,
    terminal: a.terminal + b.terminal,
  });
  return sucursales.reduce(
    (acumulado, s) => ({
      fecha_corte: fecha,
      ventas: sumar(acumulado.ventas, s.ventas),
      abonos: sumar(acumulado.abonos, s.abonos),
      devoluciones: sumar(acumulado.devoluciones, s.devoluciones),
      numero_ventas: acumulado.numero_ventas + s.numero_ventas,
      numero_abonos: acumulado.numero_abonos + s.numero_abonos,
      numero_devoluciones: acumulado.numero_devoluciones + s.numero_devoluciones,
    }),
    {
      fecha_corte: fecha,
      ventas: vacio(),
      abonos: vacio(),
      devoluciones: vacio(),
      numero_ventas: 0,
      numero_abonos: 0,
      numero_devoluciones: 0,
    },
  );
}

// ─────────────────────────────── Salida en pesos ───────────────────────────────

/** Fila tabular del corte por forma de pago. */
export interface FilaFormaPagoDto {
  metodo_pago: MetodoPago;
  ventas: number;
  abonos: number;
  devoluciones: number;
  /** ventas + abonos − devoluciones de ese método (lo que debe haber entrado por esa vía). */
  neto: number;
}

export interface TotalesCorteDto {
  por_forma_pago: FilaFormaPagoDto[];
  total_efectivo: number;
  total_transferencia: number;
  total_terminal: number;
  total_abonos: number;
  total_devoluciones: number;
  total_neto: number;
  /** Efectivo físico esperado en caja: ventas + abonos − devoluciones en EFECTIVO. */
  efectivo_esperado_en_caja: number;
  numero_ventas: number;
  numero_abonos: number;
  numero_devoluciones: number;
}

export type EstadoCorte = 'ABIERTO' | 'CERRADO';

export interface CorteCajaDto extends Omit<CorteCaja, keyof TotalesCorteCaja> {
  total_efectivo: number;
  total_transferencia: number;
  total_terminal: number;
  total_abonos: number;
  total_devoluciones: number;
  total_neto: number;
  numero_ventas: number;
}

export interface CorteSucursalDto extends TotalesCorteDto {
  sucursal_id: string;
  clave_sucursal: string;
  nombre_sucursal: string;
  fecha_corte: FechaCalendario;
  estado: EstadoCorte;
  /** Instantánea auditada guardada al cerrar (null mientras siga ABIERTO). */
  corte_cerrado: CorteCajaDto | null;
  /**
   * Neto en tiempo real − neto de la instantánea. Distinto de 0 si después del cierre se
   * sincronizaron operaciones offline o devoluciones de ese día. Null si sigue ABIERTO.
   */
  diferencia_con_cierre: number | null;
}

export interface CorteCajaRespuesta {
  fecha: FechaCalendario;
  vista: 'SUCURSAL' | 'CONSOLIDADO';
  sucursal_id: string | null;
  /** Una fila por sucursal (en la vista por sucursal, solo una). */
  sucursales: CorteSucursalDto[];
  totales: TotalesCorteDto & {
    sucursales_cerradas: number;
    sucursales_abiertas: number;
  };
}

export function corteADto(corte: CorteCaja): CorteCajaDto {
  return {
    ...corte,
    total_efectivo: centavosAPesos(corte.total_efectivo),
    total_transferencia: centavosAPesos(corte.total_transferencia),
    total_terminal: centavosAPesos(corte.total_terminal),
    total_abonos: centavosAPesos(corte.total_abonos),
    total_devoluciones: centavosAPesos(corte.total_devoluciones),
    total_neto: centavosAPesos(corte.total_neto),
  };
}

export function totalesADto(
  movimientos: Pick<
    MovimientosCajaSucursal,
    'ventas' | 'abonos' | 'devoluciones' | 'numero_ventas' | 'numero_abonos' | 'numero_devoluciones'
  > & { fecha_corte: FechaCalendario },
): TotalesCorteDto {
  const totales = totalesCorte({ ...movimientos, sucursal_id: '', clave_sucursal: '', nombre_sucursal: '' });
  const por_forma_pago = METODOS_PAGO.map((metodo): FilaFormaPagoDto => {
    const clave = CLAVE_METODO[metodo];
    const ventas = movimientos.ventas[clave];
    const abonos = movimientos.abonos[clave];
    const devoluciones = movimientos.devoluciones[clave];
    return {
      metodo_pago: metodo,
      ventas: centavosAPesos(ventas),
      abonos: centavosAPesos(abonos),
      devoluciones: centavosAPesos(devoluciones),
      neto: centavosAPesos(ventas + abonos - devoluciones),
    };
  });
  return {
    por_forma_pago,
    total_efectivo: centavosAPesos(totales.total_efectivo),
    total_transferencia: centavosAPesos(totales.total_transferencia),
    total_terminal: centavosAPesos(totales.total_terminal),
    total_abonos: centavosAPesos(totales.total_abonos),
    total_devoluciones: centavosAPesos(totales.total_devoluciones),
    total_neto: centavosAPesos(totales.total_neto),
    efectivo_esperado_en_caja: centavosAPesos(
      movimientos.ventas.efectivo + movimientos.abonos.efectivo - movimientos.devoluciones.efectivo,
    ),
    numero_ventas: movimientos.numero_ventas,
    numero_abonos: movimientos.numero_abonos,
    numero_devoluciones: movimientos.numero_devoluciones,
  };
}

export function corteSucursalADto(movimientos: MovimientosCajaSucursal, cerrado: CorteCaja | null): CorteSucursalDto {
  const neto = totalesCorte(movimientos).total_neto;
  return {
    sucursal_id: movimientos.sucursal_id,
    clave_sucursal: movimientos.clave_sucursal,
    nombre_sucursal: movimientos.nombre_sucursal,
    fecha_corte: movimientos.fecha_corte,
    ...totalesADto(movimientos),
    estado: cerrado ? 'CERRADO' : 'ABIERTO',
    corte_cerrado: cerrado ? corteADto(cerrado) : null,
    diferencia_con_cierre: cerrado ? centavosAPesos(neto - cerrado.total_neto) : null,
  };
}

// ─────────────────────────────── Informes ───────────────────────────────

type EnPesos<T, K extends keyof T> = Omit<T, K> & { [P in K]: number };

export type FilaVentasPeriodoDto = EnPesos<FilaVentasPeriodo, 'subtotal' | 'descuento' | 'total'>;
export type FilaVentasVendedorDto = EnPesos<FilaVentasVendedor, 'total' | 'ticket_promedio'>;
export type FilaVentasProductoDto = EnPesos<FilaVentasProducto, 'total' | 'margen_utilidad'>;
export type FilaRotacionInventarioDto = FilaRotacionInventario;

export function filaVentasPeriodoADto(fila: FilaVentasPeriodo): FilaVentasPeriodoDto {
  return {
    ...fila,
    subtotal: centavosAPesos(fila.subtotal),
    descuento: centavosAPesos(fila.descuento),
    total: centavosAPesos(fila.total),
  };
}

export function filaVentasVendedorADto(fila: FilaVentasVendedor): FilaVentasVendedorDto {
  return { ...fila, total: centavosAPesos(fila.total), ticket_promedio: centavosAPesos(fila.ticket_promedio) };
}

export function filaVentasProductoADto(fila: FilaVentasProducto): FilaVentasProductoDto {
  return { ...fila, total: centavosAPesos(fila.total), margen_utilidad: centavosAPesos(fila.margen_utilidad) };
}
