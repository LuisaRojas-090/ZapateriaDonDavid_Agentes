import type { ComponentPropsWithRef, ReactNode } from 'react';
import { Icono } from './Icono';
import { cx, FOCO_VISIBLE, TRANSICION_RAPIDA } from './utilidades';

export interface TarjetaProps extends Omit<ComponentPropsWithRef<'section'>, 'title'> {
  titulo?: ReactNode;
  subtitulo?: ReactNode;
  icono?: string;
  /** Acciones en la esquina superior derecha. */
  acciones?: ReactNode;
  /** Pie con borde superior (totales, botones). */
  pie?: ReactNode;
  /** Sin padding interno, para tablas a sangre. */
  sinRelleno?: boolean;
  /** Resalta la tarjeta al pasar el cursor (tarjetas clicables del catálogo). */
  interactiva?: boolean;
}

/** Contenedor blanco con borde fino, sombra ligera y padding estándar (`p-6`). */
export function Tarjeta({
  titulo,
  subtitulo,
  icono,
  acciones,
  pie,
  sinRelleno = false,
  interactiva = false,
  className,
  children,
  ...resto
}: TarjetaProps) {
  const conEncabezado = titulo || subtitulo || acciones;
  return (
    <section
      className={cx(
        'rounded-xl border border-slate-200 bg-white shadow-sm print:border-slate-400 print:shadow-none',
        interactiva && cx('cursor-pointer hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md', TRANSICION_RAPIDA, FOCO_VISIBLE),
        className,
      )}
      {...resto}
    >
      {conEncabezado && (
        <header className={cx('flex items-start justify-between gap-4', sinRelleno ? 'border-b border-slate-200 px-6 py-4' : 'px-6 pt-6')}>
          <div className="flex min-w-0 items-start gap-3">
            {icono && (
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-primary-50 text-brand-primary-700">
                <Icono nombre={icono} />
              </span>
            )}
            <div className="min-w-0">
              {titulo && <h2 className="text-base font-semibold text-slate-900">{titulo}</h2>}
              {subtitulo && <p className="mt-0.5 text-sm text-slate-500">{subtitulo}</p>}
            </div>
          </div>
          {acciones && <div className="flex shrink-0 items-center gap-2 print:hidden">{acciones}</div>}
        </header>
      )}
      <div className={cx(!sinRelleno && (conEncabezado ? 'px-6 pb-6 pt-4' : 'p-6'))}>{children}</div>
      {pie && <footer className="rounded-b-xl border-t border-slate-200 bg-slate-50/60 px-6 py-4">{pie}</footer>}
    </section>
  );
}

export interface TarjetaKpiProps {
  etiqueta: ReactNode;
  valor: ReactNode;
  icono?: string;
  detalle?: ReactNode;
  tono?: 'primario' | 'acento' | 'exito' | 'advertencia' | 'error';
  className?: string;
}

const TONOS_KPI: Record<NonNullable<TarjetaKpiProps['tono']>, string> = {
  primario: 'bg-brand-primary-50 text-brand-primary-700',
  acento: 'bg-brand-accent-50 text-brand-accent-700',
  exito: 'bg-emerald-50 text-emerald-700',
  advertencia: 'bg-amber-50 text-amber-700',
  error: 'bg-rose-50 text-rose-700',
};

/** Cifra clave (ventas del día, efectivo en caja). Sustituye a cualquier gráfica. */
export function TarjetaKpi({ etiqueta, valor, icono, detalle, tono = 'primario', className }: TarjetaKpiProps) {
  return (
    <div className={cx('rounded-xl border border-slate-200 bg-white p-5 shadow-sm print:shadow-none', className)}>
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium text-slate-500">{etiqueta}</p>
        {icono && (
          <span className={cx('flex h-9 w-9 items-center justify-center rounded-lg', TONOS_KPI[tono])}>
            <Icono nombre={icono} />
          </span>
        )}
      </div>
      <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">{valor}</p>
      {detalle && <p className="mt-1 text-xs text-slate-500">{detalle}</p>}
    </div>
  );
}
