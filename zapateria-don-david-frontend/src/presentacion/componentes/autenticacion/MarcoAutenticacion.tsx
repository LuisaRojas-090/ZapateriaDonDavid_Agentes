import type { ReactNode } from 'react';
import { Icono, Tarjeta } from '@/presentacion/componentes/ui';

/** Logotipo institucional de Zapatería Don David. */
export function LogotipoDonDavid({ compacto = false }: { compacto?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-brand-primary text-white shadow-sm">
        <Icono nombre="steps" tamano="lg" />
      </span>
      {!compacto && (
        <div className="leading-tight">
          <p className="text-lg font-bold text-brand-primary">Zapatería Don David</p>
          <p className="text-xs font-medium uppercase tracking-wider text-brand-accent-700">Sistema interno</p>
        </div>
      )}
    </div>
  );
}

export interface MarcoAutenticacionProps {
  titulo: ReactNode;
  subtitulo?: ReactNode;
  children: ReactNode;
  pie?: ReactNode;
  /** Ancho de la tarjeta: `sm` para acceso, `lg` para registro. */
  ancho?: 'sm' | 'lg';
}

/** Pantalla centrada con tarjeta institucional para las vistas públicas de acceso. */
export function MarcoAutenticacion({ titulo, subtitulo, children, pie, ancho = 'sm' }: MarcoAutenticacionProps) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-br from-brand-primary-50 via-slate-50 to-brand-accent-50 px-4 py-10">
      <div className={ancho === 'sm' ? 'w-full max-w-md' : 'w-full max-w-3xl'}>
        <div className="mb-6 flex justify-center">
          <LogotipoDonDavid />
        </div>
        <Tarjeta className="animate__animated animate__fadeIn shadow-md [--animate-duration:300ms]">
          <header className="mb-6 text-center">
            <h1 className="text-xl font-bold text-slate-900">{titulo}</h1>
            {subtitulo && <p className="mt-1 text-sm text-slate-500">{subtitulo}</p>}
          </header>
          {children}
        </Tarjeta>
        {pie && <div className="mt-6 text-center text-sm text-slate-500">{pie}</div>}
      </div>
    </main>
  );
}
