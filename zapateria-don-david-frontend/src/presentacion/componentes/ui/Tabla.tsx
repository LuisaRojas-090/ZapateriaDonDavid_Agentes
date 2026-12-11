import type { KeyboardEvent, ReactNode } from 'react';
import { EstadoError, EstadoVacio } from './EstadoVacio';
import { Icono } from './Icono';
import { SkeletonLoader } from './SkeletonLoader';
import { cx, TRANSICION_RAPIDA } from './utilidades';

export type TamanoTabla = 'LG' | 'MD' | 'SMALL';
export type Alineacion = 'izquierda' | 'centro' | 'derecha';
export type DireccionOrden = 'asc' | 'desc';

export interface ColumnaTabla<T> {
  clave: string;
  encabezado: ReactNode;
  celda: (fila: T, indice: number) => ReactNode;
  /** Columnas numéricas (montos, cantidades): alineadas a la derecha con cifras tabulares. */
  numerica?: boolean;
  alineacion?: Alineacion;
  /** Clase de ancho, ej. `w-32`. */
  ancho?: string;
  /** Permite ordenar haciendo clic en el encabezado (orden controlado por la pantalla). */
  ordenable?: boolean;
  /** En la vista de tarjetas móvil: título de la tarjeta. */
  principal?: boolean;
  /** No mostrar en la vista de tarjetas móvil. */
  ocultarEnMovil?: boolean;
  /** No imprimir esta columna. */
  ocultarAlImprimir?: boolean;
  claseCelda?: string;
}

export interface OrdenTabla {
  clave: string;
  direccion: DireccionOrden;
}

export interface TablaProps<T> {
  columnas: ColumnaTabla<T>[];
  filas: readonly T[];
  obtenerClave: (fila: T, indice: number) => string | number;
  /** `LG` (listados principales), `MD` (por defecto) y `SMALL` (detalle en modales y tickets). */
  tamano?: TamanoTabla;
  /** Descripción accesible de la tabla. */
  titulo?: string;
  cargando?: boolean;
  error?: string | null;
  alReintentar?: () => unknown;
  /** Contenido cuando no hay filas (por defecto un `EstadoVacio` genérico). */
  vacio?: ReactNode;
  /** Botones de acción contextual por fila (ver, editar, eliminar). */
  acciones?: (fila: T, indice: number) => ReactNode;
  /** Fila clicable (abre detalle). */
  alSeleccionarFila?: (fila: T) => void;
  esFilaSeleccionada?: (fila: T) => boolean;
  orden?: OrdenTabla | null;
  alOrdenar?: (orden: OrdenTabla) => void;
  /** Fila de totales al pie (`<tfoot>`); recibe celdas `<td>`. */
  pie?: ReactNode;
  /** Ancho por debajo del cual la tabla se convierte en tarjetas apiladas. */
  puntoQuiebre?: 'md' | 'lg' | 'nunca';
  /** Encabezado fijo al hacer scroll dentro de un contenedor con altura. */
  encabezadoFijo?: boolean;
  className?: string;
}

const CELDAS: Record<TamanoTabla, { th: string; td: string; texto: string }> = {
  LG: { th: 'px-5 py-3.5', td: 'px-5 py-4', texto: 'text-sm' },
  MD: { th: 'px-4 py-3', td: 'px-4 py-3', texto: 'text-sm' },
  SMALL: { th: 'px-3 py-2', td: 'px-3 py-2', texto: 'text-xs' },
};

const ALINEACION: Record<Alineacion, string> = {
  izquierda: 'text-left',
  centro: 'text-center',
  derecha: 'text-right',
};

function alineacionDe<T>(c: ColumnaTabla<T>): string {
  return ALINEACION[c.alineacion ?? (c.numerica ? 'derecha' : 'izquierda')];
}

/**
 * Tabla de datos con encabezados diferenciados, hover sutil, alineación numérica a la derecha,
 * acciones por fila, estados de carga/vacío/error y conversión automática a tarjetas en pantallas pequeñas.
 */
