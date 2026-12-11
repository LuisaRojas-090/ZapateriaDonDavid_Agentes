import type { Centavos } from '../comunes/dinero.js';
import {
  comoRegistro,
  leerDinero,
  leerEnum,
  leerFecha,
  leerTexto,
  leerTextoOpcional,
} from '../comunes/normalizacion.js';
import { METODOS_PAGO, type MetodoPago } from './venta.js';

/** Abono a un apartado. El anticipo inicial también se registra como el primer abono. */
export interface AbonoApartado {
  id: string;
  apartado_id: string;
  monto: Centavos;
  metodo_pago: MetodoPago;
  usuario_id: string;
  fecha: Date;
  operacion_offline_uuid: string | null;
}

export function normalizarAbonoApartado(valor: unknown): AbonoApartado {
  const r = comoRegistro(valor, 'AbonoApartado');
  return {
    id: leerTexto(r, 'id', 'AbonoApartado'),
    apartado_id: leerTexto(r, 'apartado_id', 'AbonoApartado'),
    monto: leerDinero(r, 'monto', 'AbonoApartado'),
    metodo_pago: leerEnum(r, 'metodo_pago', METODOS_PAGO, 'AbonoApartado'),
    usuario_id: leerTexto(r, 'usuario_id', 'AbonoApartado'),
    fecha: leerFecha(r, 'fecha', 'AbonoApartado'),
    operacion_offline_uuid: leerTextoOpcional(r, 'operacion_offline_uuid', 'AbonoApartado'),
  };
}
