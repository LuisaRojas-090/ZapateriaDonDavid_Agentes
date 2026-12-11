/**
 * Inventario y Precios (agente 06-crud) · ruta `/inventario-precios`.
 *
 * - Consulta multisucursal con búsqueda instantánea (marca, modelo, color, talla) y chips por sucursal,
 *   disponibilidad y estado comercial. Las existencias se refrescan solas cada 30 s y tras cada operación.
 * - Alta y baja lógica: Dueño y Gerente (`inventario.alta`). Edición descriptiva: también Almacenista.
 * - Precios: solo con F07 (`precios.modificar`), que registra cada cambio en la bitácora auditada.
 * - `costo_adquisicion` nunca llega al DOM de Vendedor ni Almacenista: el caso de uso ya lo omite
 *   y además la columna y los campos se filtran por rol.
 */
import { useEffect, useMemo, useState } from 'react';
import type { ArticuloInventario } from '@/aplicacion';
import {
  ESQUEMA_CALZADO,
  ESQUEMA_MODIFICACION_PRECIO,
  REGLAS_NEGOCIO,
  describirCalzado,
  puedeVerCostos,
  tieneAccesoGlobal,
  type Calzado,
  type ContextoCalzado,
  type HistorialPrecio,
  type Id,
  type ValoresCalzado,
  type ValoresModificacionPrecio,
} from '@/dominio';
import { casosUso } from '@/infraestructura/contenedor';
import {
  ContenedorModulo,
  BarraFiltros,
  DatoDetalle,
  EncabezadoModulo,
  GrupoFiltro,
  coincideBusqueda,
  mensajeDeError,
  notificarErrorCasoUso,
  useCarga,
} from '@/presentacion/componentes/crud';
import {
  Alerta,
  Badge,
  BadgeEstado,
  BarraAccionesFormulario,
  BarraBusqueda,
  Boton,
  CampoTexto,
  CasillaVerificacion,
  Chips,
  EstadoVacio,
  Formulario,
  Modal,
  ModalConfirmacionDestructiva,
  SeccionFormulario,
  Selector,
  Tabla,
  TarjetaKpi,
  formatearFechaHora,
  formatearMoneda,
  formatearNumero,
  formatearTalla,
  useFormularioReglas,
  useToast,
  type ColumnaTabla,
  type OpcionChip,
  type OrdenTabla,
} from '@/presentacion/componentes/ui';
import { useSesionActiva } from '@/presentacion/contexto/ContextoAutenticacion';
import { FiltroPermiso, SoloConCostos } from '@/presentacion/rutas/FiltroPermiso';
import { columnasSegunRol } from '@/presentacion/utilidades/permisosUi';

const INTERVALO_REFRESCO_MS = 30_000;

type Disponibilidad = 'DISPONIBLE' | 'STOCK_BAJO' | 'AGOTADO';
type Marca = 'PRECIO_FIJO' | 'OFERTA' | 'OCULTO' | 'BAJA';

const OPCIONES_DISPONIBILIDAD: OpcionChip<Disponibilidad>[] = [
  { valor: 'DISPONIBLE', etiqueta: 'Disponible', icono: 'check_circle' },
  { valor: 'STOCK_BAJO', etiqueta: 'Stock bajo', icono: 'warning' },
  { valor: 'AGOTADO', etiqueta: 'Agotado', icono: 'block' },
];

function disponibilidadDe(cantidad: number): Disponibilidad {
  if (cantidad <= 0) return 'AGOTADO';
  if (cantidad <= REGLAS_NEGOCIO.EXISTENCIA_BAJA) return 'STOCK_BAJO';
  return 'DISPONIBLE';
}

/** Pares disponibles en la sucursal elegida, o el total si se consultan todas. */
function existenciaEn(a: ArticuloInventario, sucursalId: Id | null): { disponible: number; apartado: number } {
  if (!sucursalId) return { disponible: a.total_disponible, apartado: a.total_apartado };
  const e = a.existencias.find((x) => x.sucursal_id === sucursalId);
  return { disponible: e?.cantidad ?? 0, apartado: e?.cantidad_apartada ?? 0 };
}

// ===========================================================================
// Página
// ===========================================================================

