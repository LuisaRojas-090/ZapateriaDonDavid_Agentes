import { useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Boton } from './Boton';
import { Icono } from './Icono';
import { useDialogo } from './useDialogo';
import { cx } from './utilidades';

export type TamanoModal = 'sm' | 'md' | 'lg' | 'xl';

const ANCHOS: Record<TamanoModal, string> = {
  sm: 'sm:max-w-sm',
  md: 'sm:max-w-lg',
  lg: 'sm:max-w-2xl',
  xl: 'sm:max-w-4xl',
};

export interface ModalProps {
  abierto: boolean;
  alCerrar: () => void;
  titulo: ReactNode;
  descripcion?: ReactNode;
  /** Icono junto al título. */
  icono?: string;
  /** Clases del contenedor del icono (color de fondo/texto). */
  claseIcono?: string;
  tamano?: TamanoModal;
  /** Botones del pie (acción principal al final). */
  acciones?: ReactNode;
  /** Impide cerrar al hacer clic en el fondo (formularios con datos capturados). */
  cerrarConFondo?: boolean;
  /** Oculta el botón de cierre (X) mientras se procesa. */
  bloqueado?: boolean;
  children?: ReactNode;
}

/**
 * Contenedor flotante centrado con fondo `bg-slate-900/50 backdrop-blur-sm`, botón de cierre,
 * trampa de foco y animación de entrada (`animate__fadeInUp`, 300 ms). En móvil se ancla abajo.
 */
export function Modal({
  abierto,
  alCerrar,
  titulo,
  descripcion,
  icono,
  claseIcono = 'bg-brand-primary-50 text-brand-primary-700',
  tamano = 'md',
  acciones,
  cerrarConFondo = true,
  bloqueado = false,
  children,
}: ModalProps) {
  const panel = useRef<HTMLDivElement>(null);
  const idTitulo = useId();
  const idDescripcion = useId();
  const cerrar = () => {
    if (!bloqueado) alCerrar();
  };
  useDialogo(abierto, cerrar, panel);

  if (!abierto) return null;

  return createPortal(
    <div className="fixed inset-0 z-modal flex items-end justify-center sm:items-center sm:p-4 print:hidden" data-no-imprimir>
      <div
        aria-hidden
        className="animate__animated animate__fadeIn absolute inset-0 bg-slate-900/50 backdrop-blur-sm"
        onClick={() => cerrarConFondo && cerrar()}
      />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={idTitulo}
        aria-describedby={descripcion ? idDescripcion : undefined}
        tabIndex={-1}
        className={cx(
          'animate__animated animate__fadeInUp relative flex max-h-[92vh] w-full flex-col rounded-t-xl bg-white shadow-xl focus:outline-none sm:rounded-xl',
          ANCHOS[tamano],
        )}
      >
        <header className="flex items-start gap-3 px-6 pb-2 pt-6">
          {icono && (
            <span className={cx('flex h-10 w-10 shrink-0 items-center justify-center rounded-full', claseIcono)}>
              <Icono nombre={icono} tamano="lg" />
            </span>
          )}
          <div className="min-w-0 flex-1">
            <h2 id={idTitulo} className="text-lg font-semibold text-slate-900">
              {titulo}
            </h2>
            {descripcion && (
              <p id={idDescripcion} className="mt-1 text-sm text-slate-500">
                {descripcion}
              </p>
            )}
          </div>
          {!bloqueado && (
            <Boton variante="fantasma" tamano="sm" soloIcono="close" aria-label="Cerrar" onClick={cerrar} className="-mr-2 -mt-1 text-slate-500" />
          )}
        </header>
        {children && <div className="flex-1 overflow-y-auto px-6 py-4">{children}</div>}
        {acciones && (
          <footer className="flex flex-col-reverse gap-3 border-t border-slate-200 px-6 py-4 sm:flex-row sm:justify-end [&>button]:w-full sm:[&>button]:w-auto">
            {acciones}
          </footer>
        )}
      </div>
    </div>,
    document.body,
  );
}
