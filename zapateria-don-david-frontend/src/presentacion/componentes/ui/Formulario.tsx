import type { ComponentPropsWithRef, ReactNode } from 'react';
import { cx } from './utilidades';

export interface FormularioProps extends ComponentPropsWithRef<'form'> {
  /** Columnas en escritorio para formularios largos (los campos se apilan en móvil). */
  columnas?: 1 | 2 | 3;
}

/** Formulario estándar: alineación vertical uniforme (`space-y-4`) o rejilla responsiva. */
export function Formulario({ columnas = 1, className, children, noValidate = true, ...resto }: FormularioProps) {
  return (
    <form
      noValidate={noValidate}
      className={cx(
        columnas === 1 ? 'space-y-4' : 'grid grid-cols-1 gap-x-4 gap-y-4',
        columnas === 2 && 'md:grid-cols-2',
        columnas === 3 && 'md:grid-cols-2 lg:grid-cols-3',
        className,
      )}
      {...resto}
    >
      {children}
    </form>
  );
}

export interface SeccionFormularioProps {
  titulo: ReactNode;
  descripcion?: ReactNode;
  children: ReactNode;
  className?: string;
}

/** Agrupa campos relacionados con un subtítulo. Ocupa todo el ancho en formularios de varias columnas. */
export function SeccionFormulario({ titulo, descripcion, children, className }: SeccionFormularioProps) {
  return (
    <fieldset className={cx('col-span-full space-y-4', className)}>
      <legend className="mb-1">
        <span className="block text-base font-semibold text-slate-900">{titulo}</span>
        {descripcion && <span className="mt-0.5 block text-sm text-slate-500">{descripcion}</span>}
      </legend>
      {children}
    </fieldset>
  );
}

export interface BarraAccionesFormularioProps {
  children: ReactNode;
  /** Contenido alineado a la izquierda (ej. botón Eliminar, texto de ayuda). */
  inicio?: ReactNode;
  /** Fija la barra al pie de la pantalla en móvil. */
  fija?: boolean;
  className?: string;
}

/** Barra de acciones al pie del formulario: acción principal a la derecha, apiladas en móvil. */
export function BarraAccionesFormulario({ children, inicio, fija = false, className }: BarraAccionesFormularioProps) {
  return (
    <div
      className={cx(
        'col-span-full flex flex-col-reverse gap-3 border-t border-slate-200 pt-4 sm:flex-row sm:items-center sm:justify-between',
        fija && 'sticky bottom-0 -mx-6 bg-white/95 px-6 pb-4 backdrop-blur-sm',
        'print:hidden',
        className,
      )}
    >
      <div className="flex flex-col gap-3 sm:flex-row">{inicio}</div>
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end [&>button]:w-full sm:[&>button]:w-auto">
        {children}
      </div>
    </div>
  );
}
