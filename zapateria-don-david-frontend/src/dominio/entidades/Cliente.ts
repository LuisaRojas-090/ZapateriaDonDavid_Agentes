import { comoObjeto, fechaISO, soloDigitos, texto, textoONulo } from '../comun/normalizadores';
import type { FechaISO, Id } from '../comun/tipos';

export interface Cliente {
  id: Id;
  nombre_completo: string;
  telefono: string;
  observaciones: string | null;
  creado_en: FechaISO;
}

export type DatosCliente = Omit<Cliente, 'id' | 'creado_en'>;

export function normalizarCliente(crudo: unknown): Cliente {
  const o = comoObjeto(crudo, 'cliente');
  return {
    id: texto(o.id),
    nombre_completo: texto(o.nombre_completo),
    telefono: soloDigitos(o.telefono),
    observaciones: textoONulo(o.observaciones),
    creado_en: fechaISO(o.creado_en),
  };
}
