import { useEffect, useId, useRef } from 'react';
import { Icono } from './Icono';
import { Spinner } from './Spinner';
import { CLASES_CAMPO_BASE, CLASES_CAMPO_NORMAL, cx, FOCO_VISIBLE } from './utilidades';

export interface BarraBusquedaProps {
  valor: string;
  onCambio: (valor: string) => void;
  /** Se dispara tras `retraso` ms sin teclear (consultas al repositorio). */
  onBuscar?: (valor: string) => void;
  retraso?: number;
  placeholder?: string;
  /** Etiqueta accesible (no visible). */
  etiqueta?: string;
  cargando?: boolean;
  autoFocus?: boolean;
  tamano?: 'md' | 'lg';
  className?: string;
}

/** Input con lupa de Google Fonts y botón de limpieza instantánea (X). `Escape` también limpia. */
export function BarraBusqueda({
  valor,
  onCambio,
  onBuscar,
  retraso = 300,
  placeholder = 'Buscar…',
  etiqueta = 'Buscar',
  cargando = false,
  autoFocus,
  tamano = 'md',
  className,
}: BarraBusquedaProps) {
  const id = useId();
  const entrada = useRef<HTMLInputElement>(null);
  const ultimoBuscado = useRef(valor);
  const buscarRef = useRef(onBuscar);
  buscarRef.current = onBuscar;

  // Búsqueda diferida: solo cuando el texto cambia respecto a la última búsqueda.
  useEffect(() => {
    if (!buscarRef.current || valor === ultimoBuscado.current) return;
    const t = window.setTimeout(() => {
      ultimoBuscado.current = valor;
      buscarRef.current?.(valor.trim());
    }, retraso);
    return () => window.clearTimeout(t);
  }, [valor, retraso]);

  function limpiar() {
    onCambio('');
    ultimoBuscado.current = '';
    onBuscar?.('');
    entrada.current?.focus();
  }

  return (
    <div role="search" className={cx('relative w-full print:hidden', className)}>
      <label htmlFor={id} className="sr-only">
        {etiqueta}
      </label>
      <Icono nombre="search" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
      <input
        ref={entrada}
        id={id}
        type="search"
        value={valor}
        autoFocus={autoFocus}
        placeholder={placeholder}
        autoComplete="off"
        onChange={(e) => onCambio(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && valor) {
            e.preventDefault();
            limpiar();
          }
          if (e.key === 'Enter') onBuscar?.(valor.trim());
        }}
        className={cx(
          CLASES_CAMPO_BASE,
          CLASES_CAMPO_NORMAL,
          'pl-10 pr-10 [&::-webkit-search-cancel-button]:appearance-none',
          tamano === 'lg' ? 'h-11 text-base' : 'h-10',
        )}
      />
      <span className="absolute inset-y-0 right-2 flex items-center">
        {cargando ? (
          <Spinner tamano="sm" className="mr-1 text-brand-primary-500" etiqueta="Buscando…" />
        ) : (
          valor && (
            <button
              type="button"
              onClick={limpiar}
              aria-label="Limpiar búsqueda"
              className={cx('rounded-md p-1 text-slate-400 transition-all duration-150 ease-in-out hover:bg-slate-100 hover:text-slate-600', FOCO_VISIBLE)}
            >
              <Icono nombre="close" />
            </button>
          )
        )}
      </span>
    </div>
  );
}
