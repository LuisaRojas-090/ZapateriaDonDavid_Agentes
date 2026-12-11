import { useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Boton } from './Boton';
import { useDialogo } from './useDialogo';
import { cx } from './utilidades';

export interface CajonProps {
  abierto: boolean;
  alCerrar: () => void;
  titulo: ReactNode;
  /** `izquierda` para el menú de navegación móvil; `derecha` para filtros o detalle. */
  lado?: 'izquierda' | 'derecha';
  /** Fondo azul institucional (menú lateral) o blanco (paneles). */
  oscuro?: boolean;
  pie?: ReactNode;
  children: ReactNode;
  className?: string;
}

/**
 * Cajón lateral desplegable (drawer). Convierte el menú lateral fijo de escritorio en un panel
 * deslizable en pantallas `lg` hacia abajo. Animación de 300 ms con Animate.css.
 */
export function Cajon({ abierto, alCerrar, titulo, lado = 'izquierda', oscuro = false, pie, children, className }: CajonProps) {
  const panel = useRef<HTMLDivElement>(null);
  const idTitulo = useId();
  useDialogo(abierto, alCerrar, panel);
  if (!abierto) return null;

  return createPortal(
    <div className="fixed inset-0 z-cajon flex print:hidden" data-no-imprimir>
      <div aria-hidden className="animate__animated animate__fadeIn absolute inset-0 bg-slate-900/50 backdrop-blur-sm" onClick={alCerrar} />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={idTitulo}
        tabIndex={-1}
        className={cx(
          'animate__animated relative flex h-full w-[85vw] max-w-xs flex-col shadow-xl focus:outline-none',
          lado === 'izquierda' ? 'animate__slideInLeft mr-auto' : 'animate__slideInRight ml-auto',
          oscuro ? 'bg-brand-primary text-white' : 'bg-white text-slate-900',
          className,
        )}
      >
        <header className={cx('flex h-16 shrink-0 items-center justify-between gap-2 border-b px-4', oscuro ? 'border-white/10' : 'border-slate-200')}>
          <h2 id={idTitulo} className="truncate text-base font-semibold">
            {titulo}
          </h2>
          <Boton
            variante="fantasma"
            tamano="sm"
            soloIcono="close"
            aria-label="Cerrar menú"
            onClick={alCerrar}
            className={oscuro ? 'text-white hover:bg-white/10 active:bg-white/20' : 'text-slate-500'}
          />
        </header>
        <div className="flex-1 overflow-y-auto">{children}</div>
        {pie && <footer className={cx('shrink-0 border-t p-4', oscuro ? 'border-white/10' : 'border-slate-200')}>{pie}</footer>}
      </div>
    </div>,
    document.body,
  );
}