export function PaginaInventarioPrecios() {
  const { empleado: actor, rol, sucursales, sucursalActivaId, tienePermiso } = useSesionActiva();
  const toast = useToast();

  const puedeAlta = tienePermiso('inventario.alta');
  const puedeEditar = tienePermiso('inventario.editar');
  const puedePrecios = tienePermiso('precios.modificar');
  const puedeHistorial = tienePermiso('precios.ver_historial');
  const verCostos = puedeVerCostos(rol);

  const inventario = useCarga(
    () => casosUso.inventario.listar.ejecutar(actor, { incluir_inactivos: puedeAlta }),
    [actor.id, puedeAlta],
  );

  // Existencias siempre al día: refresco silencioso periódico.
  useEffect(() => {
    const t = window.setInterval(() => void inventario.recargar(true), INTERVALO_REFRESCO_MS);
    return () => window.clearInterval(t);
  }, [inventario.recargar]);

  // ----- Filtros -----
  const [busqueda, setBusqueda] = useState('');
  const [sucursalFiltro, setSucursalFiltro] = useState<Id[]>(sucursalActivaId ? [sucursalActivaId] : []);
  const [disponibilidad, setDisponibilidad] = useState<Disponibilidad[]>([]);
  const [marcas, setMarcas] = useState<Marca[]>([]);
  const [marcaComercial, setMarcaComercial] = useState<string | null>(null);
  const [talla, setTalla] = useState<string | null>(null);
  const [orden, setOrden] = useState<OrdenTabla | null>({ clave: 'articulo', direccion: 'asc' });
  const sucursalId = sucursalFiltro[0] ?? null;

  const articulos = inventario.datos ?? [];

  const opcionesSucursal = useMemo<OpcionChip<Id>[]>(
    () => sucursales.map((s) => ({ valor: s.id, etiqueta: s.nombre, icono: 'storefront' })),
    [sucursales],
  );
  const opcionesMarca = useMemo(
    () => [...new Set(articulos.map((a) => a.calzado.marca))].sort((a, b) => a.localeCompare(b, 'es')).map((m) => ({ valor: m, etiqueta: m })),
    [articulos],
  );
  const opcionesTalla = useMemo(
    () =>
      [...new Set(articulos.map((a) => a.calzado.talla))]
        .sort((a, b) => a - b)
        .map((t) => ({ valor: String(t), etiqueta: `Talla ${formatearTalla(t)}` })),
    [articulos],
  );
  const opcionesMarcas = useMemo<OpcionChip<Marca>[]>(() => {
    const base: OpcionChip<Marca>[] = [
      { valor: 'PRECIO_FIJO', etiqueta: 'Precio fijo', icono: 'lock' },
      { valor: 'OFERTA', etiqueta: 'En oferta', icono: 'sell' },
      { valor: 'OCULTO', etiqueta: 'Oculto en catálogo', icono: 'visibility_off' },
    ];
    return puedeAlta ? [...base, { valor: 'BAJA', etiqueta: 'Dados de baja', icono: 'archive' }] : base;
  }, [puedeAlta]);

  const filtrados = useMemo(() => {
    const lista = articulos.filter((art) => {
      const c = art.calzado;
      // Los artículos dados de baja solo se ven con su chip.
      if (marcas.includes('BAJA') ? c.activo : !c.activo) return false;
      if (marcaComercial && c.marca !== marcaComercial) return false;
      if (talla && String(c.talla) !== talla) return false;
      if (marcas.includes('PRECIO_FIJO') && !c.precio_fijo) return false;
      if (marcas.includes('OFERTA') && !c.en_oferta) return false;
      if (marcas.includes('OCULTO') && c.visible_catalogo) return false;
      if (disponibilidad.length > 0 && !disponibilidad.includes(disponibilidadDe(existenciaEn(art, sucursalId).disponible))) {
        return false;
      }
      return coincideBusqueda(busqueda, [c.marca, c.modelo, c.color, formatearTalla(c.talla), `t${c.talla}`]);
    });
    if (!orden) return lista;
    const signo = orden.direccion === 'asc' ? 1 : -1;
    const valor = (a: ArticuloInventario): string | number => {
      switch (orden.clave) {
        case 'talla':
          return a.calzado.talla;
        case 'precio_publico':
          return a.calzado.precio_publico;
        case 'existencias':
          return existenciaEn(a, sucursalId).disponible;
        default:
          return describirCalzado(a.calzado).toLowerCase();
      }
    };
    return [...lista].sort((x, y) => {
      const a = valor(x);
      const b = valor(y);
      return (typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b), 'es')) * signo;
    });
  }, [articulos, busqueda, marcas, marcaComercial, talla, disponibilidad, sucursalId, orden]);

  const resumen = useMemo(() => {
    const activos = articulos.filter((a) => a.calzado.activo);
    const pares = activos.reduce((s, a) => s + existenciaEn(a, sucursalId).disponible, 0);
    const apartados = activos.reduce((s, a) => s + existenciaEn(a, sucursalId).apartado, 0);
    const bajos = activos.filter((a) => disponibilidadDe(existenciaEn(a, sucursalId).disponible) !== 'DISPONIBLE').length;
    return { modelos: activos.length, pares, apartados, bajos };
  }, [articulos, sucursalId]);

  const hayFiltros = Boolean(busqueda || disponibilidad.length || marcas.length || marcaComercial || talla);
  function limpiarFiltros() {
    setBusqueda('');
    setDisponibilidad([]);
    setMarcas([]);
    setMarcaComercial(null);
    setTalla(null);
  }

  // ----- Diálogos -----
  const [detalle, setDetalle] = useState<ArticuloInventario | null>(null);
  const [formulario, setFormulario] = useState<{ modo: 'crear' } | { modo: 'editar'; calzado: Calzado } | null>(null);
  const [precio, setPrecio] = useState<Calzado | null>(null);
  const [baja, setBaja] = useState<ArticuloInventario | null>(null);
  const [bitacoraAbierta, setBitacoraAbierta] = useState(false);

  const nombreSucursal = (id: Id) => sucursales.find((s) => s.id === id)?.nombre ?? 'Sucursal inactiva';

  async function tras(mensaje: string, detalleMensaje?: string) {
    toast.exito(mensaje, detalleMensaje);
    await inventario.recargar(true);
  }

  async function reactivar(c: Calzado) {
    try {
      await casosUso.inventario.cambiarEstado.ejecutar(actor, c.id, true);
      await tras('Artículo reactivado', describirCalzado(c));
    } catch (e) {
      notificarErrorCasoUso(e, toast, 'No se pudo reactivar');
    }
  }

  async function confirmarBaja() {
    if (!baja) return;
    try {
      await casosUso.inventario.cambiarEstado.ejecutar(actor, baja.calzado.id, false);
      setBaja(null);
      await tras('Artículo dado de baja', `${describirCalzado(baja.calzado)} ya no se podrá vender ni apartar.`);
    } catch (e) {
      notificarErrorCasoUso(e, toast, 'No se pudo dar de baja');
    }
  }

  // ----- Columnas -----
  const columnas = columnasSegunRol<ColumnaTabla<ArticuloInventario> & { financiera?: boolean }>(
    [
      {
        clave: 'articulo',
        encabezado: 'Artículo',
        principal: true,
        ordenable: true,
        celda: ({ calzado: c }) => (
          <div className="min-w-0">
            <p className="truncate font-semibold text-slate-900">
              {c.marca} {c.modelo}
            </p>
            <div className="mt-1 flex flex-wrap gap-1">
              {!c.activo && <Badge tono="neutro" icono="archive" tamano="sm">Baja</Badge>}
              {c.precio_fijo && <BadgeEstado estado="PRECIO_FIJO" tamano="sm" />}
              {c.en_oferta && <BadgeEstado estado="OFERTA" tamano="sm" />}
            </div>
          </div>
        ),
      },
      { clave: 'color', encabezado: 'Color', celda: ({ calzado: c }) => c.color },
      { clave: 'talla', encabezado: 'Talla', numerica: true, ordenable: true, celda: ({ calzado: c }) => formatearTalla(c.talla) },
      {
        clave: 'costo_adquisicion',
        encabezado: 'Costo',
        numerica: true,
        financiera: true,
        celda: ({ calzado: c }) => formatearMoneda(c.costo_adquisicion, { conCodigo: false }),
      },
      {
        clave: 'precio_publico',
        encabezado: 'Precio público',
        numerica: true,
        ordenable: true,
        celda: ({ calzado: c }) => <span className="font-semibold text-slate-900">{formatearMoneda(c.precio_publico, { conCodigo: false })}</span>,
      },
      {
        clave: 'precio_minimo',
        encabezado: 'Precio mínimo',
        numerica: true,
        celda: ({ calzado: c }) => formatearMoneda(c.precio_minimo, { conCodigo: false }),
      },
      {
        clave: 'existencias',
        encabezado: sucursalId ? `Existencia · ${nombreSucursal(sucursalId)}` : 'Existencia total',
        ordenable: true,
        celda: (a) => {
          const { disponible, apartado } = existenciaEn(a, sucursalId);
          return (
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold tabular-nums text-slate-900">{formatearNumero(disponible)}</span>
              <BadgeEstado estado={disponibilidadDe(disponible)} tamano="sm" />
              {apartado > 0 && <span className="text-xs text-slate-500">+{apartado} apart.</span>}
            </div>
          );
        },
      },
      {
        clave: 'visible_catalogo',
        encabezado: 'Catálogo',
        ocultarEnMovil: true,
        celda: ({ calzado: c }) => <BadgeEstado estado={c.visible_catalogo ? 'VISIBLE' : 'OCULTO'} tamano="sm" />,
      },
    ],
    rol,
  );

  return (
    <ContenedorModulo>
      <EncabezadoModulo
        seccion="Inventario"
        titulo="Inventario y precios"
        icono="inventory_2"
        descripcion={
          verCostos
            ? 'Existencias por sucursal, precios y bitácora auditada de cambios.'
            : 'Consulta de existencias por sucursal y precios de venta.'
        }
        acciones={
          <>
            {puedeHistorial && (
              <Boton variante="secundario" iconoInicio="history" onClick={() => setBitacoraAbierta(true)}>
                Bitácora de precios
              </Boton>
            )}
            {puedeAlta && (
              <Boton iconoInicio="add" onClick={() => setFormulario({ modo: 'crear' })}>
                Nuevo calzado
              </Boton>
            )}
          </>
        }
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <TarjetaKpi etiqueta="Modelos activos" valor={formatearNumero(resumen.modelos)} icono="category" />
        <TarjetaKpi
          etiqueta={sucursalId ? `Pares en ${nombreSucursal(sucursalId)}` : 'Pares disponibles'}
          valor={formatearNumero(resumen.pares)}
          icono="inventory"
          tono="exito"
        />
        <TarjetaKpi etiqueta="Pares apartados" valor={formatearNumero(resumen.apartados)} icono="bookmark" tono="acento" />
        <TarjetaKpi
          etiqueta="Stock bajo o agotado"
          valor={formatearNumero(resumen.bajos)}
          icono="warning"
          tono="advertencia"
          detalle={`Umbral: ${REGLAS_NEGOCIO.EXISTENCIA_BAJA} pares o menos`}
        />
      </div>

      <BarraFiltros
        busqueda={
          <BarraBusqueda
            valor={busqueda}
            onCambio={setBusqueda}
            placeholder="Buscar por marca, modelo, color o talla…"
            etiqueta="Buscar calzado"
            tamano="lg"
          />
        }
        resumen={
          <>
            {filtrados.length} de {articulos.filter((a) => a.calzado.activo).length} artículos
            {hayFiltros && (
              <button type="button" onClick={limpiarFiltros} className="ml-2 font-semibold text-brand-primary-700 hover:underline">
                Limpiar filtros
              </button>
            )}
          </>
        }
      >
        <GrupoFiltro etiqueta="Sucursal">
          <Chips etiqueta="Sucursal" opciones={opcionesSucursal} seleccion={sucursalFiltro} onCambio={setSucursalFiltro} textoTodos="Todas" />
        </GrupoFiltro>
        <GrupoFiltro etiqueta="Existencia">
          <Chips etiqueta="Disponibilidad" opciones={OPCIONES_DISPONIBILIDAD} seleccion={disponibilidad} onCambio={setDisponibilidad} multiple textoTodos="Cualquiera" />
        </GrupoFiltro>
        <GrupoFiltro etiqueta="Estado">
          <Chips etiqueta="Estado comercial" opciones={opcionesMarcas} seleccion={marcas} onCambio={setMarcas} multiple />
        </GrupoFiltro>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:max-w-xl">
          <Selector opciones={opcionesMarca} valor={marcaComercial} onCambio={setMarcaComercial} placeholder="Todas las marcas" icono="sell" limpiable reservarEspacioMensaje={false} />
          <Selector opciones={opcionesTalla} valor={talla} onCambio={setTalla} placeholder="Todas las tallas" icono="straighten" limpiable reservarEspacioMensaje={false} />
        </div>
      </BarraFiltros>

      <Tabla
        titulo="Inventario de calzado"
        tamano="LG"
        puntoQuiebre="md"
        columnas={columnas}
        filas={filtrados}
        obtenerClave={(a) => a.calzado.id}
        cargando={inventario.cargando && !inventario.datos}
        error={inventario.datos ? null : inventario.error}
        alReintentar={() => inventario.recargar()}
        orden={orden}
        alOrdenar={setOrden}
        alSeleccionarFila={setDetalle}
        vacio={
          <EstadoVacio
            compacto
            icono="search_off"
            titulo={articulos.length === 0 ? 'Aún no hay calzado registrado' : 'Sin coincidencias'}
            subtitulo={
              articulos.length === 0
                ? 'Da de alta el primer modelo para empezar a controlar existencias.'
                : 'Prueba con otra búsqueda o quita algunos filtros.'
            }
            accion={
              articulos.length === 0 && puedeAlta ? (
                <Boton iconoInicio="add" onClick={() => setFormulario({ modo: 'crear' })}>
                  Nuevo calzado
                </Boton>
              ) : hayFiltros ? (
                <Boton variante="secundario" iconoInicio="filter_alt_off" onClick={limpiarFiltros}>
                  Limpiar filtros
                </Boton>
              ) : undefined
            }
          />
        }
        acciones={(a) => (
          <>
            <Boton variante="fantasma" tamano="sm" soloIcono="visibility" aria-label={`Ver detalle de ${describirCalzado(a.calzado)}`} title="Ver detalle" onClick={() => setDetalle(a)} />
            {puedeEditar && a.calzado.activo && (
              <Boton variante="fantasma" tamano="sm" soloIcono="edit" aria-label="Editar" title="Editar datos" onClick={() => setFormulario({ modo: 'editar', calzado: a.calzado })} />
            )}
            {puedePrecios && a.calzado.activo && (
              <Boton variante="fantasma" tamano="sm" soloIcono="price_change" aria-label="Modificar precio" title="Modificar precio" onClick={() => setPrecio(a.calzado)} />
            )}
            {puedeAlta &&
              (a.calzado.activo ? (
                <Boton variante="fantasma" tamano="sm" soloIcono="archive" aria-label="Dar de baja" title="Dar de baja" className="text-rose-600 hover:bg-rose-50" onClick={() => setBaja(a)} />
              ) : (
                <Boton variante="fantasma" tamano="sm" soloIcono="unarchive" aria-label="Reactivar" title="Reactivar" onClick={() => reactivar(a.calzado)} />
              ))}
          </>
        )}
      />

      {/* ---------------- Detalle ---------------- */}
      <Modal
        abierto={detalle !== null}
        alCerrar={() => setDetalle(null)}
        titulo={detalle ? `${detalle.calzado.marca} ${detalle.calzado.modelo}` : ''}
        descripcion={detalle ? `${detalle.calzado.color} · Talla ${formatearTalla(detalle.calzado.talla)}` : undefined}
        icono="steps"
        tamano="xl"
        acciones={
          detalle && (
            <>
              <Boton variante="secundario" onClick={() => setDetalle(null)}>
                Cerrar
              </Boton>
              {puedePrecios && detalle.calzado.activo && (
                <Boton variante="secundario" iconoInicio="price_change" onClick={() => setPrecio(detalle.calzado)}>
                  Modificar precio
                </Boton>
              )}
              {puedeEditar && detalle.calzado.activo && (
                <Boton
                  iconoInicio="edit"
                  onClick={() => {
                    setFormulario({ modo: 'editar', calzado: detalle.calzado });
                    setDetalle(null);
                  }}
                >
                  Editar
                </Boton>
              )}
            </>
          )
        }
      >
        {detalle && (
          <DetalleArticulo
            // Se toma la versión más reciente del artículo tras refrescos o cambios de precio.
            articulo={articulos.find((a) => a.calzado.id === detalle.calzado.id) ?? detalle}
            nombreSucursal={nombreSucursal}
            sucursales={sucursales.map((s) => s.id)}
            verHistorial={puedeHistorial}
          />
        )}
      </Modal>

      {/* ---------------- Alta / edición ---------------- */}
      <Modal
        abierto={formulario !== null}
        alCerrar={() => setFormulario(null)}
        titulo={formulario?.modo === 'editar' ? 'Editar calzado' : 'Nuevo calzado'}
        descripcion={
          formulario?.modo === 'editar'
            ? describirCalzado(formulario.calzado)
            : 'Cada combinación de marca, modelo, color y talla es un artículo. Se crea con existencia 0 en todas las sucursales.'
        }
        icono={formulario?.modo === 'editar' ? 'edit' : 'add_box'}
        tamano="lg"
        cerrarConFondo={false}
      >
        {formulario && (
          <FormularioCalzado
            key={formulario.modo === 'editar' ? formulario.calzado.id : 'nuevo'}
            calzado={formulario.modo === 'editar' ? formulario.calzado : null}
            incluirCosto={verCostos}
            alCancelar={() => setFormulario(null)}
            alGuardar={async (valores) => {
              const guardado =
                formulario.modo === 'editar'
                  ? await casosUso.inventario.actualizar.ejecutar(actor, formulario.calzado.id, valores)
                  : await casosUso.inventario.crear.ejecutar(actor, valores);
              setFormulario(null);
              await tras(formulario.modo === 'editar' ? 'Calzado actualizado' : 'Calzado registrado', describirCalzado(guardado));
            }}
          />
        )}
      </Modal>

      {/* ---------------- Modificación de precio (F07) ---------------- */}
      <Modal
        abierto={precio !== null}
        alCerrar={() => setPrecio(null)}
        titulo="Modificar precio"
        descripcion={precio ? describirCalzado(precio) : undefined}
        icono="price_change"
        tamano="md"
        cerrarConFondo={false}
      >
        {precio && (
          <FormularioPrecio
            key={precio.id}
            calzado={precio}
            alCancelar={() => setPrecio(null)}
            alGuardar={async (valores) => {
              const { calzado } = await casosUso.precios.modificar.ejecutar(actor, precio.id, valores);
              setPrecio(null);
              await tras(
                'Precio actualizado',
                `${describirCalzado(calzado)}: ${formatearMoneda(calzado.precio_publico)}. El cambio quedó en la bitácora.`,
              );
            }}
          />
        )}
      </Modal>

      {/* ---------------- Baja lógica ---------------- */}
      <ModalConfirmacionDestructiva
        abierto={baja !== null}
        alCerrar={() => setBaja(null)}
        alConfirmar={confirmarBaja}
        titulo="¿Dar de baja este calzado?"
        descripcion="Dejará de venderse, apartarse y mostrarse en el catálogo. Su historial de ventas y movimientos se conserva y puedes reactivarlo después."
        textoConfirmar="Sí, dar de baja"
      >
        {baja && (
          <div className="space-y-3">
            <p className="rounded-lg bg-slate-50 p-3 text-sm font-medium text-slate-800">{describirCalzado(baja.calzado)}</p>
            {(baja.total_disponible > 0 || baja.total_apartado > 0) && (
              <Alerta tono="advertencia" titulo="Tiene existencias pendientes">
                {baja.total_disponible} par(es) disponibles y {baja.total_apartado} apartado(s) en sucursales.
                {baja.total_apartado > 0 && ' Los apartados vigentes seguirán su curso hasta liquidarse o cancelarse.'}
              </Alerta>
            )}
          </div>
        )}
      </ModalConfirmacionDestructiva>

      {/* ---------------- Bitácora global ---------------- */}
      {puedeHistorial && (
        <Modal
          abierto={bitacoraAbierta}
          alCerrar={() => setBitacoraAbierta(false)}
          titulo="Bitácora de precios"
          descripcion="Registro inmutable de cada cambio de precio: fecha, responsable, valores anteriores y nuevos, y motivo."
          icono="history"
          tamano="xl"
        >
          {bitacoraAbierta && <BitacoraPrecios articulos={articulos} />}
        </Modal>
      )}
    </ContenedorModulo>
  );
}

