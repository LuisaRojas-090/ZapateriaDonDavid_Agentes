import type { ReactNode } from 'react';
import { CLASES_TONO_SOLIDO, cx, type TonoUi } from './utilidades';

export interface BarraProgresoProps {
  /** Valor actual (ej. total abonado o existencias). */
  valor: number;
  /** Valor que representa el 100 % (ej. precio del apartado o stock máximo). */
  maximo?: number;
  etiqueta?: ReactNode;
  /** Texto a la derecha de la etiqueta; por defecto el porcentaje. */
  detalle?: ReactNode;
  mostrarPorcentaje?: boolean;
  /** Tono fijo. Si no se indica, se usa `umbrales`. */
  tono?: TonoUi;
  /**
   * Tono automático por porcentaje: `abono` (más es mejor: ámbar → azul → verde)
   * o `stock` (poco es malo: rojo → ámbar → verde).
   */
  umbrales?: 'abono' | 'stock';
  tamano?: 'sm' | 'md' | 'lg';
  className?: string;
}

const ALTURAS = { sm: 'h-1.5', md: 'h-2.5', lg: 'h-4' } as const;

function tonoAutomatico(pct: number, umbrales: 'abono' | 'stock'): TonoUi {
  if (umbrales === 'stock') return pct <= 15 ? 'error' : pct <= 35 ? 'advertencia' : 'exito';
  return pct >= 100 ? 'exito' : pct >= 50 ? 'primario' : 'advertencia';
}

/**
 * Indicador horizontal porcentual para avance de abonos y niveles de stock.
 * Sustituye a cualquier gráfica estadística (excluidas del sistema).
 */
export function BarraProgreso({
  valor,
  maximo = 100,
  etiqueta,
  detalle,
  mostrarPorcentaje = true,
  tono,
  umbrales = 'abono',
  tamano = 'md',
  className,
}: BarraProgresoProps) {
  const pct = maximo > 0 ? Math.min(100, Math.max(0, (valor / maximo) * 100)) : 0;
  const pctTexto = `${Math.round(pct)} %`;
  const color = tono ?? tonoAutomatico(pct, umbrales);

  return (
    <div className={cx('w-full', className)}>
      {(etiqueta || detalle || mostrarPorcentaje) && (
        <div className="mb-1.5 flex items-baseline justify-between gap-2 text-sm">
          {etiqueta && <span className="font-medium text-slate-700">{etiqueta}</span>}
          <span className="ml-auto tabular-nums text-slate-500">{detalle ?? (mostrarPorcentaje ? pctTexto : null)}</span>
        </div>
      )}
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(pct)}
        aria-valuetext={pctTexto}
        aria-label={typeof etiqueta === 'string' ? etiqueta : undefined}
        className={cx('w-full overflow-hidden rounded-full bg-slate-200 print:border print:border-slate-400', ALTURAS[tamano])}
      >
        <div
          className={cx('h-full rounded-full transition-all duration-300 ease-in-out print:bg-slate-700', CLASES_TONO_SOLIDO[color])}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
