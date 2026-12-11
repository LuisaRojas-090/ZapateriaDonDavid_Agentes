import { comoRegistro, leerFecha, leerTexto, leerTextoOpcional } from '../comunes/normalizacion.js';

export interface Cliente {
  id: string;
  nombre_completo: string;
  /** 10 dígitos. Junto con el folio protege la consulta pública de apartados. */
  telefono: string;
  observaciones: string | null;
  creado_en: Date;
}

export function normalizarCliente(valor: unknown): Cliente {
  const r = comoRegistro(valor, 'Cliente');
  return {
    id: leerTexto(r, 'id', 'Cliente'),
    nombre_completo: leerTexto(r, 'nombre_completo', 'Cliente'),
    telefono: leerTexto(r, 'telefono', 'Cliente').replace(/\D/g, ''),
    observaciones: leerTextoOpcional(r, 'observaciones', 'Cliente'),
    creado_en: leerFecha(r, 'creado_en', 'Cliente'),
  };
}
