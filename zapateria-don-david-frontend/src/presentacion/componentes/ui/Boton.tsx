import { useState, type ComponentPropsWithRef, type MouseEvent, type ReactNode } from 'react';
import { Icono } from './Icono';
import { Spinner } from './Spinner';
import { cx, FOCO_VISIBLE, TRANSICION_RAPIDA, type VarianteUi } from './utilidades';

export type TamanoBoton = 'sm' | 'md' | 'lg';

const VARIANTES: Record<VarianteUi, string> = {
  primario:
    'bg-brand-primary text-white shadow-sm hover:bg-brand-primary-800 active:bg-brand-primary-900 disabled:bg-brand-primary-300',
  acento:
    'bg-brand-accent-600 text-white shadow-sm hover:bg-brand-accent-700 active:bg-brand-accent-800 disabled:bg-brand-accent-300',
  secundario:
    'bg-white text-slate-800 border border-slate-300 shadow-sm hover:bg-slate-50 hover:border-slate-400 active:bg-slate-100 disabled:text-slate-400 disabled:bg-white',
  fantasma:
    'bg-transparent text-brand-primary-700 hover:bg-brand-primary-50 active:bg-brand-primary-100 disabled:text-slate-400 disabled:bg-transparent',
  peligro: 'bg-rose-600 text-white shadow-sm hover:bg-rose-700 active:bg-rose-800 disabled:bg-rose-300',
};

const TAMANOS: Record<TamanoBoton, string> = {
  sm: 'h-9 px-3 text-sm gap-1.5',
  md: 'h-10 px-4 text-sm gap-2',
  lg: 'h-11 px-5 text-base gap-2',
};

const TAMANOS_SOLO_ICONO: Record<TamanoBoton, string> = {
  sm: 'h-9 w-9',
  md: 'h-10 w-10',
  lg: 'h-11 w-11',
};

export interface BotonProps extends Omit<ComponentPropsWithRef<'button'>, 'onClick'> {
  variante?: VarianteUi;
  tamano?: TamanoBoton;
  /** Muestra spinner y bloquea el botón. */
  cargando?: boolean;
  textoCargando?: string;
  iconoInicio?: string;
  iconoFin?: string;
  /** Botón cuadrado solo con icono: requiere `aria-label`. */
  soloIcono?: string;
  anchoCompleto?: boolean;
  /**
   * Si devuelve una promesa, el botón entra en estado de carga hasta que se resuelva,
   * bloqueando el doble clic (evita ventas o abonos duplicados).
   */
  onClick?: (evento: MouseEvent<HTMLButtonElement>) => unknown;
  children?: ReactNode;
}

/**
 * Botón estándar. Variantes: primario, acento, secundario, fantasma, peligro.
 * Estados: default, hover, focus visible, active, disabled y loading.
 */
export function Boton({
  variante = 'primario',
  tamano = 'md',
  cargando = false,
  textoCargando,
  iconoInicio,
  iconoFin,
  soloIcono,
  anchoCompleto = false,
  disabled,
  type = 'button',
  className,
  onClick,
  children,
  ...resto
}: BotonProps) {
  const [ocupado, setOcupado] = useState(false);
  const enCarga = cargando || ocupado;
  const bloqueado = disabled || enCarga;

  async function manejarClic(evento: MouseEvent<HTMLButtonElement>) {
    if (bloqueado || !onClick) return;
    const resultado = onClick(evento);
    if (resultado instanceof Promise) {
      setOcupado(true);
      try {
        await resultado;
      } finally {
        setOcupado(false);
      }
    }
  }

  return (
    <button
      type={type}
      disabled={bloqueado}
      aria-busy={enCarga || undefined}
      aria-disabled={bloqueado || undefined}
      onClick={manejarClic}
      className={cx(
        'relative inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap rounded-lg font-semibold',
        TRANSICION_RAPIDA,
        FOCO_VISIBLE,
        'disabled:cursor-not-allowed disabled:shadow-none',
        enCarga && 'cursor-wait',
        VARIANTES[variante],
        soloIcono ? TAMANOS_SOLO_ICONO[tamano] : TAMANOS[tamano],
        anchoCompleto && 'w-full',
        'print:hidden',
        className,
      )}
      {...resto}
    >
      {enCarga ? (
        <Spinner tamano="sm" etiqueta={textoCargando ?? 'Procesando…'} />
      ) : soloIcono ? (
        <Icono nombre={soloIcono} />
      ) : (
        iconoInicio && <Icono nombre={iconoInicio} />
      )}
      {!soloIcono && <span>{enCarga && textoCargando ? textoCargando : children}</span>}
      {!soloIcono && !enCarga && iconoFin && <Icono nombre={iconoFin} />}
    </button>
  );
}
