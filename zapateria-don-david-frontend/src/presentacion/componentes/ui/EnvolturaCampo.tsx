import type { ReactNode } from 'react';
import { Icono } from './Icono';
import { cx } from './utilidades';

export interface EnvolturaCampoProps {
  id: string;
  etiqueta?: ReactNode;
  obligatorio?: boolean;
  ayuda?: ReactNode;
  error?: string | null;
  /** Reserva siempre el espacio del mensaje inferior para que el formulario no "salte". */
  reservarEspacioMensaje?: boolean;
  /** Contenido a la derecha de la etiqueta (contador, enlace). */
  extraEtiqueta?: ReactNode;
  className?: string;
  children: ReactNode;
}

export const idAyuda = (id: string) => `${id}-ayuda`;
export const idError = (id: string) => `${id}-error`;

/** `aria-describedby` correcto según existan ayuda y/o error. */
export function describirCampo(id: string, ayuda: unknown, error: unknown): string | undefined {
  const ids = [error ? idError(id) : null, ayuda ? idAyuda(id) : null].filter(Boolean);
  return ids.length ? ids.join(' ') : undefined;
}

/** Estructura común de los campos: etiqueta superior, control, ayuda y mensaje de error. */
export function EnvolturaCampo({
  id,
  etiqueta,
  obligatorio,
  ayuda,
  error,
  reservarEspacioMensaje = true,
  extraEtiqueta,
  className,
  children,
}: EnvolturaCampoProps) {
  return (
    <div className={cx('flex flex-col', className)}>
      {(etiqueta || extraEtiqueta) && (
        <div className="mb-1.5 flex items-center justify-between gap-2">
          {etiqueta && (
            <label htmlFor={id} className="text-sm font-medium text-slate-700">
              {etiqueta}
              {obligatorio && (
                <span className="ml-0.5 text-rose-600" aria-hidden>
                  *
                </span>
              )}
              {obligatorio && <span className="sr-only"> (obligatorio)</span>}
            </label>
          )}
          {extraEtiqueta && <div className="text-xs text-slate-500">{extraEtiqueta}</div>}
        </div>
      )}
      {children}
      <div className={cx('mt-1 text-xs leading-snug', reservarEspacioMensaje && 'min-h-[1.125rem]')}>
        {error ? (
          <p id={idError(id)} role="alert" className="flex items-start gap-1 font-medium text-rose-600">
            <Icono nombre="error" tamano="sm" className="mt-px" />
            <span>{error}</span>
          </p>
        ) : ayuda ? (
          <p id={idAyuda(id)} className="text-slate-500">
            {ayuda}
          </p>
        ) : null}
      </div>
    </div>
  );
}
