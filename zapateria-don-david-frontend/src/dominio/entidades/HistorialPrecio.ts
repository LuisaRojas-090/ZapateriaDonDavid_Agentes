import { booleano, comoObjeto, fechaISO, moneda, texto } from '../comun/normalizadores';
import type { FechaISO, Id } from '../comun/tipos';

/** Registro inmutable de la bitácora de precios (F07). */
export interface HistorialPrecio {
  id: Id;
  calzado_id: Id;
  usuario_id: Id;
  precio_publico_anterior: number;
  precio_publico_nuevo: number;
  precio_minimo_anterior: number;
  precio_minimo_nuevo: number;
  precio_fijo_anterior: boolean;
  precio_fijo_nuevo: boolean;
  motivo: string;
  fecha: FechaISO;
}

export interface CambioPrecio {
  calzado_id: Id;
  usuario_id: Id;
  precio_publico: number;
  precio_minimo: number;
  precio_fijo: boolean;
  motivo: string;
}

export function normalizarHistorialPrecio(crudo: unknown): HistorialPrecio {
  const o = comoObjeto(crudo, 'historial de precio');
  return {
    id: texto(o.id),
    calzado_id: texto(o.calzado_id),
    usuario_id: texto(o.usuario_id),
    precio_publico_anterior: moneda(o.precio_publico_anterior ?? o.precio_anterior),
    precio_publico_nuevo: moneda(o.precio_publico_nuevo ?? o.precio_nuevo),
    precio_minimo_anterior: moneda(o.precio_minimo_anterior),
    precio_minimo_nuevo: moneda(o.precio_minimo_nuevo),
    precio_fijo_anterior: booleano(o.precio_fijo_anterior),
    precio_fijo_nuevo: booleano(o.precio_fijo_nuevo),
    motivo: texto(o.motivo),
    fecha: fechaISO(o.fecha),
  };
}
