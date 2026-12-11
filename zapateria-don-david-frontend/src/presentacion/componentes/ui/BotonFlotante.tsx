import { Icono } from './Icono';
import { cx, FOCO_VISIBLE, TRANSICION_RAPIDA } from './utilidades';

export interface BotonFlotanteProps {
  icono: string;
  /** Texto accesible obligatorio; también se muestra si `extendido`. */
  etiqueta: string;
  alPulsar: () => void;
  /** Muestra el texto junto al icono. */
  extendido?: boolean;
  variante?: 'primario' | 'acento';
  /** Visible también en escritorio (por defecto solo móvil/tablet). */
  siempreVisible?: boolean;
  /** Eleva el botón sobre la barra de navegación inferior. */
  sobreBarraInferior?: boolean;
  className?: string;
}

/** Acción rápida principal fija en la esquina inferior derecha en móvil (nueva venta, nuevo producto). */
export function BotonFlotante({
  icono,
  etiqueta,
  alPulsar,
  extendido = false,
  variante = 'acento',
  siempreVisible = false,
  sobreBarraInferior = true,
  className,
}: BotonFlotanteProps) {
  return (
    <button
      type="button"
      onClick={alPulsar}
      aria-label={etiqueta}
      title={etiqueta}
      data-no-imprimir
      className={cx(
        'animate__animated animate__fadeInUp fixed right-4 z-30 inline-flex items-center justify-center gap-2 rounded-full font-semibold text-white shadow-xl',
        sobreBarraInferior ? 'bottom-20' : 'bottom-4',
        extendido ? 'h-14 px-5' : 'h-14 w-14',
        variante === 'acento'
          ? 'bg-brand-accent-600 hover:bg-brand-accent-700 active:bg-brand-accent-800'
          : 'bg-brand-primary hover:bg-brand-primary-800 active:bg-brand-primary-900',
        'hover:shadow-2xl active:scale-95',
        TRANSICION_RAPIDA,
        FOCO_VISIBLE,
        !siempreVisible && 'lg:hidden',
        'print:hidden',
        className,
      )}
    >
      <Icono nombre={icono} tamano="lg" />
      {extendido && <span className="text-sm">{etiqueta}</span>}
    </button>
  );
}