export function Tabla<T>({
  columnas,
  filas,
  obtenerClave,
  tamano = 'MD',
  titulo,
  cargando = false,
  error,
  alReintentar,
  vacio,
  acciones,
  alSeleccionarFila,
  esFilaSeleccionada,
  orden,
  alOrdenar,
  pie,
  puntoQuiebre = 'lg',
  encabezadoFijo = false,
  className,
}: TablaProps<T>) {
  if (cargando) return <SkeletonLoader variante="tabla" columnas={Math.min(columnas.length, 6)} filas={tamano === 'SMALL' ? 3 : 5} className={className} />;

  if (error) {
    return (
      <div className={cx('rounded-xl border border-slate-200 bg-white', className)}>
        <EstadoError mensaje={error} alReintentar={alReintentar} compacto />
      </div>
    );
  }

  if (filas.length === 0) {
    return (
      <div className={cx('rounded-xl border border-slate-200 bg-white', className)}>
        {vacio ?? <EstadoVacio compacto icono="table_rows" titulo="Sin registros" subtitulo="No hay información para mostrar con los filtros actuales." />}
      </div>
    );
  }

  const celda = CELDAS[tamano];
  const conTarjetas = puntoQuiebre !== 'nunca';
  const claseTabla = conTarjetas ? (puntoQuiebre === 'md' ? 'hidden md:block' : 'hidden lg:block') : 'block';
  const claseTarjetas = puntoQuiebre === 'md' ? 'md:hidden' : 'lg:hidden';
  const principal = columnas.find((c) => c.principal) ?? columnas[0];

  function alTeclearFila(e: KeyboardEvent, fila: T) {
    if (alSeleccionarFila && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      alSeleccionarFila(fila);
    }
  }

  function cambiarOrden(c: ColumnaTabla<T>) {
    if (!alOrdenar) return;
    const direccion: DireccionOrden = orden?.clave === c.clave && orden.direccion === 'asc' ? 'desc' : 'asc';
    alOrdenar({ clave: c.clave, direccion });
  }

  return (
    <div className={className}>
      {/* Vista de tabla (escritorio e impresión) */}
      <div
        className={cx(
          claseTabla,
          'overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm print:block print:overflow-visible print:shadow-none',
          encabezadoFijo && 'max-h-[70vh] overflow-y-auto',
        )}
      >
        <table className={cx('min-w-full divide-y divide-slate-200', celda.texto)}>
          {titulo && <caption className="sr-only">{titulo}</caption>}
          <thead className={cx('bg-slate-50', encabezadoFijo && 'sticky top-0 z-10')}>
            <tr>
              {columnas.map((c) => {
                const activa = orden?.clave === c.clave;
                return (
                  <th
                    key={c.clave}
                    scope="col"
                    aria-sort={activa ? (orden.direccion === 'asc' ? 'ascending' : 'descending') : undefined}
                    className={cx(
                      celda.th,
                      alineacionDe(c),
                      c.ancho,
                      'whitespace-nowrap text-xs font-semibold uppercase tracking-wide text-slate-600',
                      c.ocultarAlImprimir && 'print:hidden',
                    )}
                  >
                    {c.ordenable && alOrdenar ? (
                      <button
                        type="button"
                        onClick={() => cambiarOrden(c)}
                        className={cx(
                          'inline-flex items-center gap-1 rounded uppercase hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary-400',
                          c.numerica && 'flex-row-reverse',
                          activa && 'text-brand-primary-700',
                        )}
                      >
                        {c.encabezado}
                        <Icono
                          nombre={activa ? (orden.direccion === 'asc' ? 'arrow_upward' : 'arrow_downward') : 'unfold_more'}
                          tamano="sm"
                          className={activa ? undefined : 'text-slate-400'}
                        />
                      </button>
                    ) : (
                      c.encabezado
                    )}
                  </th>
                );
              })}
              {acciones && (
                <th scope="col" className={cx(celda.th, 'text-right print:hidden')}>
                  <span className="sr-only">Acciones</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 bg-white">
            {filas.map((fila, i) => {
              const seleccionada = esFilaSeleccionada?.(fila) ?? false;
              return (
                <tr
                  key={obtenerClave(fila, i)}
                  onClick={alSeleccionarFila ? () => alSeleccionarFila(fila) : undefined}
                  onKeyDown={alSeleccionarFila ? (e) => alTeclearFila(e, fila) : undefined}
                  tabIndex={alSeleccionarFila ? 0 : undefined}
                  aria-selected={esFilaSeleccionada ? seleccionada : undefined}
                  className={cx(
                    TRANSICION_RAPIDA,
                    'hover:bg-slate-50',
                    alSeleccionarFila && 'cursor-pointer focus-visible:bg-brand-primary-50 focus-visible:outline-none',
                    seleccionada && 'bg-brand-primary-50 hover:bg-brand-primary-50',
                  )}
                >
                  {columnas.map((c) => (
                    <td
                      key={c.clave}
                      className={cx(
                        celda.td,
                        alineacionDe(c),
                        'text-slate-700',
                        c.numerica && 'whitespace-nowrap tabular-nums',
                        c.ocultarAlImprimir && 'print:hidden',
                        c.claseCelda,
                      )}
                    >
                      {c.celda(fila, i)}
                    </td>
                  ))}
                  {acciones && (
                    <td className={cx(celda.td, 'whitespace-nowrap text-right print:hidden')} onClick={(e) => e.stopPropagation()}>
                      <div className="inline-flex items-center justify-end gap-1">{acciones(fila, i)}</div>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
          {pie && <tfoot className="border-t-2 border-slate-200 bg-slate-50 font-semibold text-slate-900">{pie}</tfoot>}
        </table>
      </div>

      {/* Vista de tarjetas apiladas (móvil y tablet) */}
      {conTarjetas && (
        <ul className={cx(claseTarjetas, 'space-y-3 print:hidden')} aria-label={titulo}>
          {filas.map((fila, i) => {
            const seleccionada = esFilaSeleccionada?.(fila) ?? false;
            const secundarias = columnas.filter((c) => c !== principal && !c.ocultarEnMovil);
            return (
              <li
                key={obtenerClave(fila, i)}
                onClick={alSeleccionarFila ? () => alSeleccionarFila(fila) : undefined}
                onKeyDown={alSeleccionarFila ? (e) => alTeclearFila(e, fila) : undefined}
                tabIndex={alSeleccionarFila ? 0 : undefined}
                className={cx(
                  'rounded-xl border bg-white p-4 shadow-sm',
                  TRANSICION_RAPIDA,
                  seleccionada ? 'border-brand-primary-400 ring-1 ring-brand-primary-400' : 'border-slate-200',
                  alSeleccionarFila && 'cursor-pointer active:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary-400',
                )}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 text-sm font-semibold text-slate-900">{principal.celda(fila, i)}</div>
                  {acciones && (
                    <div className="-mr-2 -mt-1 flex shrink-0 items-center gap-1" onClick={(e) => e.stopPropagation()}>
                      {acciones(fila, i)}
                    </div>
                  )}
                </div>
                {secundarias.length > 0 && (
                  <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                    {secundarias.map((c) => (
                      <div key={c.clave} className="min-w-0">
                        <dt className="text-xs font-medium text-slate-500">{c.encabezado}</dt>
                        <dd className={cx('mt-0.5 truncate text-slate-800', c.numerica && 'tabular-nums')}>{c.celda(fila, i)}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </li>
            );
          })}
          {pie && (
            <li className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm font-semibold">
              <table className="w-full">
                <tbody>{pie}</tbody>
              </table>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

/** Celda de pie de tabla con el mismo padding que la tabla (para filas de totales). */
export function CeldaPie({
  children,
  numerica,
  colSpan,
  className,
}: {
  children?: ReactNode;
  numerica?: boolean;
  colSpan?: number;
  className?: string;
}) {
  return (
    <td colSpan={colSpan} className={cx('px-4 py-3', numerica ? 'whitespace-nowrap text-right tabular-nums' : 'text-left', className)}>
      {children}
    </td>
  );
}
