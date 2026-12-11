import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { describirCampo, EnvolturaCampo } from './EnvolturaCampo';
import { Icono } from './Icono';
import { Spinner } from './Spinner';
import { CLASES_CAMPO_BASE, CLASES_CAMPO_ERROR, CLASES_CAMPO_NORMAL, cx, TRANSICION_RAPIDA } from './utilidades';

export interface OpcionSelector<T extends string = string> {
  valor: T;
  etiqueta: string;
  /** Texto secundario (ej. dirección de sucursal, existencias). */
  descripcion?: string;
  icono?: string;
  deshabilitada?: boolean;
}

export interface SelectorProps<T extends string = string> {
  opciones: readonly OpcionSelector<T>[];
  valor: T | null | undefined;
  onCambio: (valor: T | null) => void;
  etiqueta?: ReactNode;
  placeholder?: string;
  ayuda?: ReactNode;
  error?: string | null;
  obligatorio?: boolean;
  deshabilitado?: boolean;
  cargando?: boolean;
  /** Muestra un campo de búsqueda/filtrado dentro del menú. Por defecto, con más de 7 opciones. */
  buscable?: boolean;
  /** Permite volver a "sin selección". */
  limpiable?: boolean;
  icono?: string;
  textoSinResultados?: string;
  id?: string;
  name?: string;
  onBlur?: () => void;
  reservarEspacioMensaje?: boolean;
  className?: string;
}

const normalizar = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

