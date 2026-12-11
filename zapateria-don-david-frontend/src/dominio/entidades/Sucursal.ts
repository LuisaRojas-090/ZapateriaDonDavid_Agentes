import { booleano, comoObjeto, entero, fechaISO, soloDigitos, texto } from '../comun/normalizadores';
import type { FechaISO, Id } from '../comun/tipos';
import { REGLAS_NEGOCIO } from '../reglas/constantes';

export interface Sucursal {
  id: Id;
  nombre: string;
  domicilio: string;
  telefono: string;
  whatsapp: string;
  horario_atencion: string;
  /** SUP-03: tope de rebaja (0–50 %) que un vendedor puede aplicar en esta sucursal. */
  porcentaje_maximo_rebaja: number;
  activa: boolean;
  creado_en: FechaISO;
}

export type DatosSucursal = Omit<Sucursal, 'id' | 'creado_en'>;

export function normalizarSucursal(crudo: unknown): Sucursal {
  const o = comoObjeto(crudo, 'sucursal');
  return {
    id: texto(o.id),
    nombre: texto(o.nombre),
    domicilio: texto(o.domicilio),
    telefono: soloDigitos(o.telefono),
    whatsapp: soloDigitos(o.whatsapp ?? o.telefono),
    horario_atencion: texto(o.horario_atencion ?? o.horario),
    porcentaje_maximo_rebaja: entero(o.porcentaje_maximo_rebaja, REGLAS_NEGOCIO.PORCENTAJE_REBAJA_POR_DEFECTO),
    activa: booleano(o.activa, true),
    creado_en: fechaISO(o.creado_en),
  };
}

/** Enlace público de WhatsApp (`https://wa.me/52XXXXXXXXXX`), con mensaje opcional. */
export function enlaceWhatsApp(whatsapp: string, mensaje?: string): string {
  const base = `https://wa.me/52${soloDigitos(whatsapp)}`;
  return mensaje ? `${base}?text=${encodeURIComponent(mensaje)}` : base;
}
