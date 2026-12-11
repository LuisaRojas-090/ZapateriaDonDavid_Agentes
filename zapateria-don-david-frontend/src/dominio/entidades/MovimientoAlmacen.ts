import { booleano, comoObjeto, entero, fechaISO, texto, textoONulo, unoDeEstricto } from '../comun/normalizadores';
import type { FechaISO, Id } from '../comun/tipos';

export const TIPOS_MOVIMIENTO = ['ENTRADA', 'MERMA', 'DANADO', 'CAMBIO_TALLA'] as const;
export type TipoMovimiento = (typeof TIPOS_MOVIMIENTO)[number];

export const ETIQUETAS_TIPO_MOVIMIENTO: Record<TipoMovimiento, string> = {
  ENTRADA: 'Entrada de mercancía',
  MERMA: 'Merma',
  DANADO: 'Calzado dañado',
  CAMBIO_TALLA: 'Cambio de talla',
};

/** Registro inmutable de una alteración física del inventario (F08). */
export interface MovimientoAlmacen {
  id: Id;
  tipo: TipoMovimiento;
  sucursal_id: Id;
  /** En cambio de talla es la talla de origen. */
  calzado_id: Id;
  /** Solo en cambio de talla: mismo marca + modelo + color en la talla destino. */
  calzado_destino_id: Id | null;
  cantidad: number;
  motivo: string;
  usuario_id: Id;
  fecha: FechaISO;
  operacion_offline_uuid: string | null;
  pendiente_sincronizacion: boolean;
}

export interface NuevoMovimiento {
  operacion_offline_uuid: string;
  tipo: TipoMovimiento;
  sucursal_id: Id;
  calzado_id: Id;
  calzado_destino_id: Id | null;
  cantidad: number;
  motivo: string;
  usuario_id: Id;
  fecha: FechaISO;
}

export function normalizarMovimientoAlmacen(crudo: unknown): MovimientoAlmacen {
  const o = comoObjeto(crudo, 'movimiento de almacén');
  return {
    id: texto(o.id),
    tipo: unoDeEstricto(o.tipo, TIPOS_MOVIMIENTO, 'tipo'),
    sucursal_id: texto(o.sucursal_id),
    calzado_id: texto(o.calzado_id),
    calzado_destino_id: textoONulo(o.calzado_destino_id),
    cantidad: entero(o.cantidad),
    motivo: texto(o.motivo),
    usuario_id: texto(o.usuario_id),
    fecha: fechaISO(o.fecha),
    operacion_offline_uuid: textoONulo(o.operacion_offline_uuid),
    pendiente_sincronizacion: booleano(o.pendiente_sincronizacion),
  };
}
