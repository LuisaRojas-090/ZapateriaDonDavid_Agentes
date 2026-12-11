import { useId, type ComponentPropsWithRef, type ReactNode } from 'react';
import { idError } from './EnvolturaCampo';
import { Icono } from './Icono';
import { cx, TRANSICION_RAPIDA } from './utilidades';

export interface CasillaVerificacionProps extends Omit<ComponentPropsWithRef<'input'>, 'type' | 'onChange' | 'ref'> {
  etiqueta: ReactNode;
  descripcion?: ReactNode;
  /** `casilla` (checkbox) o `interruptor` (switch, ej. `precio_fijo`, visible en catálogo). */
  estilo?: 'casilla' | 'interruptor';
  error?: string | null;
  /** Estado intermedio de la casilla (selección parcial de filas). */
  indeterminado?: boolean;
  onCambio?: (marcado: boolean) => void;
  onChange?: ComponentPropsWithRef<'input'>['onChange'];
}

/** Checkbox o switch personalizado, accesible con teclado y lector de pantalla. */
export function CasillaVerificacion({
  etiqueta,
  descripcion,
  estilo = 'casilla',
  error,
  indeterminado,
  onCambio,
  onChange,
  id: idPropio,
  disabled,
  checked,
  className,
  ...resto
}: CasillaVerificacionProps) {
  const idGenerado = useId();
  const id = idPropio ?? idGenerado;
  const idDescripcion = descripcion ? `${id}-desc` : undefined;
  const esInterruptor = estilo === 'interruptor';

  return (
    <div className={cx('flex flex-col', className)}>
      <label
        htmlFor={id}
        className={cx(
          'group inline-flex items-start gap-3',
          disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
          esInterruptor && 'justify-between',
        )}
      >
        <input
          id={id}
          type="checkbox"
          role={esInterruptor ? 'switch' : undefined}
          className="peer sr-only"
          disabled={disabled}
          checked={checked}
          ref={(el) => {
            if (el) el.indeterminate = Boolean(indeterminado);
          }}
          aria-invalid={error ? true : undefined}
          aria-describedby={[idDescripcion, error ? idError(id) : null].filter(Boolean).join(' ') || undefined}
          onChange={(e) => {
            onChange?.(e);
            onCambio?.(e.target.checked);
          }}
          {...resto}
        />
        {esInterruptor ? (
          <span
            aria-hidden
            className={cx(
              'relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full bg-slate-300',
              TRANSICION_RAPIDA,
              'peer-checked:bg-brand-primary peer-focus-visible:ring-2 peer-focus-visible:ring-brand-primary-400 peer-focus-visible:ring-offset-2',
              'group-hover:bg-slate-400 peer-checked:group-hover:bg-brand-primary-800',
              'after:absolute after:left-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow-sm after:transition-all after:duration-150',
              'peer-checked:after:translate-x-5',
              error && 'ring-2 ring-rose-500',
            )}
          />
        ) : (
          <span
            aria-hidden
            className={cx(
              'mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded border bg-white text-white',
              TRANSICION_RAPIDA,
              error ? 'border-rose-500 ring-1 ring-rose-500' : 'border-slate-300 group-hover:border-brand-primary-400',
              'peer-checked:border-brand-primary peer-checked:bg-brand-primary',
              'peer-indeterminate:border-brand-primary peer-indeterminate:bg-brand-primary',
              'peer-focus-visible:ring-2 peer-focus-visible:ring-brand-primary-400 peer-focus-visible:ring-offset-2',
              '[&>span]:opacity-0 peer-checked:[&>span]:opacity-100 peer-indeterminate:[&>span]:opacity-100',
            )}
          >
            <Icono nombre={indeterminado ? 'remove' : 'check'} tamano="sm" className="font-bold" />
          </span>
        )}
        <span className={cx('min-w-0', esInterruptor && 'order-first flex-1')}>
          <span className="block text-sm font-medium text-slate-800">{etiqueta}</span>
          {descripcion && (
            <span id={idDescripcion} className="mt-0.5 block text-xs text-slate-500">
              {descripcion}
            </span>
          )}
        </span>
      </label>
      {error && (
        <p id={idError(id)} role="alert" className="mt-1 flex items-center gap-1 text-xs font-medium text-rose-600">
          <Icono nombre="error" tamano="sm" /> {error}
        </p>
      )}
    </div>
  );
}
