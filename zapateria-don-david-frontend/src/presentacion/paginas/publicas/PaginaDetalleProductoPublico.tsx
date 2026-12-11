/**
 * Detalle de calzado público (agente 09-catalogo) · ruta `/catalogo/producto/:id`. Sin sesión.
 *
 * - `catalogo.obtenerProducto(id)` da la variante abierta; las demás variantes (colores y tallas)
 *   se obtienen con `catalogo.consultar({ marca })` y se agrupan aquí por misma marca y modelo.
 * - Tabla de disponibilidad real por sucursal de la talla y color elegidos, cruzada con
 *   `catalogo.listarSucursales` para mostrar domicilio y horario.
 * - Botón de WhatsApp de la sucursal elegida con mensaje prellenado (modelo, color, talla y sucursal).
 * - Sin carrito ni pagos en línea.
 */
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { ProductoCatalogo, SucursalPublica } from '@/dominio';
import { casosUso } from '@/infraestructura/contenedor';
import { formatearTelefono, useCarga } from '@/presentacion/componentes/crud';
import {
  Alerta,
  Badge,
  EstadoError,
  Icono,
  SkeletonLoader,
  Tabla,
  cx,
  formatearMoneda,
  formatearTalla,
  type ColumnaTabla,
} from '@/presentacion/componentes/ui';
import { BotonWhatsApp, ImagenCalzado, claveModeloPublico } from './PaginaCatalogoPublico';

interface FilaDisponibilidad {
  sucursal_id: string;
  nombre: string;
  cantidad: number;
  whatsapp: string;
  sucursal: SucursalPublica | null;
}

interface DatosDetalle {
  producto: ProductoCatalogo;
  variantes: ProductoCatalogo[];
}

const normalizar = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

function mensajeWhatsApp(p: ProductoCatalogo, sucursal: string, cantidad: number): string {
  const base = `Hola, Zapatería Don David ${sucursal}. Me interesa el modelo ${p.marca} ${p.modelo}, color ${p.color}, talla ${formatearTalla(p.talla)} (${formatearMoneda(p.precio_publico, { conCodigo: false })}).`;
  return cantidad > 0
    ? `${base} ¿Me pueden apartar un par o darme más información?`
    : `${base} Vi que está agotado en esta sucursal, ¿me avisan cuándo llega o si pueden conseguirlo?`;
}

export function PaginaDetalleProductoPublico() {
  const { id = '' } = useParams<{ id: string }>();

  const datos = useCarga<DatosDetalle>(async () => {
    const producto = await casosUso.catalogo.obtenerProducto.ejecutar(id);
    const mismaMarca = await casosUso.catalogo.consultar.ejecutar({ marca: producto.marca });
    const clave = claveModeloPublico(producto);
    const variantes = mismaMarca.filter((p) => claveModeloPublico(p) === clave);
    if (!variantes.some((v) => v.id === producto.id)) variantes.push(producto);
    return { producto, variantes };
  }, [id]);
  const sucursales = useCarga(() => casosUso.catalogo.listarSucursales.ejecutar(), []);

  return (
    <div className="min-h-screen bg-slate-50">
      <main className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        <nav aria-label="Ruta de navegación" className="text-sm">
          <Link to="/catalogo" className="inline-flex items-center gap-1 font-medium text-brand-primary-700 hover:underline">
            <Icono nombre="arrow_back" tamano="sm" />
            Volver al catálogo
          </Link>
        </nav>

        {datos.cargando && !datos.datos ? (
          <SkeletonLoader variante="formulario" filas={6} />
        ) : !datos.datos ? (
          <EstadoError
            titulo="Producto no disponible"
            mensaje={datos.error ?? 'Este calzado ya no está en el catálogo.'}
            alReintentar={() => datos.recargar()}
            accion={
              <Link to="/catalogo" className="font-semibold text-brand-primary-700 hover:underline">
                Ver todo el catálogo
              </Link>
            }
          />
        ) : (
          <DetalleModelo key={datos.datos.producto.id} {...datos.datos} sucursales={sucursales.datos ?? []} />
        )}
      </main>
    </div>
  );
}

