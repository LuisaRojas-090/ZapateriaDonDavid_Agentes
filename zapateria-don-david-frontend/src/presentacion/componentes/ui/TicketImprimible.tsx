import type { ReactNode } from 'react';
import { formatearFechaHora, formatearMoneda } from './formatos';
import { cx } from './utilidades';

export interface RenglonTicket {
  descripcion: ReactNode;
  /** Línea secundaria (talla, color, código). */
  detalle?: ReactNode;
  cantidad?: number;
  importe: number;
}

export interface TotalTicket {
  etiqueta: ReactNode;
  importe: number;
  destacado?: boolean;
}

export interface TicketImprimibleProps {
  /** `Ticket de venta`, `Comprobante de apartado`, `Corte de caja`. */
  titulo: string;
  folio?: string;
  fecha?: Date | string;
  sucursal?: ReactNode;
  /** Datos adicionales en pares etiqueta/valor (cajero, cliente, forma de pago). */
  datos?: { etiqueta: ReactNode; valor: ReactNode }[];
  renglones?: RenglonTicket[];
  totales?: TotalTicket[];
  /** Contenido libre (tabla de corte, saldo de apartado). */
  children?: ReactNode;
  /** Mensaje al pie. */
  pie?: ReactNode;
  /** `termico` (80 mm) o `carta`. */
  formato?: 'termico' | 'carta';
  className?: string;
}

function Separador() {
  return <div aria-hidden className="my-2 border-t border-dashed border-slate-400" />;
}

/**
 * Comprobante interno (no fiscal) monoespaciado y tabular, optimizado para impresión térmica
 * de 80 mm o tamaño carta. En pantalla se ve como vista previa; al imprimir se muestra solo.
 */
export function TicketImprimible({
  titulo,
  folio,
  fecha,
  sucursal,
  datos = [],
  renglones = [],
  totales = [],
  children,
  pie = 'Comprobante interno sin validez fiscal. Gracias por su compra.',
  formato = 'termico',
  className,
}: TicketImprimibleProps) {
  return (
    <article
      className={cx(
        'mx-auto bg-white font-mono text-[12px] leading-snug text-slate-900 tabular-nums',
        'rounded-xl border border-slate-200 p-5 shadow-sm',
        'print:m-0 print:rounded-none print:border-0 print:p-0 print:text-black print:shadow-none',
        formato === 'termico' ? 'max-w-ticket print:w-[72mm] print:max-w-none' : 'max-w-2xl print:max-w-none',
        className,
      )}
    >
      <header className="text-center">
        <p className="font-sans text-sm font-bold uppercase tracking-wide">Zapatería Don David</p>
        {sucursal && <p className="mt-0.5">{sucursal}</p>}
        <p className="mt-2 font-semibold uppercase">{titulo}</p>
        {(folio || fecha) && (
          <p className="mt-0.5">
            {folio && <span>Folio: {folio}</span>}
            {folio && fecha && <span> · </span>}
            {fecha && <span>{formatearFechaHora(fecha)}</span>}
          </p>
        )}
      </header>

      {datos.length > 0 && (
        <>
          <Separador />
          <dl className="space-y-0.5">
            {datos.map((d, i) => (
              <div key={i} className="flex justify-between gap-2">
                <dt className="shrink-0">{d.etiqueta}:</dt>
                <dd className="text-right">{d.valor}</dd>
              </div>
            ))}
          </dl>
        </>
      )}

      {renglones.length > 0 && (
        <>
          <Separador />
          <table className="w-full">
            <thead>
              <tr className="text-left">
                <th className="w-8 pb-1 font-semibold">Cant</th>
                <th className="pb-1 font-semibold">Descripción</th>
                <th className="pb-1 text-right font-semibold">Importe</th>
              </tr>
            </thead>
            <tbody>
              {renglones.map((r, i) => (
                <tr key={i} className="align-top">
                  <td className="py-0.5">{r.cantidad ?? 1}</td>
                  <td className="py-0.5 pr-2">
                    {r.descripcion}
                    {r.detalle && <span className="block text-[11px] text-slate-600 print:text-black">{r.detalle}</span>}
                  </td>
                  <td className="whitespace-nowrap py-0.5 text-right">{formatearMoneda(r.importe, { conCodigo: false })}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      {children && (
        <>
          <Separador />
          <div className="evitar-corte">{children}</div>
        </>
      )}

      {totales.length > 0 && (
        <>
          <Separador />
          <dl className="space-y-0.5">
            {totales.map((t, i) => (
              <div key={i} className={cx('flex justify-between gap-2', t.destacado && 'text-[14px] font-bold')}>
                <dt>{t.etiqueta}</dt>
                <dd className="whitespace-nowrap">{formatearMoneda(t.importe, { conCodigo: false })}</dd>
              </div>
            ))}
          </dl>
        </>
      )}

      {pie && (
        <>
          <Separador />
          <footer className="text-center text-[11px]">{pie}</footer>
        </>
      )}
    </article>
  );
}

/**
 * Envoltura de pantalla de impresión: oculta todo lo demás al imprimir.
 * Uso: `<ZonaImpresion><TicketImprimible … /></ZonaImpresion>` y `window.print()`.
 */
export function ZonaImpresion({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx('zona-impresion', className)}>{children}</div>;
}
