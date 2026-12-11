import type { ReactNode } from 'react';
import { Icono } from './Icono';
import { cx, FOCO_VISIBLE, TRANSICION_RAPIDA } from './utilidades';

export interface ChipProps {
  children: ReactNode;
  activo?: boolean;
  icono?: string;
  /** Contador a la derecha (ej. número de resultados). */
  contador?: number;
  alPulsar?: () => void;
  /** Muestra una X para quitar el filtro. */
  alQuitar?: () => void;
  deshabilitado?: boolean;
  className?: string;
}

/** Etiqueta interactiva compacta para filtros rápidos (sucursal, talla, estado). */
export function Chip({ children, activo = false, icono, contador, alPulsar, alQuitar, deshabilitado, className }: ChipProps) {
  const clases = cx(
    'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-sm font-medium',
    TRANSICION_RAPIDA,
    activo
      ? 'border-brand-primary bg-brand-primary text-white hover:bg-brand-primary-800'
      : 'border-slate-300 bg-white text-slate-700 hover:border-slate-400 hover:bg-slate-50',
    deshabilitado && 'cursor-not-allowed opacity-50',
    className,
  );
  const interior = (
    <>
      {activo && !icono && <Icono nombre="check" tamano="sm" className="-ml-0.5" />}
      {icono && <Icono nombre={icono} tamano="sm" className="-ml-0.5" />}
      <span>{children}</span>
      {contador !== undefined && (
        <span className={cx('rounded-full px-1.5 text-xs tabular-nums', activo ? 'bg-white/20' : 'bg-slate-100 text-slate-600')}>{contador}</span>
      )}
    </>
  );

  if (alQuitar) {
    return (
      <span className={clases}>
        {interior}
        <button
          type="button"
          onClick={alQuitar}
          disabled={deshabilitado}
          aria-label={`Quitar filtro ${typeof children === 'string' ? children : ''}`.trim()}
          className={cx('-mr-1.5 rounded-full p-0.5', activo ? 'hover:bg-white/20' : 'hover:bg-slate-200', FOCO_VISIBLE)}
        >
          <Icono nombre="close" tamano="sm" />
        </button>
      </span>
    );
  }

  return (
    <button type="button" aria-pressed={activo} onClick={alPulsar} disabled={deshabilitado} className={cx(clases, FOCO_VISIBLE)}>
      {interior}
    </button>
  );
}

export interface OpcionChip<T extends string = string> {
  valor: T;
  etiqueta: ReactNode;
  icono?: string;
  contador?: number;
}

export interface ChipsProps<T extends string = string> {
  opciones: readonly OpcionChip<T>[];
  seleccion: readonly T[];
  onCambio: (seleccion: T[]) => void;
  /** Selección única (como pestañas) o múltiple. */
  multiple?: boolean;
  /** Agrega el chip "Todos" que limpia la selección. */
  textoTodos?: string;
  etiqueta?: string;
  className?: string;
}

/** Grupo de chips para filtrado rápido. En móvil se desplaza horizontalmente. */
export function Chips<T extends string = string>({ opciones, seleccion, onCambio, multiple = false, textoTodos, etiqueta, className }: ChipsProps<T>) {
  function alternar(valor: T) {
    const activo = seleccion.includes(valor);
    if (multiple) onCambio(activo ? seleccion.filter((v) => v !== valor) : [...seleccion, valor]);
    else onCambio(activo ? [] : [valor]);
  }

  return (
    <div role="group" aria-label={etiqueta} className={cx('-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] print:hidden', className)}>
      {textoTodos && (
        <Chip activo={seleccion.length === 0} alPulsar={() => onCambio([])}>
          {textoTodos}
        </Chip>
      )}
      {opciones.map((o) => (
        <Chip key={o.valor} activo={seleccion.includes(o.valor)} icono={o.icono} contador={o.contador} alPulsar={() => alternar(o.valor)}>
          {o.etiqueta}
        </Chip>
      ))}
    </div>
  );
}
