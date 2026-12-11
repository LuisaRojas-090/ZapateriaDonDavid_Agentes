import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icono } from './Icono';
import { cx } from './utilidades';

export type TipoToast = 'exito' | 'error' | 'advertencia' | 'info';

export interface Toast {
  id: number;
  tipo: TipoToast;
  titulo: string;
  mensaje?: string;
  /** Milisegundos antes del autocierre. `0` = permanece hasta cerrarlo. */
  duracion: number;
}

export type NuevoToast = Omit<Toast, 'id' | 'duracion'> & { duracion?: number };

const ESTILOS: Record<TipoToast, { icono: string; color: string; barra: string }> = {
  exito: { icono: 'check_circle', color: 'text-emerald-600', barra: 'bg-emerald-600' },
  error: { icono: 'error', color: 'text-rose-600', barra: 'bg-rose-600' },
  advertencia: { icono: 'warning', color: 'text-amber-500', barra: 'bg-amber-500' },
  info: { icono: 'info', color: 'text-sky-600', barra: 'bg-sky-600' },
};

const DURACION_POR_TIPO: Record<TipoToast, number> = { exito: 4000, info: 5000, advertencia: 6000, error: 7000 };

interface ApiToast {
  mostrar: (toast: NuevoToast) => number;
  exito: (titulo: string, mensaje?: string) => number;
  error: (titulo: string, mensaje?: string) => number;
  advertencia: (titulo: string, mensaje?: string) => number;
  info: (titulo: string, mensaje?: string) => number;
  cerrar: (id: number) => void;
}

const ContextoToast = createContext<ApiToast | null>(null);

/** Hook para lanzar notificaciones: `const toast = useToast(); toast.exito('Venta registrada')`. */
export function useToast(): ApiToast {
  const api = useContext(ContextoToast);
  if (!api) throw new Error('useToast debe usarse dentro de <ProveedorToast>.');
  return api;
}

/** Proveedor de notificaciones. Se coloca una sola vez en la raíz de la aplicación. */
export function ProveedorToast({ children, maximo = 4 }: { children: ReactNode; maximo?: number }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const siguienteId = useRef(1);

  const cerrar = useCallback((id: number) => setToasts((prev) => prev.filter((t) => t.id !== id)), []);

  const mostrar = useCallback(
    (nuevo: NuevoToast) => {
      const id = siguienteId.current++;
      const toast: Toast = { duracion: DURACION_POR_TIPO[nuevo.tipo], ...nuevo, id };
      setToasts((prev) => [...prev, toast].slice(-maximo));
      return id;
    },
    [maximo],
  );

  const api = useMemo<ApiToast>(
    () => ({
      mostrar,
      cerrar,
      exito: (titulo, mensaje) => mostrar({ tipo: 'exito', titulo, mensaje }),
      error: (titulo, mensaje) => mostrar({ tipo: 'error', titulo, mensaje }),
      advertencia: (titulo, mensaje) => mostrar({ tipo: 'advertencia', titulo, mensaje }),
      info: (titulo, mensaje) => mostrar({ tipo: 'info', titulo, mensaje }),
    }),
    [mostrar, cerrar],
  );

  return (
    <ContextoToast.Provider value={api}>
      {children}
      {createPortal(
        <div
          aria-live="polite"
          aria-relevant="additions"
          data-no-imprimir
          className="pointer-events-none fixed inset-x-0 top-0 z-toast flex flex-col items-center gap-3 p-4 sm:items-end sm:p-6 print:hidden"
        >
          {toasts.map((t) => (
            <NotificacionToast key={t.id} toast={t} alCerrar={() => cerrar(t.id)} />
          ))}
        </div>,
        document.body,
      )}
    </ContextoToast.Provider>
  );
}

export interface NotificacionToastProps {
  toast: Omit<Toast, 'id'>;
  alCerrar: () => void;
}

/** Alerta flotante con icono semántico, autocierre configurable y pausa al pasar el cursor. */
export function NotificacionToast({ toast, alCerrar }: NotificacionToastProps) {
  const [pausado, setPausado] = useState(false);
  const estilo = ESTILOS[toast.tipo];
  const cerrarRef = useRef(alCerrar);
  cerrarRef.current = alCerrar;

  useEffect(() => {
    if (!toast.duracion || pausado) return;
    const temporizador = window.setTimeout(() => cerrarRef.current(), toast.duracion);
    return () => window.clearTimeout(temporizador);
  }, [toast.duracion, pausado]);

  return (
    <div
      role={toast.tipo === 'error' ? 'alert' : 'status'}
      onMouseEnter={() => setPausado(true)}
      onMouseLeave={() => setPausado(false)}
      className="animate__animated animate__fadeInUp pointer-events-auto relative w-full max-w-sm overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl"
    >
      <span aria-hidden className={cx('absolute inset-y-0 left-0 w-1', estilo.barra)} />
      <div className="flex items-start gap-3 py-3.5 pl-5 pr-3">
        <Icono nombre={estilo.icono} relleno className={cx('mt-0.5', estilo.color)} />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-900">{toast.titulo}</p>
          {toast.mensaje && <p className="mt-0.5 text-sm text-slate-600">{toast.mensaje}</p>}
        </div>
        <button
          type="button"
          onClick={alCerrar}
          aria-label="Cerrar notificación"
          className="rounded-md p-1 text-slate-400 transition-all duration-150 ease-in-out hover:bg-slate-100 hover:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary-400"
        >
          <Icono nombre="close" tamano="sm" />
        </button>
      </div>
    </div>
  );
}
