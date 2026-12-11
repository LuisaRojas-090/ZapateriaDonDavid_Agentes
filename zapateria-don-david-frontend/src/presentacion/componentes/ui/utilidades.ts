/** Utilidades compartidas por la librería de componentes UI. */

type ValorClase = string | boolean | number | bigint | null | undefined;

/** Une clases condicionales ignorando valores falsos: `cx('a', activo && 'b')`. */
export function cx(...clases: ValorClase[]): string {
  return clases.filter((c): c is string => typeof c === 'string' && c !== '').join(' ');
}

/** Variantes visuales estándar de los controles. */
export type VarianteUi = 'primario' | 'secundario' | 'fantasma' | 'peligro' | 'acento';

/** Tonos semánticos para badges, chips, alertas y barras de progreso. */
export type TonoUi = 'neutro' | 'primario' | 'acento' | 'exito' | 'advertencia' | 'error' | 'info';

/** Transición rápida (150 ms) usada en hover, focus y selección. */
export const TRANSICION_RAPIDA = 'transition-all duration-150 ease-in-out';

/** Anillo de foco visible accesible. */
export const FOCO_VISIBLE =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary-400 focus-visible:ring-offset-2';

/** Base visual compartida por campo de texto, selector y barra de búsqueda. */
export const CLASES_CAMPO_BASE =
  'block w-full rounded-lg border bg-white text-sm text-slate-900 placeholder:text-slate-400 shadow-sm ' +
  'transition-all duration-150 ease-in-out focus:outline-none focus:ring-2 ' +
  'disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500 read-only:bg-slate-50';

export const CLASES_CAMPO_NORMAL = 'border-slate-300 hover:border-slate-400 focus:border-brand-primary-500 focus:ring-brand-primary-200';

/** Estado inválido dirigido por las reglas del dominio. */
export const CLASES_CAMPO_ERROR = 'border-rose-500 ring-1 ring-rose-500 focus:border-rose-500 focus:ring-rose-200';

/** Colores de fondo translúcido + texto por tono (badges, chips). */
export const CLASES_TONO_SUAVE: Record<TonoUi, string> = {
  neutro: 'bg-slate-100 text-slate-700 ring-slate-500/20',
  primario: 'bg-brand-primary-50 text-brand-primary-700 ring-brand-primary-600/20',
  acento: 'bg-brand-accent-50 text-brand-accent-700 ring-brand-accent-600/25',
  exito: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  advertencia: 'bg-amber-50 text-amber-800 ring-amber-500/30',
  error: 'bg-rose-50 text-rose-700 ring-rose-600/20',
  info: 'bg-sky-50 text-sky-700 ring-sky-600/20',
};

/** Color sólido por tono (rellenos de barra, puntos de estado). */
export const CLASES_TONO_SOLIDO: Record<TonoUi, string> = {
  neutro: 'bg-slate-500',
  primario: 'bg-brand-primary',
  acento: 'bg-brand-accent',
  exito: 'bg-emerald-600',
  advertencia: 'bg-amber-500',
  error: 'bg-rose-600',
  info: 'bg-sky-600',
};

/** Icono de Google Fonts por tono semántico. */
export const ICONO_TONO: Record<TonoUi, string> = {
  neutro: 'info',
  primario: 'info',
  acento: 'star',
  exito: 'check_circle',
  advertencia: 'warning',
  error: 'error',
  info: 'info',
};
