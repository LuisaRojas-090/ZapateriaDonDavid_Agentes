import { aCentavos } from '../comun/dinero';
import type { AbonoApartado } from '../entidades/Apartado';
import type { DesgloseCaja } from '../entidades/CorteCaja';
import type { Devolucion } from '../entidades/Devolucion';
import type { FormaPago } from '../entidades/FormaPago';
import type { Venta } from '../entidades/Venta';

const suma = (montos: number[]) => montos.reduce((s, m) => s + aCentavos(m), 0) / 100;

/**
 * Desglose del corte de caja de un día (módulo 11). Recibe ya filtrados por sucursal y fecha:
 * ventas registradas, abonos (incluye anticipos) y devoluciones AUTORIZADAS ese día.
 */
export function calcularDesgloseCaja(ventas: Venta[], abonos: AbonoApartado[], devoluciones: Devolucion[]): DesgloseCaja {
  const ventasPor = (fp: FormaPago) => suma(ventas.filter((v) => v.forma_pago === fp).map((v) => v.total));
  const abonosPor = (fp: FormaPago) => suma(abonos.filter((a) => a.forma_pago === fp).map((a) => a.monto));

  const ventas_efectivo = ventasPor('EFECTIVO');
  const ventas_transferencia = ventasPor('TRANSFERENCIA');
  const ventas_terminal = ventasPor('TARJETA_TERMINAL');
  const abonos_efectivo = abonosPor('EFECTIVO');
  const abonos_transferencia = abonosPor('TRANSFERENCIA');
  const abonos_terminal = abonosPor('TARJETA_TERMINAL');
  const total_abonos = suma([abonos_efectivo, abonos_transferencia, abonos_terminal]);
  const total_devoluciones = suma(devoluciones.filter((d) => d.estado === 'AUTORIZADA').map((d) => d.monto));

  return {
    numero_ventas: ventas.length,
    ventas_efectivo,
    ventas_transferencia,
    ventas_terminal,
    abonos_efectivo,
    abonos_transferencia,
    abonos_terminal,
    total_abonos,
    total_devoluciones,
    efectivo_esperado: (aCentavos(ventas_efectivo) + aCentavos(abonos_efectivo) - aCentavos(total_devoluciones)) / 100,
    total_neto:
      (aCentavos(ventas_efectivo) +
        aCentavos(ventas_transferencia) +
        aCentavos(ventas_terminal) +
        aCentavos(total_abonos) -
        aCentavos(total_devoluciones)) /
      100,
  };
}

export function calcularDiferenciaCaja(efectivoContado: number, efectivoEsperado: number): number {
  return (aCentavos(efectivoContado) - aCentavos(efectivoEsperado)) / 100;
}
