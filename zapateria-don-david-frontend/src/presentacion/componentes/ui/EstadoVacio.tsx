import type { ReactNode } from 'react';
import { Boton } from './Boton';
import { Icono } from './Icono';
import { cx } from './utilidades';

export interface EstadoVacioProps {
  /** Icono central de Google Fonts. */
  icono?: string;
  titulo: ReactNode;
  subtitulo?: ReactNode;
  /** Botón de acción (ej. `<Boton iconoInicio="add">Registrar producto</Boton>`). */
  accion?: ReactNode;
  /** Compacto para usar dentro de tablas o tarjetas. */
  compacto?: boolean;
  className?: string;
}

/** Estado sin registros: icono, título descriptivo, subtítulo explicativo y acción. */
export function EstadoVacio({ icono = 'inbox', titulo, subtitulo, accion, compacto = false, className }: EstadoVacioProps) {
  return (
    <div className={cx('flex flex-col items-center justify-center text-center', compacto ? 'px-4 py-8' : 'px-6 py-14', className)}>
      <span className={cx('flex items-center justify-center rounded-full bg-slate-100 text-slate-400', compacto ? 'h-12 w-12' : 'h-16 w-16')}>
        <Icono nombre={icono} tamano={compacto ? 'lg' : 'xl'} className={compacto ? undefined : '!text-[32px]'} />
      </span>
      <h3 className={cx('font-semibold text-slate-900', compacto ? 'mt-3 text-sm' : 'mt-4 text-base')}>{titulo}</h3>
      {subtitulo && <p className="mt-1 max-w-sm text-sm text-slate-500">{subtitulo}</p>}
      {accion && <div className="mt-5 print:hidden">{accion}</div>}
    </div>
  );
}

export interface EstadoErrorProps {
  titulo?: ReactNode;
  mensaje?: ReactNode;
  /** Muestra un botón para reintentar la consulta. */
  alReintentar?: () => unknown;
  compacto?: boolean;
  className?: string;
  /** Botón propio en lugar del de reintento. */
  accion?: ReactNode;
}

/** Estado de error al cargar información, con opción de reintentar. */
export function EstadoError({
  titulo = 'No pudimos cargar la información',
  mensaje = 'Revisa tu conexión e inténtalo de nuevo.',
  alReintentar,
  compacto,
  className,
  accion,
}: EstadoErrorProps) {
  return (
    <div role="alert" className={className}>
      <EstadoVacio
        icono="cloud_off"
        titulo={titulo}
        subtitulo={mensaje}
        compacto={compacto}
        accion={
          accion ??
          (alReintentar && (
            <Boton variante="secundario" iconoInicio="refresh" onClick={alReintentar}>
              Reintentar
            </Boton>
          ))
        }
      />
    </div>
  );
}