function DetalleModelo({ producto, variantes, sucursales }: DatosDetalle & { sucursales: SucursalPublica[] }) {
  const colores = useMemo(() => {
    const vistos = new Map<string, string>();
    for (const v of variantes) if (!vistos.has(normalizar(v.color))) vistos.set(normalizar(v.color), v.color);
    return [...vistos.values()].sort((a, b) => a.localeCompare(b, 'es'));
  }, [variantes]);

  const [color, setColor] = useState(producto.color);
  const tallas = useMemo(
    () => variantes.filter((v) => normalizar(v.color) === normalizar(color)).sort((a, b) => a.talla - b.talla),
    [variantes, color],
  );
  const [varianteId, setVarianteId] = useState(producto.id);
  const variante = tallas.find((t) => t.id === varianteId) ?? tallas[0] ?? producto;

  function elegirColor(nuevo: string) {
    setColor(nuevo);
    const delColor = variantes.filter((v) => normalizar(v.color) === normalizar(nuevo));
    const mismaTalla = delColor.find((v) => v.talla === variante.talla);
    const conStock = delColor.find((v) => v.total_disponible > 0);
    setVarianteId((mismaTalla ?? conStock ?? delColor[0])?.id ?? producto.id);
  }

  // Disponibilidad de la variante elegida cruzada con el directorio de sucursales.
  const filas: FilaDisponibilidad[] = useMemo(() => {
    const porId = new Map(sucursales.map((s) => [s.id, s]));
    return variante.disponibilidad
      .map((d) => ({
        sucursal_id: d.sucursal_id,
        nombre: d.sucursal_nombre,
        cantidad: d.cantidad,
        whatsapp: porId.get(d.sucursal_id)?.whatsapp || d.whatsapp,
        sucursal: porId.get(d.sucursal_id) ?? null,
      }))
      .sort((a, b) => Number(b.cantidad > 0) - Number(a.cantidad > 0) || a.nombre.localeCompare(b.nombre, 'es'));
  }, [variante, sucursales]);

  const [sucursalId, setSucursalId] = useState<string | null>(null);
  useEffect(() => {
    // Al cambiar de variante, sugerir la primera sucursal con existencia si la elegida no tiene.
    setSucursalId((actual) => {
      const fila = filas.find((f) => f.sucursal_id === actual);
      if (fila && fila.cantidad > 0) return actual;
      return (filas.find((f) => f.cantidad > 0) ?? filas[0])?.sucursal_id ?? null;
    });
  }, [filas]);
  const elegida = filas.find((f) => f.sucursal_id === sucursalId) ?? null;
  const conStock = filas.filter((f) => f.cantidad > 0).length;

  const columnas: ColumnaTabla<FilaDisponibilidad>[] = [
    {
      clave: 'sucursal',
      encabezado: 'Sucursal',
      principal: true,
      celda: (f) => (
        <span className="inline-flex items-center gap-2">
          <input
            type="radio"
            name="sucursal-contacto"
            checked={f.sucursal_id === sucursalId}
            onChange={() => setSucursalId(f.sucursal_id)}
            aria-label={`Contactar a ${f.nombre}`}
            className="h-4 w-4 accent-brand-primary-700"
          />
          <span className="font-semibold text-slate-900">{f.nombre}</span>
        </span>
      ),
    },
    {
      clave: 'existencia',
      encabezado: 'Existencia',
      celda: (f) =>
        f.cantidad > 0 ? (
          <Badge tono={f.cantidad <= 2 ? 'advertencia' : 'exito'} icono="check_circle" tamano="sm">
            {f.cantidad} {f.cantidad === 1 ? 'par' : 'pares'}
          </Badge>
        ) : (
          <Badge tono="error" icono="block" tamano="sm">
            Agotado
          </Badge>
        ),
    },
    { clave: 'domicilio', encabezado: 'Domicilio', claseCelda: 'max-w-xs', celda: (f) => f.sucursal?.domicilio ?? '—' },
    { clave: 'horario', encabezado: 'Horario', celda: (f) => f.sucursal?.horario_atencion ?? '—' },
  ];

  return (
    <article className="space-y-8">
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
        <div className="relative aspect-square overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <ImagenCalzado src={variante.imagen_url ?? producto.imagen_url} alt={`${variante.marca} ${variante.modelo} color ${variante.color}`} />
          {variante.en_oferta && (
            <span className="absolute left-4 top-4">
              <Badge tono="acento" icono="sell">
                Oferta
              </Badge>
            </span>
          )}
        </div>

        <div className="space-y-6">
          <header>
            <p className="text-sm font-semibold uppercase tracking-wide text-brand-accent-700">{variante.marca}</p>
            <h1 className="text-3xl font-bold text-slate-900">{variante.modelo}</h1>
            <p className="mt-3 text-3xl font-bold tabular-nums text-slate-900">{formatearMoneda(variante.precio_publico)}</p>
            {variante.descripcion && <p className="mt-3 text-slate-600">{variante.descripcion}</p>}
          </header>

          <fieldset>
            <legend className="mb-2 text-sm font-semibold text-slate-900">
              Color: <span className="font-normal text-slate-600">{color}</span>
            </legend>
            <div className="flex flex-wrap gap-2">
              {colores.map((c) => {
                const activo = normalizar(c) === normalizar(color);
                return (
                  <button
                    key={c}
                    type="button"
                    aria-pressed={activo}
                    onClick={() => elegirColor(c)}
                    className={cx(
                      'h-10 rounded-lg border px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary-500',
                      activo ? 'border-brand-primary-700 bg-brand-primary-700 text-white' : 'border-slate-300 bg-white text-slate-700 hover:border-brand-primary-400',
                    )}
                  >
                    {c}
                  </button>
                );
              })}
            </div>
          </fieldset>

          <fieldset>
            <legend className="mb-2 text-sm font-semibold text-slate-900">
              Talla: <span className="font-normal text-slate-600">{formatearTalla(variante.talla)}</span>
            </legend>
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
              {tallas.map((t) => {
                const activo = t.id === variante.id;
                const agotada = t.total_disponible === 0;
                return (
                  <button
                    key={t.id}
                    type="button"
                    aria-pressed={activo}
                    aria-label={`Talla ${formatearTalla(t.talla)}${agotada ? ', agotada' : ''}`}
                    onClick={() => setVarianteId(t.id)}
                    className={cx(
                      'h-12 rounded-lg border text-sm font-semibold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary-500',
                      activo
                        ? 'border-brand-primary-700 bg-brand-primary-700 text-white'
                        : agotada
                          ? 'border-slate-200 bg-slate-50 text-slate-400 line-through'
                          : 'border-slate-300 bg-white text-slate-800 hover:border-brand-primary-400',
                    )}
                  >
                    {formatearTalla(t.talla)}
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-xs text-slate-500">Tallas tachadas: sin existencia en ninguna sucursal por ahora.</p>
          </fieldset>

          <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
            {elegida ? (
              <>
                <p className="text-sm text-emerald-900">
                  {elegida.cantidad > 0 ? (
                    <>
                      <strong>{elegida.nombre}</strong> tiene {elegida.cantidad} {elegida.cantidad === 1 ? 'par' : 'pares'} en talla{' '}
                      {formatearTalla(variante.talla)}.
                    </>
                  ) : (
                    <>
                      Talla {formatearTalla(variante.talla)} agotada en <strong>{elegida.nombre}</strong>. Pregunta por disponibilidad.
                    </>
                  )}
                </p>
                <BotonWhatsApp whatsapp={elegida.whatsapp} mensaje={mensajeWhatsApp(variante, elegida.nombre, elegida.cantidad)} tamano="lg" anchoCompleto>
                  Pedir por WhatsApp a {elegida.nombre}
                </BotonWhatsApp>
                <p className="text-xs text-emerald-800">
                  Se abre WhatsApp con el modelo, color, talla y sucursal ya escritos. Elige otra sucursal en la tabla de abajo si lo prefieres.
                </p>
              </>
            ) : (
              <p className="text-sm text-emerald-900">No hay sucursales disponibles en este momento.</p>
            )}
          </div>
          <p className="text-xs text-slate-500">El pago se realiza en tienda. No hay compras ni pagos en línea.</p>
        </div>
      </div>

      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h2 className="text-xl font-bold text-slate-900">Disponibilidad por sucursal</h2>
          <p className="text-sm text-slate-500">
            {variante.color} · talla {formatearTalla(variante.talla)} · en {conStock} de {filas.length} sucursales
          </p>
        </div>
        {conStock === 0 && (
          <Alerta tono="advertencia" titulo="Talla agotada">
            Por ahora no hay existencias de esta talla y color. Escríbenos y te avisamos cuando llegue.
          </Alerta>
        )}
        <Tabla
          titulo="Disponibilidad por sucursal"
          tamano="MD"
          puntoQuiebre="md"
          columnas={columnas}
          filas={filas}
          obtenerClave={(f) => f.sucursal_id}
          esFilaSeleccionada={(f) => f.sucursal_id === sucursalId}
          alSeleccionarFila={(f) => setSucursalId(f.sucursal_id)}
          acciones={(f) => (
            <BotonWhatsApp whatsapp={f.whatsapp} mensaje={mensajeWhatsApp(variante, f.nombre, f.cantidad)} tamano="sm">
              <span className="sr-only">WhatsApp de </span>
              {f.sucursal ? formatearTelefono(f.whatsapp) : 'WhatsApp'}
            </BotonWhatsApp>
          )}
        />
      </section>
    </article>
  );
}
