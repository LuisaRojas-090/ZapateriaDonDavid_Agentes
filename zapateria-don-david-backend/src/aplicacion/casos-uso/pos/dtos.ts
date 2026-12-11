/**
 * Serializadores de salida de ventas y apartados (agente 06): montos de centavos a pesos.
 * El ticket de venta es un comprobante INTERNO no fiscal: no lleva ningún campo CFDI.
 */
import {
  calcularPorcentajeAvance,
  centavosAPesos,
  describirCalzado,
  type AbonoApartado,
  type Apartado,
  type Calzado,
  type DetalleVenta,
  type Sucursal,
  type Venta,
} from '../../../dominio/index.js';

export const LEYENDA_TICKET = 'Comprobante interno de venta. No es un comprobante fiscal (CFDI).';

export function ventaADto(venta: Venta): Venta {
  return {
    ...venta,
    subtotal: centavosAPesos(venta.subtotal),
    descuento: centavosAPesos(venta.descuento),
    total: centavosAPesos(venta.total),
    detalles: venta.detalles.map(
      (detalle): DetalleVenta => ({
        ...detalle,
        precio_publico: centavosAPesos(detalle.precio_publico),
        precio_final: centavosAPesos(detalle.precio_final),
        importe: centavosAPesos(detalle.importe),
      }),
    ),
  };
}

export interface TicketVenta {
  leyenda: string;
  folio: string;
  fecha: Date;
  sucursal: Pick<Sucursal, 'nombre' | 'domicilio' | 'telefono' | 'horario'>;
  lineas: { descripcion: string; cantidad: number; precio_unitario: number; importe: number }[];
  subtotal: number;
  descuento: number;
  total: number;
  metodo_pago: Venta['metodo_pago'];
}

export interface VentaConTicket {
  venta: Venta;
  ticket: TicketVenta;
}

export function ventaConTicket(
  venta: Venta,
  sucursal: Sucursal,
  calzadosPorId: ReadonlyMap<string, Pick<Calzado, 'marca' | 'modelo' | 'color' | 'talla'>>,
): VentaConTicket {
  return {
    venta: ventaADto(venta),
    ticket: {
      leyenda: LEYENDA_TICKET,
      folio: venta.folio,
      fecha: venta.fecha,
      sucursal: {
        nombre: sucursal.nombre,
        domicilio: sucursal.domicilio,
        telefono: sucursal.telefono,
        horario: sucursal.horario,
      },
      lineas: venta.detalles.map((detalle) => {
        const calzado = calzadosPorId.get(detalle.calzado_id);
        return {
          descripcion: calzado ? describirCalzado(calzado) : 'Calzado',
          cantidad: detalle.cantidad,
          precio_unitario: centavosAPesos(detalle.precio_final),
          importe: centavosAPesos(detalle.importe),
        };
      }),
      subtotal: centavosAPesos(venta.subtotal),
      descuento: centavosAPesos(venta.descuento),
      total: centavosAPesos(venta.total),
      metodo_pago: venta.metodo_pago,
    },
  };
}

export type ApartadoDto = Apartado & { porcentaje_avance: number };

export function apartadoADto(apartado: Apartado): ApartadoDto {
  return {
    ...apartado,
    precio_total: centavosAPesos(apartado.precio_total),
    anticipo_minimo: centavosAPesos(apartado.anticipo_minimo),
    total_abonado: centavosAPesos(apartado.total_abonado),
    saldo_restante: centavosAPesos(apartado.saldo_restante),
    abonos: apartado.abonos.map((abono): AbonoApartado => ({ ...abono, monto: centavosAPesos(abono.monto) })),
    porcentaje_avance: calcularPorcentajeAvance(apartado.total_abonado, apartado.precio_total),
  };
}
