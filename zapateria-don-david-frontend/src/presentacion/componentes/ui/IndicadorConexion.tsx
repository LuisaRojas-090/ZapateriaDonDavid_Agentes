import { Icono } from './Icono';
import { Spinner } from './Spinner';
import { cx, FOCO_VISIBLE, TRANSICION_RAPIDA } from './utilidades';

export interface IndicadorConexionProps {
  enLinea: boolean;
  /** Operaciones guardadas localmente pendientes de sincronizar. */
  pendientes?: number;
  sincronizando?: boolean;
  /** Si se indica, la píldora es un botón (ej. abrir la cola de sincronización). */
  alPulsar?: () => void;
  /** Solo el punto de estado en pantallas pequeñas. */
  compacto?: boolean;
  className?: string;
}

/** Píldora de la barra superior: `En línea` (verde) o `Modo local - N pendientes` (ámbar). */
export function IndicadorConexion({ enLinea, pendientes = 0, sincronizando = false, alPulsar, compacto = false, className }: IndicadorConexionProps) {
  const texto = sincronizando
    ? `Sincronizando ${pendientes}…`
    : enLinea
      ? pendientes > 0
        ? `En línea - ${pendientes} por sincronizar`
        : 'En línea'
      : `Modo local - ${pendientes} ${pendientes === 1 ? 'pendiente' : 'pendientes'}`;
  const ambar = !enLinea || pendientes > 0;

  const contenido = (
    <>
      {sincronizando ? (
        <Spinner tamano="sm" etiqueta="Sincronizando" />
      ) : (
        <span className="relative flex h-2 w-2">
          {!enLinea && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-400 opacity-75" />}
          <span className={cx('relative inline-flex h-2 w-2 rounded-full', ambar ? 'bg-amber-500' : 'bg-emerald-500')} />
        </span>
      )}
      {!enLinea && !compacto && <Icono nombre="cloud_off" tamano="sm" />}
      <span className={cx(compacto && 'sr-only sm:not-sr-only')}>{texto}</span>
    </>
  );

  const clases = cx(
    'inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold ring-1 ring-inset print:hidden',
    ambar ? 'bg-amber-50 text-amber-800 ring-amber-500/30' : 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
    className,
  );

  if (alPulsar) {
    return (
      <button type="button" onClick={alPulsar} className={cx(clases, TRANSICION_RAPIDA, FOCO_VISIBLE, 'hover:brightness-95')} aria-live="polite">
        {contenido}
      </button>
    );
  }
  return (
    <span role="status" aria-live="polite" className={clases}>
      {contenido}
    </span>
  );
}
