/** Redondea a 2 decimales (centavos) evitando errores de punto flotante. */
export function redondearMoneda(valor: number): number {
  return Math.round((valor + Number.EPSILON) * 100) / 100;
}

/** Convierte a centavos enteros para comparar o acumular sin errores de redondeo. */
export function aCentavos(valor: number): number {
  return Math.round(valor * 100);
}

export function tieneMaxDosDecimales(valor: number): boolean {
  return Math.abs(Math.round(valor * 100) - valor * 100) < 1e-6;
}

const formatoMoneda = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });

/** Texto de moneda para mensajes del dominio (`$1,234.50`). */
export function textoMoneda(valor: number): string {
  return formatoMoneda.format(valor);
}
