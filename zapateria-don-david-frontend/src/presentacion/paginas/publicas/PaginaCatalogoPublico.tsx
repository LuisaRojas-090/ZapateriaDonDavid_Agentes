/**
 * Catálogo público (agente 09-catalogo) · ruta `/catalogo`. Sin sesión.
 *
 * - Banner institucional con ofertas vigentes y disponibilidad en tiempo real.
 * - Búsqueda y filtros por sucursal, marca, talla, color y solo ofertas (`catalogo.consultar`,
 *   opciones de `catalogo.obtenerOpciones`, sucursales de `catalogo.listarSucursales`).
 * - Tarjetas por modelo y color con precio, oferta y disponibilidad («Disponible en X sucursales» / «Agotado»).
 * - Portal informativo: sin carrito ni pagos en línea; el contacto es por WhatsApp de cada sucursal.
 *
 * Los productos públicos nunca traen costo de adquisición ni precio mínimo (los normaliza el dominio).
 * Acepta filtros iniciales por URL: `?sucursal=<id>&marca=<marca>&ofertas=1`.
 */
import { useMemo, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { enlaceWhatsApp, type ProductoCatalogo, type SucursalPublica, type ValoresFiltrosCatalogo } from '@/dominio';
import { casosUso } from '@/infraestructura/contenedor';
import { useCarga } from '@/presentacion/componentes/crud';
import {
  Badge,
  BarraBusqueda,
  Boton,
  CasillaVerificacion,
  EstadoError,
  EstadoVacio,
  Icono,
  Selector,
  SkeletonLoader,
  cx,
  formatearMoneda,
  formatearTalla,
} from '@/presentacion/componentes/ui';

// ===========================================================================
// Piezas compartidas del portal público (las importan las demás páginas del agente 09)
// ===========================================================================

/** Ruta pública del detalle de un producto. */
export const rutaProductoPublico = (id: string) => `/catalogo/producto/${encodeURIComponent(id)}`;

/** Enlace directo a WhatsApp con mensaje prellenado (abre en una pestaña nueva). */
export function BotonWhatsApp({
  whatsapp,
  mensaje,
  children = 'WhatsApp',
  tamano = 'md',
  anchoCompleto = false,
  className,
}: {
  whatsapp: string;
  mensaje?: string;
  children?: ReactNode;
  tamano?: 'sm' | 'md' | 'lg';
  anchoCompleto?: boolean;
  className?: string;
}) {
  const deshabilitado = whatsapp.replace(/\D/g, '').length < 10;
  const clases = cx(
    'inline-flex items-center justify-center gap-2 rounded-lg font-semibold shadow-sm transition-colors',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2',
    tamano === 'sm' ? 'h-9 px-3 text-sm' : tamano === 'lg' ? 'h-12 px-6 text-base' : 'h-10 px-4 text-sm',
    anchoCompleto && 'w-full',
    deshabilitado ? 'cursor-not-allowed bg-slate-200 text-slate-500' : 'bg-emerald-600 text-white hover:bg-emerald-700 active:bg-emerald-800',
    className,
  );
  if (deshabilitado) {
    return (
      <span className={clases} aria-disabled="true" title="Esta sucursal no tiene WhatsApp registrado">
        <Icono nombre="chat" tamano="sm" />
        {children}
      </span>
    );
  }
  return (
    <a href={enlaceWhatsApp(whatsapp, mensaje)} target="_blank" rel="noopener noreferrer" className={clases}>
      <Icono nombre="chat" tamano="sm" />
      {children}
    </a>
  );
}

/** Imagen del modelo o ilustración de respaldo si no hay foto. */
export function ImagenCalzado({ src, alt, className }: { src: string | null; alt: string; className?: string }) {
  const [fallo, setFallo] = useState(false);
  if (src && !fallo) {
    return <img src={src} alt={alt} loading="lazy" onError={() => setFallo(true)} className={cx('h-full w-full object-cover', className)} />;
  }
  return (
    <div
      role="img"
      aria-label={alt}
      className={cx('flex h-full w-full items-center justify-center bg-gradient-to-br from-brand-primary-50 to-brand-accent-50 text-brand-primary-300', className)}
    >
      <Icono nombre="steps" className="text-6xl" />
    </div>
  );
}

/** Agrupa variantes (tallas) del mismo modelo y color. */
export interface ModeloColor {
  clave: string;
  marca: string;
  modelo: string;
  color: string;
  productos: ProductoCatalogo[];
}

const normalizar = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();

export const claveModeloPublico = (p: Pick<ProductoCatalogo, 'marca' | 'modelo'>) => `${normalizar(p.marca)}|${normalizar(p.modelo)}`;

export function agruparPorModeloColor(productos: ProductoCatalogo[]): ModeloColor[] {
  const grupos = new Map<string, ModeloColor>();
  for (const p of productos) {
    const clave = `${claveModeloPublico(p)}|${normalizar(p.color)}`;
    const g = grupos.get(clave) ?? { clave, marca: p.marca, modelo: p.modelo, color: p.color, productos: [] };
    g.productos.push(p);
    grupos.set(clave, g);
  }
  for (const g of grupos.values()) g.productos.sort((a, b) => a.talla - b.talla);
  return [...grupos.values()];
}

// ===========================================================================
// Página
// ===========================================================================

const TODAS = '';

export function PaginaCatalogoPublico() {
  const [parametros] = useSearchParams();
  const [texto, setTexto] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [sucursalId, setSucursalId] = useState(parametros.get('sucursal') ?? TODAS);
  const [marca, setMarca] = useState(parametros.get('marca') ?? '');
  const [talla, setTalla] = useState('');
  const [color, setColor] = useState('');
  const [soloOfertas, setSoloOfertas] = useState(parametros.get('ofertas') === '1');

  const opciones = useCarga(() => casosUso.catalogo.obtenerOpciones.ejecutar(), []);
  const sucursales = useCarga(() => casosUso.catalogo.listarSucursales.ejecutar(), []);

  const filtros: ValoresFiltrosCatalogo = { busqueda, marca, talla, color, sucursal_id: sucursalId, solo_ofertas: soloOfertas };
  const productos = useCarga(
    () => casosUso.catalogo.consultar.ejecutar(filtros),
    [busqueda, marca, talla, color, sucursalId, soloOfertas],
  );

  const grupos = useMemo(() => agruparPorModeloColor(productos.datos ?? []), [productos.datos]);
  const hayFiltros = Boolean(busqueda || marca || talla || color || sucursalId || soloOfertas);
  const ofertas = useMemo(() => new Set((productos.datos ?? []).filter((p) => p.en_oferta).map((p) => claveModeloPublico(p))).size, [productos.datos]);
  const sucursalElegida = (sucursales.datos ?? []).find((s) => s.id === sucursalId) ?? null;

  function limpiar() {
    setTexto('');
    setBusqueda('');
    setSucursalId(TODAS);
    setMarca('');
    setTalla('');
    setColor('');
    setSoloOfertas(false);
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <BannerCatalogo
        totalSucursales={sucursales.datos?.length ?? null}
        alVerOfertas={() => setSoloOfertas(true)}
        ofertasActivas={soloOfertas}
        modelosEnOferta={soloOfertas || hayFiltros ? null : ofertas}
      />

      <main className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        <section aria-label="Filtros del catálogo" className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <BarraBusqueda
            valor={texto}
            onCambio={setTexto}
            onBuscar={setBusqueda}
            cargando={productos.cargando && busqueda !== ''}
            placeholder="Busca por marca, modelo o color…"
            etiqueta="Buscar calzado"
            tamano="lg"
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Selector
              etiqueta="Sucursal"
              icono="storefront"
              placeholder="Todas las sucursales"
              limpiable
              cargando={sucursales.cargando}
              valor={sucursalId || null}
              onCambio={(v) => setSucursalId(v ?? TODAS)}
              opciones={(sucursales.datos ?? []).map((s) => ({ valor: s.id, etiqueta: s.nombre }))}
              reservarEspacioMensaje={false}
            />
            <Selector
              etiqueta="Marca"
              placeholder="Todas las marcas"
              limpiable
              buscable
              cargando={opciones.cargando}
              valor={marca || null}
              onCambio={(v) => setMarca(v ?? '')}
              opciones={(opciones.datos?.marcas ?? []).map((m) => ({ valor: m, etiqueta: m }))}
              reservarEspacioMensaje={false}
            />
            <Selector
              etiqueta="Talla"
              placeholder="Todas las tallas"
              limpiable
              cargando={opciones.cargando}
              valor={talla || null}
              onCambio={(v) => setTalla(v ?? '')}
              opciones={(opciones.datos?.tallas ?? []).map((t) => ({ valor: String(t), etiqueta: formatearTalla(t) }))}
              reservarEspacioMensaje={false}
            />
            <Selector
              etiqueta="Color"
              placeholder="Todos los colores"
              limpiable
              buscable
              cargando={opciones.cargando}
              valor={color || null}
              onCambio={(v) => setColor(v ?? '')}
              opciones={(opciones.datos?.colores ?? []).map((c) => ({ valor: c, etiqueta: c }))}
              reservarEspacioMensaje={false}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CasillaVerificacion estilo="interruptor" etiqueta="Solo ofertas" checked={soloOfertas} onCambio={setSoloOfertas} />
            <div className="flex items-center gap-3 text-sm text-slate-500">
              <span aria-live="polite">
                {productos.datos ? `${grupos.length} modelo(s)` : ''}
                {sucursalElegida ? ` con existencia en ${sucursalElegida.nombre}` : ''}
              </span>
              {hayFiltros && (
                <Boton variante="fantasma" tamano="sm" iconoInicio="filter_alt_off" onClick={limpiar}>
                  Limpiar filtros
                </Boton>
              )}
            </div>
          </div>
        </section>

        {productos.cargando && !productos.datos ? (
          <SkeletonLoader variante="tarjetas" filas={8} />
        ) : productos.error && !productos.datos ? (
          <EstadoError mensaje={productos.error} alReintentar={() => productos.recargar()} />
        ) : grupos.length === 0 ? (
          <EstadoVacio
            icono="search_off"
            titulo="No encontramos calzado con esos filtros"
            subtitulo="Prueba con otra talla, color o sucursal."
            accion={
              hayFiltros ? (
                <Boton variante="secundario" iconoInicio="filter_alt_off" onClick={limpiar}>
                  Limpiar filtros
                </Boton>
              ) : undefined
            }
          />
        ) : (
          <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" aria-busy={productos.cargando}>
            {grupos.map((g) => (
              <li key={g.clave}>
                <TarjetaModelo grupo={g} sucursalFiltro={sucursalElegida} />
              </li>
            ))}
          </ul>
        )}

        <p className="text-center text-xs text-slate-500">
          Las compras se realizan en tienda. Para apartar un par, contáctanos por WhatsApp desde el detalle del producto.
        </p>
      </main>
    </div>
  );
}

function BannerCatalogo({
  totalSucursales,
  modelosEnOferta,
  ofertasActivas,
  alVerOfertas,
}: {
  totalSucursales: number | null;
  modelosEnOferta: number | null;
  ofertasActivas: boolean;
  alVerOfertas: () => void;
}) {
  return (
    <header className="bg-gradient-to-br from-brand-primary-800 via-brand-primary-700 to-brand-primary-600 text-white">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-10 sm:px-6 md:flex-row md:items-center md:justify-between">
        <div className="max-w-2xl">
          <p className="text-sm font-semibold uppercase tracking-wider text-brand-accent-200">Zapatería Don David</p>
          <h1 className="mt-2 text-3xl font-bold sm:text-4xl">Encuentra tu par, en la tienda más cercana</h1>
          <p className="mt-3 text-brand-primary-100">
            Existencias en tiempo real por sucursal{totalSucursales ? ` (${totalSucursales} tiendas)` : ''}. Elige modelo, color y talla y escríbenos por
            WhatsApp para apartarlo.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            {!ofertasActivas && (
              <button
                type="button"
                onClick={alVerOfertas}
                className="inline-flex h-11 items-center gap-2 rounded-lg bg-brand-accent-600 px-5 font-semibold text-white shadow-sm transition-colors hover:bg-brand-accent-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <Icono nombre="sell" tamano="sm" />
                Ver ofertas{modelosEnOferta ? ` (${modelosEnOferta})` : ''}
              </button>
            )}
            <Link
              to="/sucursales-horarios"
              className="inline-flex h-11 items-center gap-2 rounded-lg border border-white/40 px-5 font-semibold text-white transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <Icono nombre="storefront" tamano="sm" />
              Sucursales y horarios
            </Link>
            <Link
              to="/consulta-apartado"
              className="inline-flex h-11 items-center gap-2 rounded-lg border border-white/40 px-5 font-semibold text-white transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <Icono nombre="bookmark" tamano="sm" />
              Consultar mi apartado
            </Link>
          </div>
        </div>
        <div className="hidden h-40 w-40 shrink-0 items-center justify-center rounded-full bg-white/10 md:flex" aria-hidden>
          <Icono nombre="steps" className="text-[96px] text-brand-accent-200" />
        </div>
      </div>
    </header>
  );
}

function TarjetaModelo({ grupo, sucursalFiltro }: { grupo: ModeloColor; sucursalFiltro: SucursalPublica | null }) {
  const conStock = grupo.productos.filter((p) => p.total_disponible > 0);
  const sucursalesConStock = new Set(grupo.productos.flatMap((p) => p.disponibilidad.filter((d) => d.cantidad > 0).map((d) => d.sucursal_id)));
  const precios = grupo.productos.map((p) => p.precio_publico);
  const minimo = Math.min(...precios);
  const maximo = Math.max(...precios);
  const enOferta = grupo.productos.some((p) => p.en_oferta);
  const destacado = conStock[0] ?? grupo.productos[0];
  const imagen = grupo.productos.find((p) => p.imagen_url)?.imagen_url ?? null;
  const agotado = conStock.length === 0;

  return (
    <Link
      to={rutaProductoPublico(destacado.id)}
      className="group flex h-full flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary-500"
    >
      <div className="relative aspect-[4/3] overflow-hidden bg-slate-100">
        <ImagenCalzado src={imagen} alt={`${grupo.marca} ${grupo.modelo} color ${grupo.color}`} className={cx('transition-transform duration-300 group-hover:scale-105', agotado && 'opacity-60')} />
        {enOferta && (
          <span className="absolute left-3 top-3">
            <Badge tono="acento" icono="sell">
              Oferta
            </Badge>
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-brand-accent-700">{grupo.marca}</p>
          <h2 className="font-semibold text-slate-900">{grupo.modelo}</h2>
          <p className="text-sm text-slate-500">{grupo.color}</p>
        </div>
        <p className="text-lg font-bold tabular-nums text-slate-900">
          {minimo === maximo ? formatearMoneda(minimo, { conCodigo: false }) : `Desde ${formatearMoneda(minimo, { conCodigo: false })}`}
        </p>
        <p className="text-xs text-slate-500">
          Tallas: {grupo.productos.map((p) => formatearTalla(p.talla)).join(', ')}
        </p>
        <div className="mt-auto pt-1">
          {agotado ? (
            <Badge tono="error" icono="block">
              Agotado
            </Badge>
          ) : sucursalFiltro ? (
            <Badge tono="exito" icono="check_circle">
              Disponible en {sucursalFiltro.nombre}
            </Badge>
          ) : (
            <Badge tono="exito" icono="check_circle">
              Disponible en {sucursalesConStock.size} {sucursalesConStock.size === 1 ? 'sucursal' : 'sucursales'}
            </Badge>
          )}
        </div>
      </div>
    </Link>
  );
}
