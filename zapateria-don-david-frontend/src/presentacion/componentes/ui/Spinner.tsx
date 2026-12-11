import { cx } from './utilidades';

export type TamanoSpinner = 'sm' | 'md' | 'lg';

const TAMANOS: Record<TamanoSpinner, string> = {
  sm: 'h-4 w-4 border-2',
  md: 'h-5 w-5 border-2',
  lg: 'h-8 w-8 border-[3px]',
};

export interface SpinnerProps {
  tamano?: TamanoSpinner;
  /** Texto para lectores de pantalla. */
  etiqueta?: string;
  className?: string;
}

/** Indicador de carga circular. Hereda el color del texto (`currentColor`). */
export function Spinner({ tamano = 'md', etiqueta = 'Cargando…', className }: SpinnerProps) {
  return (
    <span role="status" className={cx('inline-flex items-center', className)}>
      <span
        aria-hidden
        className={cx('inline-block animate-spin rounded-full border-current border-r-transparent', TAMANOS[tamano])}
      />
      <span className="sr-only">{etiqueta}</span>
    </span>
  );
}
