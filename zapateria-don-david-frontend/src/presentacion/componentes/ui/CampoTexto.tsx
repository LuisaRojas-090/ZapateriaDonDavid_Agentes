import { useId, type ComponentPropsWithRef, type ReactNode } from 'react';
import { describirCampo, EnvolturaCampo } from './EnvolturaCampo';
import { Icono } from './Icono';
import { Spinner } from './Spinner';
import { CLASES_CAMPO_BASE, CLASES_CAMPO_ERROR, CLASES_CAMPO_NORMAL, cx } from './utilidades';

interface PropsComunes {
  etiqueta?: ReactNode;
  ayuda?: ReactNode;
  error?: string | null;
  obligatorio?: boolean;
  /** Icono de Google Fonts a la izquierda. */
  icono?: string;
  /** Texto o nodo fijo a la izquierda (ej. `$`). */
  prefijo?: ReactNode;
  /** Texto o nodo fijo a la derecha (ej. `MXN`, `pzas`). */
  sufijo?: ReactNode;
  /** Muestra un spinner a la derecha (validación remota, búsqueda). */
  cargando?: boolean;
  /** Muestra contador `actual / maxLength`. */
  mostrarContador?: boolean;
  reservarEspacioMensaje?: boolean;
  claseContenedor?: string;
}

export type CampoTextoProps = PropsComunes &
  (
    | ({ multilinea?: false } & Omit<ComponentPropsWithRef<'input'>, 'prefix'>)
    | ({ multilinea: true } & ComponentPropsWithRef<'textarea'>)
  );

/**
 * Campo de texto con etiqueta superior, icono opcional, ayuda y espacio reservado para el error.
 * Con `error` aplica automáticamente `ring-rose-500 border-rose-500` y `aria-invalid`.
 */
export function CampoTexto(props: CampoTextoProps) {
  const {
    etiqueta,
    ayuda,
    error,
    obligatorio,
    icono,
    prefijo,
    sufijo,
    cargando,
    mostrarContador,
    reservarEspacioMensaje,
    claseContenedor,
    id: idPropio,
    className,
    ...resto
  } = props;
  const idGenerado = useId();
  const id = idPropio ?? idGenerado;
  const descrito = describirCampo(id, ayuda, error);
  const tieneIzquierda = Boolean(icono || prefijo);
  const tieneDerecha = Boolean(sufijo || cargando);

  const clases = cx(
    CLASES_CAMPO_BASE,
    error ? CLASES_CAMPO_ERROR : CLASES_CAMPO_NORMAL,
    tieneIzquierda ? 'pl-10' : 'pl-3',
    tieneDerecha ? 'pr-12' : 'pr-3',
    className,
  );

  const valorActual = 'value' in resto && resto.value !== undefined ? String(resto.value) : undefined;
  const contador =
    mostrarContador && resto.maxLength ? (
      <span className="tabular-nums">
        {valorActual?.length ?? 0} / {resto.maxLength}
      </span>
    ) : undefined;

  const atributosAccesibles = {
    id,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': descrito,
    'aria-required': obligatorio || undefined,
    required: obligatorio,
  } as const;

  let control: ReactNode;
  if (props.multilinea) {
    const { multilinea: _m, ...propsArea } = resto as { multilinea: true } & ComponentPropsWithRef<'textarea'>;
    void _m;
    control = <textarea rows={3} {...propsArea} {...atributosAccesibles} className={cx(clases, 'min-h-[5.5rem] py-2.5')} />;
  } else {
    const { multilinea: _m, ...propsInput } = resto as { multilinea?: false } & ComponentPropsWithRef<'input'>;
    void _m;
    control = <input type="text" {...propsInput} {...atributosAccesibles} className={cx(clases, 'h-10')} />;
  }

  return (
    <EnvolturaCampo
      id={id}
      etiqueta={etiqueta}
      obligatorio={obligatorio}
      ayuda={ayuda}
      error={error}
      reservarEspacioMensaje={reservarEspacioMensaje}
      extraEtiqueta={contador}
      className={claseContenedor}
    >
      <div className="relative">
        {tieneIzquierda && (
          <span
            className={cx(
              'pointer-events-none absolute left-3 flex items-center text-sm text-slate-400',
              props.multilinea ? 'top-2.5' : 'inset-y-0',
            )}
          >
            {icono ? <Icono nombre={icono} /> : prefijo}
          </span>
        )}
        {control}
        {tieneDerecha && (
          <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center gap-1 text-sm text-slate-500">
            {cargando ? <Spinner tamano="sm" className="text-brand-primary-500" /> : sufijo}
          </span>
        )}
      </div>
    </EnvolturaCampo>
  );
}
