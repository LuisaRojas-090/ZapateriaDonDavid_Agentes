import {
  comoRegistro,
  leerEntero,
  leerEnum,
  leerFecha,
  leerTexto,
  leerTextoOpcional,
} from '../comunes/normalizacion.js';

export const TIPOS_MOVIMIENTO = ['ENTRADA', 'MERMA', 'DANADO', 'CAMBIO_TALLA'] as const;
export type TipoMovimiento = (typeof TIPOS_MOVIMIENTO)[number];

export const ETIQUETAS_TIPO_MOVIMIENTO: Readonly<Record<TipoMovimiento, string>> = {
  ENTRADA: 'Entrada de mercancía',
  MERMA: 'Merma',
  DANADO: 'Calzado dañado',
  CAMBIO_TALLA: 'Cambio de talla',
};

export interface MovimientoAlmacen {
  id: string;
  sucursal_id: string;
  calzado_id: string;
  /** Solo en CAMBIO_TALLA: mismo modelo y color, otra talla. */
  calzado_destino_id: string | null;
  usuario_id: string;
  tipo: TipoMovimiento;
  cantidad: number;
  motivo: string;
  fecha: Date;
  operacion_offline_uuid: string | null;
}

export function normalizarMovimientoAlmacen(valor: unknown): MovimientoAlmacen {
  const r = comoRegistro(valor, 'MovimientoAlmacen');
  return {
    id: leerTexto(r, 'id', 'MovimientoAlmacen'),
    sucursal_id: leerTexto(r, 'sucursal_id', 'MovimientoAlmacen'),
    calzado_id: leerTexto(r, 'calzado_id', 'MovimientoAlmacen'),
    calzado_destino_id: leerTextoOpcional(r, 'calzado_destino_id', 'MovimientoAlmacen'),
    usuario_id: leerTexto(r, 'usuario_id', 'MovimientoAlmacen'),
    tipo: leerEnum(r, 'tipo', TIPOS_MOVIMIENTO, 'MovimientoAlmacen'),
    cantidad: leerEntero(r, 'cantidad', 'MovimientoAlmacen'),
    motivo: leerTexto(r, 'motivo', 'MovimientoAlmacen'),
    fecha: leerFecha(r, 'fecha', 'MovimientoAlmacen'),
    operacion_offline_uuid: leerTextoOpcional(r, 'operacion_offline_uuid', 'MovimientoAlmacen'),
  };
}
