import { unoDeEstricto } from '../comun/normalizadores';

/** SUP-10: no hay cobro en línea; la tarjeta se cobra en una terminal física externa. */
export const FORMAS_PAGO = ['EFECTIVO', 'TRANSFERENCIA', 'TARJETA_TERMINAL'] as const;

export type FormaPago = (typeof FORMAS_PAGO)[number];

export const ETIQUETAS_FORMA_PAGO: Record<FormaPago, string> = {
  EFECTIVO: 'Efectivo',
  TRANSFERENCIA: 'Transferencia',
  TARJETA_TERMINAL: 'Tarjeta (terminal)',
};

export function normalizarFormaPago(valor: unknown, campo = 'forma_pago'): FormaPago {
  return unoDeEstricto(valor, FORMAS_PAGO, campo);
}