// ===========================================================================
// Detalle con desglose por sucursal
// ===========================================================================

function DetalleArticulo({
  articulo,
  nombreSucursal,
  sucursales,
  verHistorial,
}: {
  articulo: ArticuloInventario;
  nombreSucursal: (id: Id) => string;
  sucursales: Id[];
  verHistorial: boolean;
}) {
  const { calzado: c } = articulo;
  // Todas las sucursales visibles, aunque no tengan registro de existencia (= 0 pares).
  const filas = useMemo(() => {
    const ids = [...new Set([...sucursales, ...articulo.existencias.map((e) => e.sucursal_id)])];
    return ids.map((id) => {
      const e = articulo.existencias.find((x) => x.sucursal_id === id);
      return { sucursal_id: id, cantidad: e?.cantidad ?? 0, cantidad_apartada: e?.cantidad_apartada ?? 0 };
    });
  }, [articulo, sucursales]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row">
        {c.imagen_url && (
          <img src={c.imagen_url} alt={describirCalzado(c)} className="h-32 w-32 shrink-0 rounded-lg border border-slate-200 object-cover" />
        )}
        <dl className="grid flex-1 grid-cols-2 gap-4 md:grid-cols-3">
          <SoloConCostos>
            <DatoDetalle etiqueta="Costo de adquisición">{formatearMoneda(c.costo_adquisicion)}</DatoDetalle>
          </SoloConCostos>
          <DatoDetalle etiqueta="Precio al público">
            <span className="text-base font-bold">{formatearMoneda(c.precio_publico)}</span>
          </DatoDetalle>
          <DatoDetalle etiqueta="Precio mínimo permitido">{formatearMoneda(c.precio_minimo)}</DatoDetalle>
          <DatoDetalle etiqueta="Estado">
            <div className="flex flex-wrap gap-1">
              <BadgeEstado estado={c.activo ? 'ACTIVO' : 'INACTIVO'} tamano="sm" />
              {c.precio_fijo && <BadgeEstado estado="PRECIO_FIJO" tamano="sm" />}
              {c.en_oferta && <BadgeEstado estado="OFERTA" tamano="sm" />}
              <BadgeEstado estado={c.visible_catalogo ? 'VISIBLE' : 'OCULTO'} tamano="sm" />
            </div>
          </DatoDetalle>
          <DatoDetalle etiqueta="Total disponible">{formatearNumero(articulo.total_disponible)} pares</DatoDetalle>
          <DatoDetalle etiqueta="Total apartado">{formatearNumero(articulo.total_apartado)} pares</DatoDetalle>
          {c.descripcion && (
            <DatoDetalle etiqueta="Detalles técnicos" className="col-span-full">
              {c.descripcion}
            </DatoDetalle>
          )}
        </dl>
      </div>

      <section>
        <h3 className="mb-2 text-sm font-semibold text-slate-900">Existencias por sucursal</h3>
        <Tabla
          tamano="SMALL"
          puntoQuiebre="nunca"
          titulo="Existencias por sucursal"
          filas={filas}
          obtenerClave={(f) => f.sucursal_id}
          columnas={[
            { clave: 'sucursal', encabezado: 'Sucursal', celda: (f) => nombreSucursal(f.sucursal_id) },
            { clave: 'cantidad', encabezado: 'Disponibles', numerica: true, celda: (f) => formatearNumero(f.cantidad) },
            { clave: 'apartada', encabezado: 'Apartados', numerica: true, celda: (f) => formatearNumero(f.cantidad_apartada) },
            { clave: 'estado', encabezado: 'Estado', celda: (f) => <BadgeEstado estado={disponibilidadDe(f.cantidad)} tamano="sm" /> },
          ]}
        />
      </section>

      {verHistorial && (
        <section>
          <h3 className="mb-2 text-sm font-semibold text-slate-900">Historial de precios</h3>
          <BitacoraPrecios calzadoId={c.id} compacta />
        </section>
      )}
    </div>
  );
}

