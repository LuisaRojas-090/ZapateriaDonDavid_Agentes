/**
 * Sucursales y horarios (agente 09-catalogo) · ruta `/sucursales-horarios`. Sin sesión.
 *
 * Tarjetas informativas de las sucursales activas (`catalogo.listarSucursales`) con domicilio,
 * teléfono, horario, WhatsApp directo de cada tienda y acceso a su catálogo con existencia.
 * Vista solo informativa, separada de la administración interna (`/gestion-sucursales`).
 */
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { SucursalPublica } from '@/dominio';
import { casosUso } from '@/infraestructura/contenedor';
import { formatearTelefono, useCarga } from '@/presentacion/componentes/crud';
import { EstadoError, EstadoVacio, Icono, SkeletonLoader } from '@/presentacion/componentes/ui';
import { BotonWhatsApp } from './PaginaCatalogoPublico';

export function PaginaDirectorioSucursalesPublico() {
  const sucursales = useCarga(() => casosUso.catalogo.listarSucursales.ejecutar(), []);
  const lista = [...(sucursales.datos ?? [])].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-gradient-to-br from-brand-primary-800 to-brand-primary-600 text-white">
        <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6">
          <p className="text-sm font-semibold uppercase tracking-wider text-brand-accent-200">Zapatería Don David</p>
          <h1 className="mt-2 text-3xl font-bold">Sucursales y horarios</h1>
          <p className="mt-2 max-w-2xl text-brand-primary-100">
            Visítanos o escríbenos por WhatsApp: cada tienda te atiende directamente y puede apartarte tu par.
          </p>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        {sucursales.cargando && !sucursales.datos ? (
          <SkeletonLoader variante="tarjetas" filas={3} />
        ) : sucursales.error && !sucursales.datos ? (
          <EstadoError mensaje={sucursales.error} alReintentar={() => sucursales.recargar()} />
        ) : lista.length === 0 ? (
          <EstadoVacio icono="storefront" titulo="Pronto publicaremos nuestras sucursales" />
        ) : (
          <ul className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            {lista.map((s) => (
              <li key={s.id}>
                <TarjetaSucursal sucursal={s} />
              </li>
            ))}
          </ul>
        )}

        <p className="text-center text-sm">
          <Link to="/catalogo" className="font-medium text-brand-primary-700 hover:underline">
            Ver catálogo completo
          </Link>
          {' · '}
          <Link to="/consulta-apartado" className="font-medium text-brand-primary-700 hover:underline">
            Consultar mi apartado
          </Link>
        </p>
      </main>
    </div>
  );
}

function Renglon({ icono, etiqueta, children }: { icono: string; etiqueta: string; children: ReactNode }) {
  return (
    <div className="flex gap-3">
      <Icono nombre={icono} tamano="sm" className="mt-0.5 shrink-0 text-brand-primary-600" />
      <div className="min-w-0">
        <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">{etiqueta}</dt>
        <dd className="text-sm text-slate-800">{children}</dd>
      </div>
    </div>
  );
}

function TarjetaSucursal({ sucursal: s }: { sucursal: SucursalPublica }) {
  const mapa = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`Zapatería Don David ${s.domicilio}`)}`;
  return (
    <article className="flex h-full flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-primary-50 text-brand-primary-700">
          <Icono nombre="storefront" />
        </span>
        <h2 className="text-lg font-bold text-slate-900">{s.nombre}</h2>
      </div>
      <dl className="mt-4 flex-1 space-y-3">
        <Renglon icono="location_on" etiqueta="Domicilio">
          <a href={mapa} target="_blank" rel="noopener noreferrer" className="hover:text-brand-primary-700 hover:underline">
            {s.domicilio || '—'}
          </a>
        </Renglon>
        <Renglon icono="schedule" etiqueta="Horario">
          {s.horario_atencion || '—'}
        </Renglon>
        <Renglon icono="call" etiqueta="Teléfono">
          {s.telefono ? (
            <a href={`tel:${s.telefono}`} className="tabular-nums hover:text-brand-primary-700 hover:underline">
              {formatearTelefono(s.telefono)}
            </a>
          ) : (
            '—'
          )}
        </Renglon>
      </dl>
      <div className="mt-5 flex flex-col gap-2">
        <BotonWhatsApp whatsapp={s.whatsapp} mensaje={`Hola, Zapatería Don David ${s.nombre}. Quisiera información sobre su calzado.`} anchoCompleto>
          WhatsApp {formatearTelefono(s.whatsapp)}
        </BotonWhatsApp>
        <Link
          to={`/catalogo?sucursal=${encodeURIComponent(s.id)}`}
          className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary-500"
        >
          <Icono nombre="steps" tamano="sm" />
          Ver calzado disponible aquí
        </Link>
      </div>
    </article>
  );
}
