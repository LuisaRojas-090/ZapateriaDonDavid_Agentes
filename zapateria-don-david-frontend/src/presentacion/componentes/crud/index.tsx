/**
 * Piezas compartidas de los módulos maestros (agente 06-crud):
 * encabezado de módulo, barra de filtros, carga de listas y traducción de errores de casos de uso.
 *
 * Módulo compartido aprobado por el Orquestador (2026-12-11). Dueño: agente 06-crud.
 * Los agentes 07, 08 y 09 pueden importarlo, pero no modificarlo; los cambios se piden a 06.
 * Solo depende de `@/dominio` y `@/presentacion/componentes/ui` (sin casos de uso ni contexto).
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ErrorValidacion, esErrorNegocio } from '@/dominio';
import { Icono } from '@/presentacion/componentes/ui';

// ---------------------------------------------------------------------------
// Encabezado y contenedor de página
// ---------------------------------------------------------------------------

export interface EncabezadoModuloProps {
  seccion: string;
  titulo: string;
  descripcion?: ReactNode;
  icono: string;
  /** Botones de acción principal (ej. «Nueva sucursal»). */
  acciones?: ReactNode;
}

export function EncabezadoModulo({ seccion, titulo, descripcion, icono, acciones }: EncabezadoModuloProps) {
  return (
    <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="flex items-start gap-3">
        <span className="hidden h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-brand-primary-50 text-brand-primary-700 sm:flex">
          <Icono nombre={icono} tamano="lg" />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-medium text-brand-accent-700">{seccion}</p>
          <h1 className="text-2xl font-bold text-slate-900">{titulo}</h1>
          {descripcion && <p className="mt-1 text-sm text-slate-500">{descripcion}</p>}
        </div>
      </div>
      {acciones && <div className="flex flex-col gap-2 sm:flex-row [&>button]:w-full sm:[&>button]:w-auto">{acciones}</div>}
    </header>
  );
}

export function ContenedorModulo({ children }: { children: ReactNode }) {
  return <div className="mx-auto w-full max-w-7xl space-y-6 p-4 sm:p-6">{children}</div>;
}

/** Barra superior de búsqueda + chips de filtrado. */
export function BarraFiltros({ busqueda, children, resumen }: { busqueda: ReactNode; children?: ReactNode; resumen?: ReactNode }) {
  return (
    <section aria-label="Filtros" className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      {busqueda}
      {children && <div className="space-y-2">{children}</div>}
      {resumen && <p className="text-xs text-slate-500">{resumen}</p>}
    </section>
  );
}

/** Fila de chips con etiqueta a la izquierda (se apila en móvil). */
export function GrupoFiltro({ etiqueta, children }: { etiqueta: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5 md:flex-row md:items-center md:gap-3">
      <span className="shrink-0 text-xs font-semibold uppercase tracking-wide text-slate-500 md:w-28">{etiqueta}</span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

/** Par etiqueta/valor para vistas de detalle. */
export function DatoDetalle({ etiqueta, children, className }: { etiqueta: string; children: ReactNode; className?: string }) {
  return (
    <div className={className}>
      <dt className="text-xs font-medium text-slate-500">{etiqueta}</dt>
      <dd className="mt-0.5 text-sm text-slate-900">{children}</dd>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Carga de datos
// ---------------------------------------------------------------------------

export interface EstadoCarga<T> {
  datos: T | null;
  cargando: boolean;
  error: string | null;
  /** Recarga mostrando el esqueleto (`silenciosa` mantiene los datos en pantalla). */
  recargar: (silenciosa?: boolean) => Promise<void>;
}

/**
 * Ejecuta un caso de uso de consulta al montar y cuando cambian `dependencias`.
 * Ignora respuestas que llegan tarde (cambio rápido de filtros o desmontaje).
 */
export function useCarga<T>(consulta: () => Promise<T>, dependencias: readonly unknown[]): EstadoCarga<T> {
  const [datos, setDatos] = useState<T | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const turno = useRef(0);
  const consultaRef = useRef(consulta);
  consultaRef.current = consulta;

  const recargar = useCallback(async (silenciosa = false) => {
    const mio = ++turno.current;
    if (!silenciosa) setCargando(true);
    try {
      const resultado = await consultaRef.current();
      if (mio !== turno.current) return;
      setDatos(resultado);
      setError(null);
    } catch (e) {
      if (mio !== turno.current) return;
      setError(mensajeDeError(e, 'No se pudo cargar la información.'));
    } finally {
      if (mio === turno.current) setCargando(false);
    }
  }, []);

  useEffect(() => {
    void recargar();
    return () => {
      turno.current++;
    };
  }, dependencias);

  return { datos, cargando, error, recargar };
}

// ---------------------------------------------------------------------------
// Errores
// ---------------------------------------------------------------------------

export function mensajeDeError(error: unknown, porDefecto = 'Ocurrió un error inesperado. Intenta de nuevo.'): string {
  return esErrorNegocio(error) ? error.message : porDefecto;
}

interface NotificadorError {
  error: (titulo: string, mensaje?: string) => number;
}

/**
 * Traduce el error de un caso de uso: los de validación se asignan campo por campo
 * (si hay formulario) y siempre se notifica con un toast.
 */
export function notificarErrorCasoUso(
  error: unknown,
  toast: NotificadorError,
  titulo: string,
  asignarErrores?: (errores: Record<string, string>) => void,
): void {
  if (error instanceof ErrorValidacion && asignarErrores && Object.keys(error.errores).length > 0) {
    asignarErrores(error.errores);
  }
  toast.error(titulo, mensajeDeError(error));
}

// ---------------------------------------------------------------------------
// Búsqueda local
// ---------------------------------------------------------------------------

/** Minúsculas sin acentos, para comparar búsquedas. */
export function normalizarBusqueda(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

/** ¿Todas las palabras de la búsqueda aparecen en alguno de los campos? */
export function coincideBusqueda(busqueda: string, campos: readonly (string | number | null | undefined)[]): boolean {
  const palabras = normalizarBusqueda(busqueda).split(/\s+/).filter(Boolean);
  if (palabras.length === 0) return true;
  const pajar = normalizarBusqueda(campos.filter((c) => c !== null && c !== undefined).join(' '));
  return palabras.every((p) => pajar.includes(p));
}

/** Teléfono de 10 dígitos legible: `418 123 4567`. */
export function formatearTelefono(telefono: string): string {
  const d = telefono.replace(/\D/g, '');
  return d.length === 10 ? `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}` : telefono || '—';
}