// ===========================================================================
// Bitácora de precios (por artículo o global)
// ===========================================================================

function BitacoraPrecios({ calzadoId, articulos, compacta = false }: { calzadoId?: Id; articulos?: ArticuloInventario[]; compacta?: boolean }) {
  const { empleado: actor, rol } = useSesionActiva();
  const historial = useCarga(() => casosUso.precios.listarHistorial.ejecutar(actor, calzadoId), [actor.id, calzadoId]);

  // Nombres de responsables: el Dueño consulta el padrón; los demás solo se reconocen a sí mismos.
  const responsables = useCarga<Map<Id, string>>(async () => {
    const mapa = new Map<Id, string>([[actor.id, actor.nombre_completo]]);
    if (tieneAccesoGlobal(rol)) {
      const empleados = await casosUso.empleados.listar.ejecutar(actor);
      for (const e of empleados) mapa.set(e.id, e.nombre_completo);
    }
    return mapa;
  }, [actor.id, rol]);

  const filas = useMemo(
    () => [...(historial.datos ?? [])].sort((a, b) => b.fecha.localeCompare(a.fecha)),
    [historial.datos],
  );
  const descripcion = (id: Id) => {
    const a = articulos?.find((x) => x.calzado.id === id);
    return a ? describirCalzado(a.calzado) : 'Artículo';
  };
  const responsable = (id: Id) => responsables.datos?.get(id) ?? `Usuario ${id.slice(0, 8)}`;
  const cambio = (anterior: number, nuevo: number) => (
    <span className="whitespace-nowrap">
      <span className="text-slate-400 line-through">{formatearMoneda(anterior, { conCodigo: false })}</span>{' '}
      <span className={nuevo > anterior ? 'font-semibold text-emerald-700' : nuevo < anterior ? 'font-semibold text-rose-700' : 'font-semibold'}>
        {formatearMoneda(nuevo, { conCodigo: false })}
      </span>
    </span>
  );

  const columnas: ColumnaTabla<HistorialPrecio>[] = [
    { clave: 'fecha', encabezado: 'Fecha', principal: compacta, celda: (h) => formatearFechaHora(h.fecha) },
    ...(calzadoId ? [] : [{ clave: 'articulo', encabezado: 'Artículo', principal: true, celda: (h: HistorialPrecio) => descripcion(h.calzado_id) }]),
    { clave: 'usuario', encabezado: 'Responsable', celda: (h) => responsable(h.usuario_id) },
    { clave: 'publico', encabezado: 'Precio público', celda: (h) => cambio(h.precio_publico_anterior, h.precio_publico_nuevo) },
    { clave: 'minimo', encabezado: 'Precio mínimo', celda: (h) => cambio(h.precio_minimo_anterior, h.precio_minimo_nuevo) },
    {
      clave: 'fijo',
      encabezado: 'Precio fijo',
      celda: (h) => (h.precio_fijo_anterior === h.precio_fijo_nuevo ? (h.precio_fijo_nuevo ? 'Sí' : 'No') : h.precio_fijo_nuevo ? 'No → Sí' : 'Sí → No'),
    },
    { clave: 'motivo', encabezado: 'Motivo', claseCelda: 'min-w-[12rem]', celda: (h) => h.motivo },
  ];

  return (
    <Tabla
      tamano={compacta ? 'SMALL' : 'MD'}
      puntoQuiebre="md"
      titulo="Bitácora de precios"
      columnas={columnas}
      filas={filas}
      obtenerClave={(h) => h.id}
      cargando={historial.cargando}
      error={historial.error}
      alReintentar={() => historial.recargar()}
      encabezadoFijo={!compacta}
      vacio={<EstadoVacio compacto icono="history" titulo="Sin cambios de precio" subtitulo="Los cambios hechos con «Modificar precio» aparecerán aquí." />}
    />
  );
}