/** Selector desplegable estilizado (combobox accesible) con búsqueda opcional. */
export function Selector<T extends string = string>({
  opciones,
  valor,
  onCambio,
  etiqueta,
  placeholder = 'Selecciona una opción',
  ayuda,
  error,
  obligatorio,
  deshabilitado,
  cargando,
  buscable,
  limpiable,
  icono,
  textoSinResultados = 'Sin coincidencias',
  id: idPropio,
  name,
  onBlur,
  reservarEspacioMensaje,
  className,
}: SelectorProps<T>) {
  const idGenerado = useId();
  const id = idPropio ?? idGenerado;
  const idLista = `${id}-lista`;
  const [abierto, setAbierto] = useState(false);
  const [filtro, setFiltro] = useState('');
  const [activo, setActivo] = useState(0);
  const contenedor = useRef<HTMLDivElement>(null);
  const disparador = useRef<HTMLButtonElement>(null);
  const busqueda = useRef<HTMLInputElement>(null);
  const conBusqueda = buscable ?? opciones.length > 7;

  const seleccionada = opciones.find((o) => o.valor === valor) ?? null;
  const visibles = useMemo(() => {
    const f = normalizar(filtro.trim());
    if (!f) return opciones;
    return opciones.filter((o) => normalizar(`${o.etiqueta} ${o.descripcion ?? ''}`).includes(f));
  }, [opciones, filtro]);

  useEffect(() => {
    if (!abierto) return;
    const cerrarFuera = (e: MouseEvent) => {
      if (!contenedor.current?.contains(e.target as Node)) cerrar(false);
    };
    document.addEventListener('mousedown', cerrarFuera);
    const indice = visibles.findIndex((o) => o.valor === valor);
    setActivo(indice >= 0 ? indice : 0);
    if (conBusqueda) busqueda.current?.focus();
    return () => document.removeEventListener('mousedown', cerrarFuera);
  }, [abierto]);

  function cerrar(devolverFoco = true) {
    setAbierto(false);
    setFiltro('');
    onBlur?.();
    if (devolverFoco) disparador.current?.focus();
  }

  function elegir(opcion: OpcionSelector<T>) {
    if (opcion.deshabilitada) return;
    onCambio(opcion.valor);
    cerrar();
  }

  function mover(delta: number) {
    if (!visibles.length) return;
    let siguiente = activo;
    for (let i = 0; i < visibles.length; i++) {
      siguiente = (siguiente + delta + visibles.length) % visibles.length;
      if (!visibles[siguiente].deshabilitada) break;
    }
    setActivo(siguiente);
    document.getElementById(`${id}-op-${siguiente}`)?.scrollIntoView({ block: 'nearest' });
  }

  function alTeclear(e: KeyboardEvent) {
    if (deshabilitado) return;
    if (!abierto) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
        e.preventDefault();
        setAbierto(true);
      }
      return;
    }
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        mover(1);
        break;
      case 'ArrowUp':
        e.preventDefault();
        mover(-1);
        break;
      case 'Enter':
        e.preventDefault();
        if (visibles[activo]) elegir(visibles[activo]);
        break;
      case 'Escape':
        e.preventDefault();
        cerrar();
        break;
      case 'Tab':
        cerrar(false);
        break;
    }
  }

  return (
    <EnvolturaCampo
      id={id}
      etiqueta={etiqueta}
      obligatorio={obligatorio}
      ayuda={ayuda}
      error={error}
      reservarEspacioMensaje={reservarEspacioMensaje}
      className={className}
    >
      <div ref={contenedor} className="relative" onKeyDown={alTeclear}>
        {name && <input type="hidden" name={name} value={valor ?? ''} />}
        <button
          ref={disparador}
          id={id}
          type="button"
          role="combobox"
          aria-haspopup="listbox"
          aria-expanded={abierto}
          aria-controls={idLista}
          aria-invalid={error ? true : undefined}
          aria-required={obligatorio || undefined}
          aria-describedby={describirCampo(id, ayuda, error)}
          aria-activedescendant={abierto && visibles[activo] ? `${id}-op-${activo}` : undefined}
          disabled={deshabilitado}
          onClick={() => (abierto ? cerrar() : setAbierto(true))}
          className={cx(
            CLASES_CAMPO_BASE,
            error ? CLASES_CAMPO_ERROR : CLASES_CAMPO_NORMAL,
            'flex h-10 items-center gap-2 text-left',
            'pl-3 pr-9',
            abierto && !error && 'border-brand-primary-500 ring-2 ring-brand-primary-200',
          )}
        >
          {icono && <Icono nombre={icono} className="text-slate-400" />}
          <span className={cx('flex-1 truncate', !seleccionada && 'text-slate-400')}>
            {seleccionada?.etiqueta ?? placeholder}
          </span>
        </button>
        <span className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-slate-500">
          {cargando ? (
            <Spinner tamano="sm" />
          ) : (
            <Icono nombre="expand_more" className={cx(TRANSICION_RAPIDA, abierto && 'rotate-180')} />
          )}
        </span>

        {abierto && (
          <div className="animate__animated animate__fadeIn absolute left-0 right-0 z-30 mt-1 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl [--animate-duration:150ms]">
            {conBusqueda && (
              <div className="border-b border-slate-100 p-2">
                <div className="relative">
                  <Icono nombre="search" tamano="sm" className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    ref={busqueda}
                    type="text"
                    value={filtro}
                    onChange={(e) => {
                      setFiltro(e.target.value);
                      setActivo(0);
                    }}
                    placeholder="Buscar…"
                    aria-label="Filtrar opciones"
                    aria-controls={idLista}
                    className="h-9 w-full rounded-md border border-slate-200 bg-slate-50 pl-8 pr-2 text-sm focus:border-brand-primary-500 focus:outline-none focus:ring-2 focus:ring-brand-primary-200"
                  />
                </div>
              </div>
            )}
            <ul id={idLista} role="listbox" aria-labelledby={id} className="max-h-64 overflow-y-auto py-1">
              {limpiable && seleccionada && !filtro && (
                <li>
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={() => {
                      onCambio(null);
                      cerrar();
                    }}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-slate-500 hover:bg-slate-50"
                  >
                    <Icono nombre="close" tamano="sm" /> Quitar selección
                  </button>
                </li>
              )}
              {visibles.length === 0 && <li className="px-3 py-6 text-center text-sm text-slate-500">{textoSinResultados}</li>}
              {visibles.map((opcion, i) => {
                const marcada = opcion.valor === valor;
                return (
                  <li
                    key={opcion.valor}
                    id={`${id}-op-${i}`}
                    role="option"
                    aria-selected={marcada}
                    aria-disabled={opcion.deshabilitada || undefined}
                    onMouseEnter={() => setActivo(i)}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => elegir(opcion)}
                    className={cx(
                      'flex cursor-pointer items-start gap-2 px-3 py-2 text-sm',
                      TRANSICION_RAPIDA,
                      i === activo && 'bg-brand-primary-50',
                      marcada ? 'font-semibold text-brand-primary-700' : 'text-slate-700',
                      opcion.deshabilitada && 'cursor-not-allowed opacity-50',
                    )}
                  >
                    {opcion.icono && <Icono nombre={opcion.icono} className="mt-px text-slate-400" />}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{opcion.etiqueta}</span>
                      {opcion.descripcion && (
                        <span className="block truncate text-xs font-normal text-slate-500">{opcion.descripcion}</span>
                      )}
                    </span>
                    {marcada && <Icono nombre="check" className="text-brand-primary-600" />}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
    </EnvolturaCampo>
  );
}
