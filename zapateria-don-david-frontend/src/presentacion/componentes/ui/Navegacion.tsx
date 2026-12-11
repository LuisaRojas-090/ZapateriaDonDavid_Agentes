import type { ReactNode } from 'react';
import { Icono } from './Icono';
import { cx, FOCO_VISIBLE, TRANSICION_RAPIDA } from './utilidades';

/**
 * Primitivas visuales de navegación. No dependen del enrutador: el agente de navegación
 * las envuelve con `NavLink` pasando `activo` y `alPulsar`, o usa `como` para renderizar el enlace.
 */

export interface ElementoNavegacionProps {
  icono: string;
  etiqueta: string;
  activo?: boolean;
  /** Contador (ej. traspasos pendientes, devoluciones por autorizar). */
  insignia?: number;
  alPulsar?: () => void;
  /** Para menús sobre fondo azul institucional. */
  oscuro?: boolean;
  /** Renderiza el elemento con un componente propio (ej. `NavLink`); recibe `className` y `children`. */
  como?: (props: { className: string; children: ReactNode; 'aria-current'?: 'page' }) => ReactNode;
}

/** Elemento del menú lateral (escritorio) o del cajón (móvil). */
export function ElementoNavegacion({ icono, etiqueta, activo = false, insignia, alPulsar, oscuro = true, como }: ElementoNavegacionProps) {
  const className = cx(
    'flex h-10 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium',
    TRANSICION_RAPIDA,
    FOCO_VISIBLE,
    oscuro
      ? activo
        ? 'bg-white/10 text-white shadow-[inset_3px_0_0] shadow-brand-accent-400'
        : 'text-brand-primary-100 hover:bg-white/5 hover:text-white'
      : activo
        ? 'bg-brand-primary-50 text-brand-primary-700'
        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
  );
  const children = (
    <>
      <Icono nombre={icono} relleno={activo} />
      <span className="flex-1 truncate text-left">{etiqueta}</span>
      {insignia !== undefined && insignia > 0 && (
        <span className="min-w-[1.25rem] rounded-full bg-brand-accent-600 px-1.5 text-center text-[11px] font-semibold leading-5 text-white tabular-nums">
          {insignia > 99 ? '99+' : insignia}
        </span>
      )}
    </>
  );
  if (como) return <>{como({ className, children, 'aria-current': activo ? 'page' : undefined })}</>;
  return (
    <button type="button" onClick={alPulsar} aria-current={activo ? 'page' : undefined} className={className}>
      {children}
    </button>
  );
}

export interface ElementoBarraInferior {
  clave: string;
  icono: string;
  etiqueta: string;
  activo?: boolean;
  insignia?: number;
  alPulsar: () => void;
}

export interface BarraNavegacionInferiorProps {
  /** Entre 3 y 5 accesos rápidos. */
  elementos: ElementoBarraInferior[];
  className?: string;
}

/** Barra inferior de accesos rápidos en pantallas `lg` hacia abajo. */
export function BarraNavegacionInferior({ elementos, className }: BarraNavegacionInferiorProps) {
  return (
    <nav
      aria-label="Accesos rápidos"
      data-no-imprimir
      className={cx(
        'fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-1px_3px_rgba(15,23,42,0.06)] backdrop-blur-sm lg:hidden print:hidden',
        className,
      )}
    >
      <ul className="mx-auto flex h-16 max-w-lg items-stretch justify-around">
        {elementos.map((e) => (
          <li key={e.clave} className="flex-1">
            <button
              type="button"
              onClick={e.alPulsar}
              aria-current={e.activo ? 'page' : undefined}
              className={cx(
                'relative flex h-full w-full flex-col items-center justify-center gap-0.5 text-[11px] font-medium',
                TRANSICION_RAPIDA,
                FOCO_VISIBLE,
                e.activo ? 'text-brand-primary-700' : 'text-slate-500 hover:text-slate-800',
              )}
            >
              <span className={cx('relative flex h-7 w-12 items-center justify-center rounded-full', TRANSICION_RAPIDA, e.activo && 'bg-brand-primary-50')}>
                <Icono nombre={e.icono} relleno={e.activo} />
                {e.insignia !== undefined && e.insignia > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 min-w-[1rem] rounded-full bg-brand-accent-600 px-1 text-center text-[10px] font-semibold leading-4 text-white">
                    {e.insignia > 9 ? '9+' : e.insignia}
                  </span>
                )}
              </span>
              <span className="truncate">{e.etiqueta}</span>
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
