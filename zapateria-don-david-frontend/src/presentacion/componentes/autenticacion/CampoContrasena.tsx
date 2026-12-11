import { useId, useState, type ComponentPropsWithRef, type ReactNode } from 'react';
import { describirCampo, EnvolturaCampo, Icono } from '@/presentacion/componentes/ui';
import { CLASES_CAMPO_BASE, CLASES_CAMPO_ERROR, CLASES_CAMPO_NORMAL, cx, FOCO_VISIBLE, TRANSICION_RAPIDA } from '@/presentacion/componentes/ui';

export interface CampoContrasenaProps extends Omit<ComponentPropsWithRef<'input'>, 'type' | 'prefix'> {
  etiqueta?: ReactNode;
  ayuda?: ReactNode;
  error?: string | null;
  obligatorio?: boolean;
  /** Contenido bajo el campo (ej. indicador de fortaleza). */
  complemento?: ReactNode;
  /** Contenido a la derecha de la etiqueta (ej. enlace «¿Olvidaste tu contraseña?»). */
  extraEtiqueta?: ReactNode;
  // Props que `useFormularioReglas().campo()` puede incluir y que no aplican a este control.
  multilinea?: unknown;
  prefijo?: unknown;
  sufijo?: unknown;
  icono?: unknown;
  /** Se ignora: el tipo lo controla el botón mostrar/ocultar. */
  type?: unknown;
}

/**
 * Campo de contraseña con botón para mostrar/ocultar el texto.
 * Acepta directamente las props de `useFormularioReglas().campo('contrasena')`.
 */
export function CampoContrasena({
  etiqueta,
  ayuda,
  error,
  obligatorio,
  complemento,
  extraEtiqueta,
  multilinea: _m,
  prefijo: _p,
  sufijo: _s,
  icono: _i,
  type: _t,
  id: idPropio,
  className,
  autoComplete = 'current-password',
  ...resto
}: CampoContrasenaProps) {
  void _m;
  void _p;
  void _s;
  void _i;
  void _t;
  const idGenerado = useId();
  const id = idPropio ?? idGenerado;
  const [visible, setVisible] = useState(false);

  return (
    <EnvolturaCampo id={id} etiqueta={etiqueta} obligatorio={obligatorio} ayuda={ayuda} error={error} extraEtiqueta={extraEtiqueta}>
      <div className="relative">
        <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-slate-400">
          <Icono nombre="lock" />
        </span>
        <input
          {...resto}
          id={id}
          type={visible ? 'text' : 'password'}
          autoComplete={autoComplete}
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          aria-invalid={error ? true : undefined}
          aria-describedby={describirCampo(id, ayuda, error)}
          aria-required={obligatorio || undefined}
          required={obligatorio}
          className={cx(CLASES_CAMPO_BASE, error ? CLASES_CAMPO_ERROR : CLASES_CAMPO_NORMAL, 'h-10 pl-10 pr-11', className)}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
          aria-pressed={visible}
          aria-controls={id}
          className={cx(
            'absolute inset-y-0 right-1 my-1 flex w-9 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-700',
            TRANSICION_RAPIDA,
            FOCO_VISIBLE,
          )}
        >
          <Icono nombre={visible ? 'visibility_off' : 'visibility'} />
        </button>
      </div>
      {complemento}
    </EnvolturaCampo>
  );
}
