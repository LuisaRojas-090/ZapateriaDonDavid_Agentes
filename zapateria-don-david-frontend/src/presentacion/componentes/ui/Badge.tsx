import type { ReactNode } from 'react';
import { presentarEstado } from './formatos';
import { Icono } from './Icono';
import { CLASES_TONO_SOLIDO, CLASES_TONO_SUAVE, cx, type TonoUi } from './utilidades';

export interface BadgeProps {
  tono?: TonoUi;
  icono?: string;
  /** Punto de color en lugar de icono. */
  punto?: boolean;
  tamano?: 'sm' | 'md';
  children: ReactNode;
  className?: string;
}

/** Insignia `rounded-full` con fondo translúcido semántico. */
export function Badge({ tono = 'neutro', icono, punto, tamano = 'md', children, className }: BadgeProps) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1 whitespace-nowrap rounded-full font-medium ring-1 ring-inset',
        tamano === 'sm' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-0.5 text-xs',
        CLASES_TONO_SUAVE[tono],
        'print:bg-transparent print:ring-slate-400',
        className,
      )}
    >
      {punto && <span aria-hidden className={cx('h-1.5 w-1.5 rounded-full', CLASES_TONO_SOLIDO[tono])} />}
      {icono && !punto && <Icono nombre={icono} tamano="sm" className="-ml-0.5" />}
      {children}
    </span>
  );
}

export interface BadgeEstadoProps {
  /** Estado operativo: `DISPONIBLE`, `STOCK_BAJO`, `AGOTADO`, `PENDIENTE`, `AUTORIZADO`, `PRECIO_FIJO`, etc. */
  estado: string;
  /** Sustituye la etiqueta por defecto. */
  etiqueta?: ReactNode;
  conIcono?: boolean;
  tamano?: 'sm' | 'md';
  className?: string;
}

/** Badge con etiqueta, tono e icono estandarizados para estados operativos. */
export function BadgeEstado({ estado, etiqueta, conIcono = true, tamano, className }: BadgeEstadoProps) {
  const p = presentarEstado(estado);
  return (
    <Badge tono={p.tono} icono={conIcono ? p.icono : undefined} tamano={tamano} className={className}>
      {etiqueta ?? p.etiqueta}
    </Badge>
  );
}
