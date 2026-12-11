import type { HTMLAttributes } from 'react';
import { cx } from './utilidades';

export type TamanoIcono = 'sm' | 'md' | 'lg' | 'xl';

const TAMANOS: Record<TamanoIcono, string> = {
  sm: 'text-[16px] w-4 h-4',
  md: 'text-[20px] w-5 h-5', // tamaño normalizado del sistema
  lg: 'text-[24px] w-6 h-6',
  xl: 'text-[48px] w-12 h-12',
};

export interface IconoProps extends Omit<HTMLAttributes<HTMLSpanElement>, 'children'> {
  /** Nombre del símbolo de Google Fonts (ej. `search`, `shopping_bag`). */
  nombre: string;
  tamano?: TamanoIcono;
  relleno?: boolean;
  /** Si se indica, el icono es informativo y se anuncia a lectores de pantalla. Si no, es decorativo. */
  etiqueta?: string;
}

/** Icono de Google Fonts (Material Symbols Outlined). Uso exclusivo en todo el sistema. */
export function Icono({ nombre, tamano = 'md', relleno = false, etiqueta, className, ...resto }: IconoProps) {
  return (
    <span
      className={cx(
        'material-symbols-outlined inline-flex items-center justify-center overflow-hidden',
        TAMANOS[tamano],
        relleno && 'icono-relleno',
        className,
      )}
      aria-hidden={etiqueta ? undefined : true}
      role={etiqueta ? 'img' : undefined}
      aria-label={etiqueta}
      {...resto}
    >
      {nombre}
    </span>
  );
}