// ===========================================================================
// F06 · Alta y edición de calzado
// ===========================================================================

function valoresDeCalzado(c: Calzado | null): ValoresCalzado {
  if (!c) {
    return {
      marca: '',
      modelo: '',
      color: '',
      talla: '',
      costo_adquisicion: '',
      precio_publico: '',
      precio_minimo: '',
      precio_fijo: false,
      en_oferta: false,
      visible_catalogo: true,
      imagen_url: '',
      descripcion: '',
    };
  }
  return {
    marca: c.marca,
    modelo: c.modelo,
    color: c.color,
    talla: c.talla,
    costo_adquisicion: c.costo_adquisicion ?? '',
    precio_publico: c.precio_publico,
    precio_minimo: c.precio_minimo,
    precio_fijo: c.precio_fijo,
    en_oferta: c.en_oferta,
    visible_catalogo: c.visible_catalogo,
    imagen_url: c.imagen_url ?? '',
    descripcion: c.descripcion ?? '',
  };
}

function FormularioCalzado({
  calzado,
  incluirCosto,
  alGuardar,
  alCancelar,
}: {
  calzado: Calzado | null;
  incluirCosto: boolean;
  alGuardar: (valores: ValoresCalzado) => Promise<void>;
  alCancelar: () => void;
}) {
  const toast = useToast();
  const modo = calzado ? 'editar' : 'crear';
  const contexto = useMemo<ContextoCalzado>(() => ({ modo, incluir_costo: incluirCosto }), [modo, incluirCosto]);
  const f = useFormularioReglas({ esquema: ESQUEMA_CALZADO, valoresIniciales: valoresDeCalzado(calzado), contexto });
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);

  const guardar = f.enviar(async (valores) => {
    setErrorGeneral(null);
    try {
      // Edición: los precios no viajan (cambian solo con F07). Sin permiso de costos, tampoco el costo.
      const datos: ValoresCalzado =
        modo === 'editar' ? { ...valores, precio_publico: undefined, precio_minimo: undefined, precio_fijo: undefined } : valores;
      if (!incluirCosto) delete datos.costo_adquisicion;
      await alGuardar(datos);
    } catch (e) {
      setErrorGeneral(mensajeDeError(e));
      notificarErrorCasoUso(e, toast, 'No se pudo guardar el calzado', f.asignarErrores);
    }
  });

  return (
    <Formulario columnas={2} onSubmit={guardar} aria-label={modo === 'editar' ? 'Editar calzado' : 'Nuevo calzado'}>
      {errorGeneral && (
        <Alerta tono="error" className="col-span-full" alCerrar={() => setErrorGeneral(null)}>
          {errorGeneral}
        </Alerta>
      )}

      <SeccionFormulario titulo="Identificación">
        <div className="grid grid-cols-1 gap-x-4 gap-y-4 md:grid-cols-2">
          <CampoTexto {...f.campo('marca')} icono="sell" />
          <CampoTexto {...f.campo('modelo')} />
          <CampoTexto {...f.campo('color')} icono="palette" />
          <CampoTexto {...f.campo('talla')} icono="straighten" />
        </div>
      </SeccionFormulario>

      <SeccionFormulario
        titulo="Costos y precios"
        descripcion={modo === 'editar' ? 'Los precios se cambian con «Modificar precio» para que queden en la bitácora.' : undefined}
      >
        <div className="grid grid-cols-1 gap-x-4 gap-y-4 md:grid-cols-2">
          {incluirCosto && <CampoTexto {...f.campo('costo_adquisicion')} />}
          {modo === 'crear' ? (
            <>
              <CampoTexto {...f.campo('precio_publico')} />
              <CampoTexto {...f.campo('precio_minimo')} />
              <CasillaVerificacion {...f.casilla('precio_fijo')} className="md:col-span-2" />
            </>
          ) : (
            calzado && (
              <dl className="grid grid-cols-2 gap-4 rounded-lg bg-slate-50 p-3 md:col-span-2">
                <DatoDetalle etiqueta="Precio al público">{formatearMoneda(calzado.precio_publico)}</DatoDetalle>
                <DatoDetalle etiqueta="Precio mínimo">{formatearMoneda(calzado.precio_minimo)}</DatoDetalle>
                <DatoDetalle etiqueta="Precio fijo">{calzado.precio_fijo ? 'Sí' : 'No'}</DatoDetalle>
              </dl>
            )
          )}
        </div>
      </SeccionFormulario>

      <SeccionFormulario titulo="Catálogo web">
        <div className="grid grid-cols-1 gap-x-4 gap-y-4 md:grid-cols-2">
          <CasillaVerificacion {...f.casilla('visible_catalogo')} />
          <CasillaVerificacion {...f.casilla('en_oferta')} />
          <CampoTexto {...f.campo('imagen_url')} icono="image" claseContenedor="md:col-span-2" />
          <CampoTexto {...f.campo('descripcion')} mostrarContador claseContenedor="md:col-span-2" />
        </div>
      </SeccionFormulario>

      <BarraAccionesFormulario>
        <Boton variante="secundario" onClick={alCancelar} disabled={f.enviando}>
          Cancelar
        </Boton>
        <Boton type="submit" iconoInicio="save" cargando={f.enviando} textoCargando="Guardando…">
          {modo === 'editar' ? 'Guardar cambios' : 'Registrar calzado'}
        </Boton>
      </BarraAccionesFormulario>
    </Formulario>
  );
}

