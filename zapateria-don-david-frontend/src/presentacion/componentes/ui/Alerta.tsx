import type { ReactNode } from 'react';
import { Icono } from './Icono';
import { cx, ICONO_TONO } from './utilidades';

export type TonoAlerta = 'exito' | 'advertencia' | 'error' | 'info';

const TONOS: Record<TonoAlerta, string> = {
  exito: 'border-emerald-200 bg-emerald-50 text-emerald-800 [&_.icono-alerta]:text-emerald-600',
  advertencia: 'border-amber-200 bg-amber-50 text-amber-900 [&_.icono-alerta]:text-amber-500',
  error: 'border-rose-200 bg-rose-50 text-rose-800 [&_.icono-alerta]:text-rose-600',
  info: 'border-sky-200 bg-sky-50 text-sky-800 [&_.icono-alerta]:text-sky-600',
};

export interface AlertaProps {
  tono?: TonoAlerta;
  titulo?: ReactNode;
  children?: ReactNode;
  icono?: string;
  /** Acciones (botones o enlaces) a la derecha / abajo en móvil. */
  acciones?: ReactNode;
  alCerrar?: () => void;
  className?: string;
}

/** Mensaje en línea persistente (error de envío del formulario, aviso de modo local, reglas de negocio). */
export function Alerta({ tono = 'info', titulo, children, icono, acciones, alCerrar, className }: AlertaProps) {
  return (
    <div
      role={tono === 'error' || tono === 'advertencia' ? 'alert' : 'status'}
      className={cx('flex flex-col gap-3 rounded-lg border p-4 text-sm sm:flex-row sm:items-start', TONOS[tono], className)}
    >
      <div className="flex flex-1 items-start gap-3">
        <Icono nombre={icono ?? ICONO_TONO[tono]} relleno className="icono-alerta mt-px" />
        <div className="min-w-0 flex-1">
          {titulo && <p className="font-semibold">{titulo}</p>}
          {children && <div className={cx(titulo && 'mt-0.5', 'opacity-90')}>{children}</div>}
        </div>
      </div>
      {(acciones || alCerrar) && (
        <div className="flex shrink-0 items-center gap-2 pl-8 sm:pl-0 print:hidden">
          {acciones}
          {alCerrar && (
            <button
              type="button"
              onClick={alCerrar}
              aria-label="Cerrar aviso"
              className="rounded-lg p-1 opacity-70 transition-all duration-150 ease-in-out hover:bg-black/5 hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-current"
            >
              <Icono nombre="close" tamano="sm" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
