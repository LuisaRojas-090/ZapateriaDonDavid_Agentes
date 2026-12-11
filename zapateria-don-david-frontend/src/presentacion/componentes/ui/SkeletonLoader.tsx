import { cx } from './utilidades';

export interface SkeletonProps {
  className?: string;
  /** `rounded-full` para avatares o chips. */
  circular?: boolean;
}

/** Bloque gris animado que reserva el espacio de un contenido en carga. */
export function Skeleton({ className, circular }: SkeletonProps) {
  return <span aria-hidden className={cx('block animate-pulse bg-slate-200', circular ? 'rounded-full' : 'rounded-md', className)} />;
}

export interface SkeletonLoaderProps {
  /** `tabla` (filas), `tarjetas` (rejilla), `lista`, `formulario` o `kpi`. */
  variante?: 'tabla' | 'tarjetas' | 'lista' | 'formulario' | 'kpi';
  filas?: number;
  columnas?: number;
  etiqueta?: string;
  className?: string;
}

/** Esqueletos de carga obligatorios mientras se resuelven consultas. */
export function SkeletonLoader({ variante = 'tabla', filas = 5, columnas = 4, etiqueta = 'Cargando información…', className }: SkeletonLoaderProps) {
  const indices = Array.from({ length: filas }, (_, i) => i);
  return (
    <div role="status" aria-busy="true" className={cx('w-full', className)}>
      <span className="sr-only">{etiqueta}</span>
      {variante === 'tabla' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="flex gap-4 border-b border-slate-200 bg-slate-50 px-4 py-3">
            {Array.from({ length: columnas }, (_, c) => (
              <Skeleton key={c} className="h-3 flex-1" />
            ))}
          </div>
          {indices.map((f) => (
            <div key={f} className="flex items-center gap-4 border-b border-slate-100 px-4 py-4 last:border-0">
              {Array.from({ length: columnas }, (_, c) => (
                <Skeleton key={c} className={cx('h-3.5 flex-1', c === 0 && 'max-w-[40%]')} />
              ))}
            </div>
          ))}
        </div>
      )}
      {variante === 'tarjetas' && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {indices.map((f) => (
            <div key={f} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <Skeleton className="aspect-square w-full rounded-lg" />
              <Skeleton className="mt-4 h-4 w-3/4" />
              <Skeleton className="mt-2 h-3 w-1/2" />
              <Skeleton className="mt-4 h-5 w-1/3" />
            </div>
          ))}
        </div>
      )}
      {variante === 'lista' && (
        <div className="space-y-3">
          {indices.map((f) => (
            <div key={f} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4">
              <Skeleton circular className="h-10 w-10 shrink-0" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-3.5 w-1/2" />
                <Skeleton className="h-3 w-1/3" />
              </div>
            </div>
          ))}
        </div>
      )}
      {variante === 'formulario' && (
        <div className="space-y-5">
          {indices.map((f) => (
            <div key={f} className="space-y-2">
              <Skeleton className="h-3 w-28" />
              <Skeleton className="h-10 w-full rounded-lg" />
            </div>
          ))}
        </div>
      )}
      {variante === 'kpi' && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {indices.map((f) => (
            <div key={f} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="mt-3 h-7 w-32" />
              <Skeleton className="mt-2 h-3 w-20" />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