// ===========================================================================
// F07 · Modificación de precio
// ===========================================================================

function FormularioPrecio({
  calzado,
  alGuardar,
  alCancelar,
}: {
  calzado: Calzado;
  alGuardar: (valores: ValoresModificacionPrecio) => Promise<void>;
  alCancelar: () => void;
}) {
  const toast = useToast();
  const f = useFormularioReglas({
    esquema: ESQUEMA_MODIFICACION_PRECIO,
    valoresIniciales: {
      precio_publico: calzado.precio_publico,
      precio_minimo: calzado.precio_minimo,
      precio_fijo: calzado.precio_fijo,
      motivo: '',
    },
    contexto: undefined,
  });

  const guardar = f.enviar(async (valores) => {
    try {
      await alGuardar(valores);
    } catch (e) {
      notificarErrorCasoUso(e, toast, 'No se pudo modificar el precio', f.asignarErrores);
    }
  });

  return (
    <Formulario onSubmit={guardar} aria-label="Modificar precio">
      <dl className="grid grid-cols-3 gap-3 rounded-lg bg-slate-50 p-3">
        <DatoDetalle etiqueta="Público actual">{formatearMoneda(calzado.precio_publico, { conCodigo: false })}</DatoDetalle>
        <DatoDetalle etiqueta="Mínimo actual">{formatearMoneda(calzado.precio_minimo, { conCodigo: false })}</DatoDetalle>
        <DatoDetalle etiqueta="Precio fijo">{calzado.precio_fijo ? 'Sí' : 'No'}</DatoDetalle>
        <SoloConCostos>
          <DatoDetalle etiqueta="Costo" className="col-span-3">
            {formatearMoneda(calzado.costo_adquisicion)}
          </DatoDetalle>
        </SoloConCostos>
      </dl>
      <div className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2">
        <CampoTexto {...f.campo('precio_publico')} />
        <CampoTexto {...f.campo('precio_minimo')} />
      </div>
      <CasillaVerificacion {...f.casilla('precio_fijo')} />
      <CampoTexto {...f.campo('motivo')} mostrarContador />
      <FiltroPermiso permiso="precios.ver_historial">
        <p className="flex items-center gap-1 text-xs text-slate-500">El cambio quedará registrado con tu nombre, la fecha y el motivo.</p>
      </FiltroPermiso>
      <BarraAccionesFormulario>
        <Boton variante="secundario" onClick={alCancelar} disabled={f.enviando}>
          Cancelar
        </Boton>
        <Boton type="submit" iconoInicio="price_check" cargando={f.enviando} textoCargando="Guardando…">
          Guardar precio
        </Boton>
      </BarraAccionesFormulario>
    </Formulario>
  );
}
