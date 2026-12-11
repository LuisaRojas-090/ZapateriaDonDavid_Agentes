/**
 * Punto de Venta en mostrador (agente 07-operaciones) · ruta `/punto-venta`.
 *
 * - Catálogo filtrable con solo el calzado con existencia > 0 en la sucursal activa.
 * - Carrito cotizado en vivo con `ventas.cotizar`: existencias, precio fijo, tope de rebaja
 *   (sucursal y `precio_minimo`), totales y cambio. Si algo no cumple, el cobro queda bloqueado.
 * - Cobro con `ventas.registrar`: descuenta stock y emite el comprobante interno (sin CFDI).
 * - Devoluciones por folio con `ventas.registrarDevolucion` y autorización con `ventas.resolverDevolucion`.
 *
 * Las reglas de negocio viven en el dominio y los casos de uso; aquí solo se presentan.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { ArticuloInventario, CotizacionVenta, EntradaVenta } from '@/aplicacion';
import {
  ESQUEMA_DEVOLUCION,
  ETIQUETAS_FORMA_PAGO,
  FORMAS_PAGO,
  cantidadDevolvible,
  entero,
  montoDevolucion,
  porcentajeRebajaMaximo,
  type Devolucion,
  type FormaPago,
  type Id,
  type Sucursal,
  type Venta,
} from '@/dominio';
import { casosUso } from '@/infraestructura/contenedor';
import {
  ContenedorModulo,
  EncabezadoModulo,
  coincideBusqueda,
  formatearTelefono,
  mensajeDeError,
  notificarErrorCasoUso,
  useCarga,
  type EstadoCarga,
} from '@/presentacion/componentes/crud';
import {
  Alerta,
  Badge,
  BadgeEstado,
  BarraAccionesFormulario,
  BarraBusqueda,
  Boton,
  CampoTexto,
  EstadoError,
  EstadoVacio,
  Formulario,
  Icono,
  Modal,
  ModalConfirmacionDestructiva,
  Selector,
  SkeletonLoader,
  Tabla,
  Tarjeta,
  TicketImprimible,
  ZonaImpresion,
  formatearFechaHora,
  formatearMoneda,
  formatearTalla,
  useFormularioReglas,
  useToast,
  type ColumnaTabla,
  type TicketImprimibleProps,
} from '@/presentacion/componentes/ui';
import { useSesionActiva } from '@/presentacion/contexto/ContextoAutenticacion';

/** Leyenda obligatoria del comprobante interno. */
const PIE_NO_FISCAL = 'Comprobante interno sin validez fiscal (no es CFDI). Conserve este ticket para cambios o devoluciones.';

interface RenglonCarrito {
  calzado_id: Id;
  cantidad: string;
  porcentaje_rebaja: string;
}

interface ProductoSucursal {
  articulo: ArticuloInventario;
  existencia: number;
}

interface VentaEmitida {
  venta: Venta;
  enCola: boolean;
  vendedor: string;
  cliente: string | null;
}

const OPCIONES_FORMA_PAGO = FORMAS_PAGO.map((f) => ({
  valor: f,
  etiqueta: ETIQUETAS_FORMA_PAGO[f],
  icono: f === 'EFECTIVO' ? 'payments' : f === 'TRANSFERENCIA' ? 'account_balance' : 'credit_card',
}));

export function PaginaPuntoVenta() {
  const { empleado: actor, sucursalActivaId, sucursalActiva, sucursales, cambiarSucursalActiva, tienePermiso } = useSesionActiva();
  const sucursalId = sucursalActivaId;

  const [devolucionesAbierto, setDevolucionesAbierto] = useState(false);

  return (
    <ContenedorModulo>
      <EncabezadoModulo
        seccion="Ventas"
        titulo="Punto de venta"
        icono="point_of_sale"
        descripcion={
          sucursalActiva
            ? `Cobro en mostrador de ${sucursalActiva.nombre}. Solo se muestra el calzado con existencia en esta sucursal.`
            : 'Selecciona la sucursal con la que vas a cobrar.'
        }
        acciones={
          sucursalId &&
          tienePermiso('devoluciones.capturar') && (
            <Boton variante="secundario" iconoInicio="assignment_return" onClick={() => setDevolucionesAbierto(true)}>
              Devoluciones
            </Boton>
          )
        }
      />

      {!sucursalId || !sucursalActiva ? (
        <SelectorSucursalOperacion sucursales={sucursales} alElegir={cambiarSucursalActiva} />
      ) : (
        <>
          <MostradorVenta key={sucursalId} sucursal={sucursalActiva} />
          <Modal
            abierto={devolucionesAbierto}
            alCerrar={() => setDevolucionesAbierto(false)}
            titulo="Devoluciones"
            descripcion="Busca la venta por folio para reintegrar los pares al inventario y registrar el ajuste en caja."
            icono="assignment_return"
            tamano="xl"
            cerrarConFondo={false}
          >
            {devolucionesAbierto && <PanelDevoluciones sucursal={sucursalActiva} actorId={actor.id} />}
          </Modal>
        </>
      )}
    </ContenedorModulo>
  );
}

// ===========================================================================
// Dueño en vista consolidada: debe elegir una sucursal para operar
// ===========================================================================

export function SelectorSucursalOperacion({
  sucursales,
  alElegir,
}: {
  sucursales: Sucursal[];
  alElegir: (id: Id | null) => void;
}) {
  const activas = sucursales.filter((s) => s.activa);
  return (
    <Tarjeta titulo="Elige la sucursal" icono="storefront" subtitulo="Las ventas descuentan el inventario de una sola sucursal.">
      {activas.length === 0 ? (
        <EstadoVacio compacto icono="store" titulo="No hay sucursales activas" subtitulo="Activa una sucursal para poder operar." />
      ) : (
        <Selector
          className="sm:max-w-sm"
          etiqueta="Sucursal"
          placeholder="Selecciona una sucursal"
          valor={null}
          onCambio={(v) => v && alElegir(v)}
          opciones={activas.map((s) => ({ valor: s.id, etiqueta: s.nombre }))}
        />
      )}
    </Tarjeta>
  );
}

// ===========================================================================
// Mostrador: catálogo + carrito + cobro
// ===========================================================================

function MostradorVenta({ sucursal }: { sucursal: Sucursal }) {
  const { empleado: actor, tienePermiso } = useSesionActiva();
  const toast = useToast();

  const catalogo = useCarga<ProductoSucursal[]>(async () => {
    const articulos = await casosUso.inventario.listar.ejecutar(actor, { con_existencia_en: sucursal.id });
    return articulos
      .map((articulo) => ({
        articulo,
        existencia: articulo.existencias.find((e) => e.sucursal_id === sucursal.id)?.cantidad ?? 0,
      }))
      .filter((p) => p.articulo.calzado.activo && p.existencia > 0);
  }, [actor.id, sucursal.id]);

  const clientes = useCarga(async () => (tienePermiso('clientes.ver') ? casosUso.clientes.listar.ejecutar(actor) : []), [actor.id]);

  const [busqueda, setBusqueda] = useState('');
  const [carrito, setCarrito] = useState<RenglonCarrito[]>([]);
  const [formaPago, setFormaPago] = useState<FormaPago>('EFECTIVO');
  const [montoRecibido, setMontoRecibido] = useState('');
  const [clienteId, setClienteId] = useState<Id | null>(null);
  const [intentoCobro, setIntentoCobro] = useState(false);
  const [cobrando, setCobrando] = useState(false);
  const [emitida, setEmitida] = useState<VentaEmitida | null>(null);

  // --- Cotización en vivo ---------------------------------------------------
  const entrada: EntradaVenta = useMemo(
    () => ({
      sucursal_id: sucursal.id,
      renglones: carrito.map((r) => ({
        calzado_id: r.calzado_id,
        cantidad: r.cantidad,
        porcentaje_rebaja: r.porcentaje_rebaja.trim() === '' ? 0 : r.porcentaje_rebaja,
      })),
      cobro: {
        forma_pago: formaPago,
        monto_recibido: formaPago === 'EFECTIVO' ? montoRecibido : null,
        cliente_id: clienteId,
      },
    }),
    [sucursal.id, carrito, formaPago, montoRecibido, clienteId],
  );

  const [cotizacion, setCotizacion] = useState<CotizacionVenta | null>(null);
  const [cotizando, setCotizando] = useState(false);
  const [errorCotizacion, setErrorCotizacion] = useState<string | null>(null);
  const [entradaCotizada, setEntradaCotizada] = useState<EntradaVenta | null>(null);
  const turno = useRef(0);

  useEffect(() => {
    const mio = ++turno.current;
    setCotizando(true);
    const temporizador = window.setTimeout(async () => {
      try {
        const resultado = await casosUso.ventas.cotizar.ejecutar(actor, entrada);
        if (mio !== turno.current) return;
        setCotizacion(resultado);
        setEntradaCotizada(entrada);
        setErrorCotizacion(null);
      } catch (e) {
        if (mio !== turno.current) return;
        setErrorCotizacion(mensajeDeError(e, 'No se pudo calcular el carrito.'));
      } finally {
        if (mio === turno.current) setCotizando(false);
      }
    }, 150);
    return () => window.clearTimeout(temporizador);
  }, [actor, entrada]);

  const errores = cotizacion?.validacion.errores ?? {};
  const cotizacionAlDia = entradaCotizada === entrada && !cotizando;
  const puedeCobrar = carrito.length > 0 && cotizacionAlDia && !!cotizacion?.validacion.esValido && !errorCotizacion;

  // --- Catálogo -------------------------------------------------------------
  const productos = catalogo.datos ?? [];
  const porId = useMemo(() => new Map(productos.map((p) => [p.articulo.calzado.id, p])), [productos]);
  const enCarrito = useMemo(() => new Map(carrito.map((r) => [r.calzado_id, Math.max(0, entero(r.cantidad))])), [carrito]);

  const filtrados = useMemo(
    () =>
      productos
        .filter(({ articulo: { calzado: c } }) =>
          coincideBusqueda(busqueda, [c.marca, c.modelo, c.color, `t${formatearTalla(c.talla)}`, formatearTalla(c.talla)]),
        )
        .sort((a, b) => {
          const x = a.articulo.calzado;
          const y = b.articulo.calzado;
          return x.marca.localeCompare(y.marca, 'es') || x.modelo.localeCompare(y.modelo, 'es') || x.talla - y.talla;
        }),
    [productos, busqueda],
  );

  function agregar(calzadoId: Id) {
    const producto = porId.get(calzadoId);
    if (!producto) return;
    setCarrito((prev) => {
      const existente = prev.find((r) => r.calzado_id === calzadoId);
      if (!existente) return [...prev, { calzado_id: calzadoId, cantidad: '1', porcentaje_rebaja: '' }];
      const actual = Math.max(0, entero(existente.cantidad));
      if (actual >= producto.existencia) {
        toast.advertencia('Sin más existencia', `Solo hay ${producto.existencia} par(es) en ${sucursal.nombre}.`);
        return prev;
      }
      return prev.map((r) => (r.calzado_id === calzadoId ? { ...r, cantidad: String(actual + 1) } : r));
    });
  }

  function actualizar(calzadoId: Id, cambios: Partial<RenglonCarrito>) {
    setCarrito((prev) => prev.map((r) => (r.calzado_id === calzadoId ? { ...r, ...cambios } : r)));
  }

  function quitar(calzadoId: Id) {
    setCarrito((prev) => prev.filter((r) => r.calzado_id !== calzadoId));
  }

  function limpiarVenta() {
    setCarrito([]);
    setMontoRecibido('');
    setClienteId(null);
    setFormaPago('EFECTIVO');
    setIntentoCobro(false);
  }

  async function cobrar() {
    setIntentoCobro(true);
    if (!puedeCobrar || cobrando) return;
    setCobrando(true);
    try {
      const { dato, en_cola } = await casosUso.ventas.registrar.ejecutar(actor, entrada);
      const cliente = dato.cliente_id ? (clientes.datos ?? []).find((c) => c.id === dato.cliente_id) : null;
      setEmitida({ venta: dato, enCola: en_cola, vendedor: actor.nombre_completo, cliente: cliente?.nombre_completo ?? null });
      if (en_cola) toast.advertencia('Venta guardada sin conexión', `Folio provisional ${dato.folio}. Se sincronizará al recuperar la conexión.`);
      else toast.exito('Venta registrada', `Folio ${dato.folio} · ${formatearMoneda(dato.total)}`);
      limpiarVenta();
      await catalogo.recargar(true);
    } catch (e) {
      notificarErrorCasoUso(e, toast, 'No se pudo registrar la venta');
      await catalogo.recargar(true);
    } finally {
      setCobrando(false);
    }
  }

  // --- Columnas del catálogo ------------------------------------------------
  const columnasCatalogo: ColumnaTabla<ProductoSucursal>[] = [
    {
      clave: 'producto',
      encabezado: 'Calzado',
      principal: true,
      celda: ({ articulo: { calzado: c } }) => (
        <div className="min-w-0">
          <p className="font-semibold text-slate-900">
            {c.marca} {c.modelo}
          </p>
          <p className="text-xs text-slate-500">
            {c.color} · Talla {formatearTalla(c.talla)}
          </p>
          <div className="mt-1 flex flex-wrap gap-1">
            {c.precio_fijo && <BadgeEstado estado="PRECIO_FIJO" tamano="sm" />}
            {c.en_oferta && <BadgeEstado estado="OFERTA" tamano="sm" />}
          </div>
        </div>
      ),
    },
    {
      clave: 'precio',
      encabezado: 'Precio',
      numerica: true,
      celda: ({ articulo: { calzado: c } }) => <span className="font-semibold">{formatearMoneda(c.precio_publico, { conCodigo: false })}</span>,
    },
    {
      clave: 'existencia',
      encabezado: 'Disponibles',
      numerica: true,
      celda: (p) => {
        const libres = p.existencia - (enCarrito.get(p.articulo.calzado.id) ?? 0);
        return (
          <Badge tono={libres <= 0 ? 'error' : libres <= 2 ? 'advertencia' : 'exito'} tamano="sm">
            {Math.max(0, libres)} de {p.existencia}
          </Badge>
        );
      },
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
      {/* ---------------- Catálogo de la sucursal ---------------- */}
      <section aria-label="Catálogo disponible" className="space-y-4 lg:col-span-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <BarraBusqueda
            valor={busqueda}
            onCambio={setBusqueda}
            placeholder="Buscar por marca, modelo, color o talla…"
            etiqueta="Buscar calzado disponible"
            tamano="lg"
            autoFocus
          />
          <p className="mt-2 text-xs text-slate-500">
            {filtrados.length} de {productos.length} artículos con existencia en {sucursal.nombre}
          </p>
        </div>
        <Tabla
          titulo="Calzado disponible en la sucursal"
          tamano="MD"
          puntoQuiebre="md"
          columnas={columnasCatalogo}
          filas={filtrados}
          obtenerClave={(p) => p.articulo.calzado.id}
          cargando={catalogo.cargando && !catalogo.datos}
          error={catalogo.datos ? null : catalogo.error}
          alReintentar={() => catalogo.recargar()}
          alSeleccionarFila={(p) => agregar(p.articulo.calzado.id)}
          vacio={
            <EstadoVacio
              compacto
              icono="inventory_2"
              titulo={productos.length === 0 ? 'Sin existencias en esta sucursal' : 'Sin coincidencias'}
              subtitulo={productos.length === 0 ? 'No hay calzado disponible para vender.' : 'Prueba con otra marca, modelo o talla.'}
            />
          }
          acciones={(p) => {
            const libres = p.existencia - (enCarrito.get(p.articulo.calzado.id) ?? 0);
            return (
              <Boton
                tamano="sm"
                variante="acento"
                iconoInicio="add_shopping_cart"
                disabled={libres <= 0}
                onClick={() => agregar(p.articulo.calzado.id)}
                aria-label={`Agregar ${p.articulo.calzado.marca} ${p.articulo.calzado.modelo} talla ${formatearTalla(p.articulo.calzado.talla)}`}
              >
                Agregar
              </Boton>
            );
          }}
        />
      </section>

      {/* ---------------- Carrito y cobro ---------------- */}
      <section aria-label="Resumen de cobro" className="space-y-4 lg:col-span-2">
        <Tarjeta
          titulo="Carrito"
          icono="shopping_cart"
          subtitulo={carrito.length === 0 ? 'Agrega calzado desde el catálogo.' : `${cotizacion?.totales.pares ?? 0} par(es)`}
          acciones={
            carrito.length > 0 && (
              <Boton variante="fantasma" tamano="sm" iconoInicio="remove_shopping_cart" onClick={limpiarVenta}>
                Vaciar
              </Boton>
            )
          }
        >
          {carrito.length === 0 ? (
            <EstadoVacio compacto icono="shopping_cart" titulo="Carrito vacío" subtitulo="Busca un modelo y pulsa «Agregar»." />
          ) : (
            <ul className="divide-y divide-slate-100">
              {carrito.map((r, i) => {
                const producto = porId.get(r.calzado_id);
                const calzado = producto?.articulo.calzado;
                const cotizado = cotizacion?.renglones.find((x) => x.calzado_id === r.calzado_id);
                const tope = calzado ? porcentajeRebajaMaximo(calzado, sucursal.porcentaje_maximo_rebaja) : 0;
                const errorProducto = errores[`renglones.${i}.calzado_id`];
                const errorCantidad = errores[`renglones.${i}.cantidad`];
                const errorRebaja = errores[`renglones.${i}.porcentaje_rebaja`];
                return (
                  <li key={r.calzado_id} className="space-y-2 py-3 first:pt-0 last:pb-0">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900">
                          {calzado ? `${calzado.marca} ${calzado.modelo}` : 'Artículo no disponible'}
                        </p>
                        {calzado && (
                          <p className="text-xs text-slate-500">
                            {calzado.color} · Talla {formatearTalla(calzado.talla)} · {formatearMoneda(calzado.precio_publico, { conCodigo: false })} c/u
                          </p>
                        )}
                        {errorProducto && <p className="mt-1 text-xs font-medium text-rose-600">{errorProducto}</p>}
                      </div>
                      <Boton
                        variante="fantasma"
                        tamano="sm"
                        soloIcono="close"
                        aria-label="Quitar del carrito"
                        title="Quitar"
                        className="text-rose-600 hover:bg-rose-50"
                        onClick={() => quitar(r.calzado_id)}
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <CampoTexto
                        etiqueta="Cantidad"
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={producto?.existencia ?? 1}
                        step={1}
                        value={r.cantidad}
                        onChange={(e) => actualizar(r.calzado_id, { cantidad: e.target.value })}
                        sufijo="pares"
                        ayuda={producto ? `Disponibles: ${producto.existencia}` : undefined}
                        error={errorCantidad ?? null}
                        reservarEspacioMensaje={false}
                      />
                      {calzado?.precio_fijo ? (
                        <div>
                          <p className="mb-1.5 text-sm font-medium text-slate-700">Rebaja</p>
                          <div className="flex h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-600">
                            <Icono nombre="lock" tamano="sm" />
                            Precio fijo
                          </div>
                          <p className="mt-1 text-xs text-slate-500">No admite rebajas.</p>
                        </div>
                      ) : (
                        <CampoTexto
                          etiqueta="Rebaja"
                          type="number"
                          inputMode="decimal"
                          min={0}
                          max={tope}
                          step="any"
                          placeholder="0"
                          value={r.porcentaje_rebaja}
                          onChange={(e) => actualizar(r.calzado_id, { porcentaje_rebaja: e.target.value })}
                          sufijo="%"
                          ayuda={`Máximo ${tope} %`}
                          error={errorRebaja ?? null}
                          reservarEspacioMensaje={false}
                        />
                      )}
                    </div>
                    {cotizado && (
                      <div className="flex items-baseline justify-between text-sm tabular-nums">
                        <span className="text-slate-500">
                          {cotizado.porcentaje_rebaja > 0
                            ? `${formatearMoneda(cotizado.precio_final_unitario, { conCodigo: false })} c/u (−${cotizado.porcentaje_rebaja} %)`
                            : 'Importe'}
                        </span>
                        <span className="font-semibold text-slate-900">{formatearMoneda(cotizado.importe, { conCodigo: false })}</span>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Tarjeta>

        <Tarjeta titulo="Cobro" icono="payments">
          <div className="space-y-4">
            <dl className="space-y-1 rounded-lg bg-slate-50 p-3 text-sm tabular-nums">
              <div className="flex justify-between">
                <dt className="text-slate-600">Subtotal</dt>
                <dd>{formatearMoneda(cotizacion?.totales.subtotal ?? 0, { conCodigo: false })}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-600">Descuento</dt>
                <dd className="text-emerald-700">−{formatearMoneda(cotizacion?.totales.descuento ?? 0, { conCodigo: false })}</dd>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-1 text-lg font-bold text-slate-900">
                <dt>Total</dt>
                <dd>{formatearMoneda(cotizacion?.totales.total ?? 0)}</dd>
              </div>
            </dl>

            <Selector
              etiqueta="Forma de pago"
              obligatorio
              valor={formaPago}
              onCambio={(v) => v && setFormaPago(v)}
              opciones={OPCIONES_FORMA_PAGO}
              ayuda={formaPago === 'TARJETA_TERMINAL' ? 'Cobra en la terminal física antes de confirmar.' : 'No se aceptan pagos en línea.'}
              error={errores.forma_pago ?? null}
            />

            {formaPago === 'EFECTIVO' && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <CampoTexto
                  etiqueta="Monto recibido"
                  obligatorio
                  type="text"
                  inputMode="decimal"
                  prefijo="$"
                  placeholder="0.00"
                  value={montoRecibido}
                  onChange={(e) => setMontoRecibido(e.target.value)}
                  error={(intentoCobro || montoRecibido.trim() !== '') && errores.monto_recibido ? errores.monto_recibido : null}
                  reservarEspacioMensaje={false}
                />
                <div>
                  <p className="mb-1.5 text-sm font-medium text-slate-700">Cambio</p>
                  <p className="flex h-10 items-center rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-lg font-bold tabular-nums text-emerald-800">
                    {formatearMoneda(cotizacion?.cambio ?? 0, { conCodigo: false })}
                  </p>
                </div>
              </div>
            )}

            {tienePermiso('clientes.ver') && (
              <Selector
                etiqueta="Cliente (opcional)"
                placeholder="Venta al público en general"
                buscable
                limpiable
                cargando={clientes.cargando}
                valor={clienteId}
                onCambio={setClienteId}
                opciones={(clientes.datos ?? []).map((c) => ({
                  valor: c.id,
                  etiqueta: c.nombre_completo,
                  descripcion: formatearTelefono(c.telefono),
                }))}
                error={errores.cliente_id ?? null}
                reservarEspacioMensaje={false}
              />
            )}

            {errorCotizacion && <Alerta tono="error">{errorCotizacion}</Alerta>}

            {carrito.length > 0 && cotizacionAlDia && cotizacion && !cotizacion.validacion.esValido && (
              <ResumenBloqueo errores={cotizacion.validacion.errores} mostrarMonto={intentoCobro || montoRecibido.trim() !== ''} />
            )}

            <Boton
              anchoCompleto
              tamano="lg"
              iconoInicio="point_of_sale"
              onClick={cobrar}
              disabled={!puedeCobrar}
              cargando={cobrando}
              textoCargando="Registrando venta…"
            >
              {carrito.length === 0 ? 'Cobrar' : `Cobrar ${formatearMoneda(cotizacion?.totales.total ?? 0, { conCodigo: false })}`}
            </Boton>
            <p className="text-center text-xs text-slate-500">Se emite un comprobante interno; no se generan facturas (CFDI).</p>
          </div>
        </Tarjeta>
      </section>

      <ModalTicket
        abierto={emitida !== null}
        alCerrar={() => setEmitida(null)}
        titulo="Venta registrada"
        aviso={
          emitida?.enCola ? (
            <Alerta tono="advertencia" titulo="Pendiente de sincronizar">
              La venta se guardó sin conexión con folio provisional. Se enviará al servidor al recuperar la conexión.
            </Alerta>
          ) : null
        }
        ticket={emitida ? ticketDeVenta(emitida, sucursal) : null}
        textoContinuar="Nueva venta"
      />
    </div>
  );
}

/** Explica por qué el cobro está bloqueado (rebaja no autorizada, stock, pago insuficiente). */
function ResumenBloqueo({ errores, mostrarMonto }: { errores: Record<string, string>; mostrarMonto: boolean }) {
  const lista = Object.entries(errores)
    .filter(([campo]) => mostrarMonto || campo !== 'monto_recibido')
    .map(([, mensaje]) => mensaje);
  const unicos = [...new Set(lista)];
  if (unicos.length === 0) return null;
  const hayRebaja = Object.keys(errores).some((c) => c.endsWith('porcentaje_rebaja'));
  return (
    <Alerta tono={hayRebaja ? 'error' : 'advertencia'} titulo={hayRebaja ? 'Rebaja no autorizada: cobro bloqueado' : 'Revisa antes de cobrar'}>
      <ul className="list-disc space-y-0.5 pl-4">
        {unicos.map((m) => (
          <li key={m}>{m}</li>
        ))}
      </ul>
    </Alerta>
  );
}

function ticketDeVenta({ venta, vendedor, cliente }: VentaEmitida, sucursal: Sucursal): TicketImprimibleProps {
  const datos: NonNullable<TicketImprimibleProps['datos']> = [
    { etiqueta: 'Vendedor', valor: vendedor },
    { etiqueta: 'Cliente', valor: cliente ?? 'Público en general' },
    { etiqueta: 'Forma de pago', valor: ETIQUETAS_FORMA_PAGO[venta.forma_pago] },
  ];
  if (venta.pendiente_sincronizacion) datos.push({ etiqueta: 'Estado', valor: 'Por sincronizar' });
  const totales: NonNullable<TicketImprimibleProps['totales']> = [
    { etiqueta: 'Subtotal', importe: venta.subtotal },
    { etiqueta: 'Descuento', importe: -venta.descuento },
    { etiqueta: 'TOTAL', importe: venta.total, destacado: true },
  ];
  if (venta.forma_pago === 'EFECTIVO' && venta.monto_recibido !== null) {
    totales.push({ etiqueta: 'Recibido', importe: venta.monto_recibido }, { etiqueta: 'Cambio', importe: venta.cambio ?? 0 });
  }
  return {
    titulo: 'Ticket de venta',
    folio: venta.folio,
    fecha: venta.fecha,
    sucursal: `${sucursal.nombre} · ${sucursal.domicilio}`,
    datos,
    renglones: venta.detalles.map((d) => ({
      descripcion: d.descripcion,
      detalle:
        d.porcentaje_rebaja > 0
          ? `${formatearMoneda(d.precio_unitario, { conCodigo: false })} −${d.porcentaje_rebaja} % = ${formatearMoneda(d.precio_final_unitario, { conCodigo: false })} c/u`
          : `${formatearMoneda(d.precio_unitario, { conCodigo: false })} c/u`,
      cantidad: d.cantidad,
      importe: d.importe,
    })),
    totales,
    pie: PIE_NO_FISCAL,
  };
}

/**
 * Vista previa del comprobante en un modal + copia en `ZonaImpresion` (el modal no se imprime),
 * para que «Imprimir» saque únicamente el ticket.
 */
export function ModalTicket({
  abierto,
  alCerrar,
  titulo,
  ticket,
  aviso,
  textoContinuar = 'Cerrar',
}: {
  abierto: boolean;
  alCerrar: () => void;
  titulo: string;
  ticket: TicketImprimibleProps | null;
  aviso?: ReactNode;
  textoContinuar?: string;
}) {
  return (
    <>
      <Modal
        abierto={abierto && ticket !== null}
        alCerrar={alCerrar}
        titulo={titulo}
        descripcion="Comprobante interno sin validez fiscal."
        icono="receipt_long"
        claseIcono="bg-emerald-100 text-emerald-700"
        tamano="md"
        acciones={
          <>
            <Boton variante="secundario" iconoInicio="print" onClick={() => window.print()}>
              Imprimir
            </Boton>
            <Boton iconoInicio="check" onClick={alCerrar} data-autofoco>
              {textoContinuar}
            </Boton>
          </>
        }
      >
        <div className="space-y-4">
          {aviso}
          {ticket && <TicketImprimible {...ticket} />}
        </div>
      </Modal>
      {abierto && ticket && (
        <ZonaImpresion className="hidden print:block">
          <TicketImprimible {...ticket} />
        </ZonaImpresion>
      )}
    </>
  );
}

// ===========================================================================
// Devoluciones (F12): captura por folio y autorización de pendientes
// ===========================================================================

function PanelDevoluciones({ sucursal, actorId }: { sucursal: Sucursal; actorId: Id }) {
  const { empleado: actor, tienePermiso } = useSesionActiva();
  const toast = useToast();
  const puedeAutorizar = tienePermiso('devoluciones.autorizar');

  const [folio, setFolio] = useState('');
  const [buscando, setBuscando] = useState(false);
  const [errorFolio, setErrorFolio] = useState<string | null>(null);
  const [venta, setVenta] = useState<Venta | null>(null);

  const pendientes = useCarga<Devolucion[]>(
    async () =>
      puedeAutorizar ? casosUso.ventas.listarDevoluciones.ejecutar(actor, { sucursal_id: sucursal.id, estado: 'PENDIENTE' }) : [],
    [actorId, sucursal.id, puedeAutorizar],
  );

  async function buscar(evento?: { preventDefault: () => void }) {
    evento?.preventDefault();
    const limpio = folio.trim().toUpperCase();
    if (limpio.length < 4) {
      setErrorFolio('Escribe el folio impreso en el comprobante (ej. V-000123).');
      return;
    }
    setBuscando(true);
    setErrorFolio(null);
    try {
      const encontrada = await casosUso.ventas.obtenerPorFolio.ejecutar(actor, limpio);
      if (encontrada.sucursal_id !== sucursal.id) {
        setVenta(null);
        setErrorFolio('El folio pertenece a otra sucursal.');
        return;
      }
      setVenta(encontrada);
    } catch (e) {
      setVenta(null);
      setErrorFolio(mensajeDeError(e, 'No se pudo buscar la venta.'));
    } finally {
      setBuscando(false);
    }
  }

  async function recargarVenta() {
    if (!venta) return;
    try {
      setVenta(await casosUso.ventas.obtenerPorFolio.ejecutar(actor, venta.folio));
    } catch {
      // se conserva la vista anterior
    }
  }

  return (
    <div className="space-y-6">
      <form onSubmit={buscar} noValidate className="flex flex-col gap-3 sm:flex-row sm:items-start" aria-label="Buscar venta por folio">
        <CampoTexto
          claseContenedor="flex-1"
          etiqueta="Folio de la venta"
          icono="receipt"
          placeholder="Ej. V-000123"
          value={folio}
          onChange={(e) => setFolio(e.target.value.toUpperCase())}
          error={errorFolio}
          autoComplete="off"
          autoFocus
        />
        <Boton type="submit" iconoInicio="search" cargando={buscando} textoCargando="Buscando…" className="sm:mt-7">
          Buscar
        </Boton>
      </form>

      {venta && (
        <CapturaDevolucion
          key={`${venta.id}-${venta.detalles.map((d) => d.cantidad_devuelta).join('-')}`}
          venta={venta}
          alRegistrar={async (devolucion) => {
            if (devolucion.estado === 'AUTORIZADA') {
              toast.exito('Devolución autorizada', `${devolucion.cantidad} par(es) regresaron al inventario. Reembolso ${formatearMoneda(devolucion.monto)}.`);
            } else {
              toast.info('Devolución capturada', 'Queda pendiente de autorización del Gerente o Dueño; el stock se reintegra al autorizarla.');
            }
            await Promise.all([recargarVenta(), pendientes.recargar(true)]);
          }}
        />
      )}

      {puedeAutorizar && (
        <section className="space-y-2">
          <h3 className="text-sm font-semibold text-slate-900">Devoluciones pendientes de autorizar</h3>
          <ListaPendientes
            estado={pendientes}
            alResolver={async () => {
              await Promise.all([pendientes.recargar(true), recargarVenta()]);
            }}
          />
        </section>
      )}
    </div>
  );
}

function CapturaDevolucion({ venta, alRegistrar }: { venta: Venta; alRegistrar: (d: Devolucion) => Promise<void> }) {
  const { empleado: actor, tienePermiso } = useSesionActiva();
  const toast = useToast();
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);

  const primeraDevolvible = venta.detalles.find((d) => cantidadDevolvible(d) > 0);
  const f = useFormularioReglas({
    esquema: ESQUEMA_DEVOLUCION,
    valoresIniciales: {
      folio_venta: venta.folio,
      detalle_venta_id: primeraDevolvible?.id ?? '',
      cantidad_devuelta: '1',
      motivo: '',
    },
    // El tope por renglón se valida abajo (depende del renglón elegido) y otra vez en el caso de uso.
    contexto: { cantidad_devolvible: null },
  });
  const detalle = venta.detalles.find((d) => d.id === f.valores.detalle_venta_id) ?? null;
  const contexto = { cantidad_devolvible: detalle ? cantidadDevolvible(detalle) : null };
  const cantidad = Math.max(0, entero(f.valores.cantidad_devuelta));
  const reembolso = detalle && cantidad > 0 ? montoDevolucion(detalle, Math.min(cantidad, contexto.cantidad_devolvible ?? 0)) : 0;
  const excedeDevolvible = detalle !== null && cantidad > (contexto.cantidad_devolvible ?? 0);

  const registrar = f.enviar(async (valores) => {
    if (excedeDevolvible) return;
    setErrorGeneral(null);
    try {
      const devolucion = await casosUso.ventas.registrarDevolucion.ejecutar(actor, { ...valores, folio_venta: venta.folio });
      f.reiniciar({ folio_venta: venta.folio, detalle_venta_id: '', cantidad_devuelta: '1', motivo: '' });
      await alRegistrar(devolucion);
    } catch (e) {
      setErrorGeneral(mensajeDeError(e));
      notificarErrorCasoUso(e, toast, 'No se pudo registrar la devolución', f.asignarErrores);
    }
  });

  const columnas: ColumnaTabla<Venta['detalles'][number]>[] = [
    { clave: 'desc', encabezado: 'Producto', principal: true, celda: (d) => d.descripcion },
    { clave: 'cant', encabezado: 'Vendidos', numerica: true, celda: (d) => d.cantidad },
    { clave: 'dev', encabezado: 'Devueltos', numerica: true, celda: (d) => d.cantidad_devuelta },
    { clave: 'precio', encabezado: 'Precio final', numerica: true, celda: (d) => formatearMoneda(d.precio_final_unitario, { conCodigo: false }) },
    { clave: 'importe', encabezado: 'Importe', numerica: true, celda: (d) => formatearMoneda(d.importe, { conCodigo: false }) },
  ];

  return (
    <div className="space-y-4 rounded-xl border border-slate-200 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-mono text-base font-semibold text-slate-900">{venta.folio}</p>
          <p className="text-xs text-slate-500">
            {formatearFechaHora(venta.fecha)} · {ETIQUETAS_FORMA_PAGO[venta.forma_pago]} · Total {formatearMoneda(venta.total)}
          </p>
        </div>
        <BadgeEstado estado={venta.estado === 'DEVUELTA' ? 'CANCELADA' : 'ACTIVA'} etiqueta={venta.estado === 'DEVUELTA' ? 'Devuelta' : 'Completada'} />
      </div>

      <Tabla tamano="SMALL" puntoQuiebre="md" titulo="Productos de la venta" columnas={columnas} filas={venta.detalles} obtenerClave={(d) => d.id} />

      {venta.estado === 'DEVUELTA' || !primeraDevolvible ? (
        <Alerta tono="info">Todos los productos de esta venta ya fueron devueltos.</Alerta>
      ) : (
        <Formulario onSubmit={registrar} columnas={2} aria-label="Registrar devolución">
          {errorGeneral && (
            <Alerta tono="error" className="md:col-span-2" alCerrar={() => setErrorGeneral(null)}>
              {errorGeneral}
            </Alerta>
          )}
          <Selector
            {...f.selector('detalle_venta_id')}
            opciones={venta.detalles.map((d) => ({
              valor: d.id,
              etiqueta: d.descripcion,
              descripcion: `Puedes devolver ${cantidadDevolvible(d)} de ${d.cantidad}`,
              deshabilitada: cantidadDevolvible(d) === 0,
            }))}
          />
          <CampoTexto
            {...f.campo('cantidad_devuelta')}
            max={contexto.cantidad_devolvible ?? undefined}
            sufijo="pares"
            error={
              f.errores.cantidad_devuelta ??
              (excedeDevolvible ? `Solo puedes devolver hasta ${contexto.cantidad_devolvible} par(es) de este producto.` : null)
            }
          />
          <div className="md:col-span-2">
            <CampoTexto {...f.campo('motivo')} mostrarContador />
          </div>
          <div className="flex items-center justify-between rounded-lg bg-amber-50 p-3 text-sm md:col-span-2">
            <span className="text-amber-900">Ajuste en caja (reembolso)</span>
            <span className="text-lg font-bold tabular-nums text-amber-900">−{formatearMoneda(reembolso)}</span>
          </div>
          {!tienePermiso('devoluciones.autorizar') && (
            <Alerta tono="info" className="md:col-span-2">
              Como vendedor, la devolución queda pendiente hasta que el Gerente o el Dueño la autorice.
            </Alerta>
          )}
          <BarraAccionesFormulario className="md:col-span-2">
            <Boton type="submit" iconoInicio="assignment_return" cargando={f.enviando} textoCargando="Registrando…" disabled={excedeDevolvible}>
              Registrar devolución
            </Boton>
          </BarraAccionesFormulario>
        </Formulario>
      )}
    </div>
  );
}

function ListaPendientes({
  estado,
  alResolver,
}: {
  estado: EstadoCarga<Devolucion[]>;
  alResolver: () => Promise<void>;
}) {
  const { empleado: actor } = useSesionActiva();
  const toast = useToast();
  const [autorizando, setAutorizando] = useState<Id | null>(null);
  const [rechazar, setRechazar] = useState<Devolucion | null>(null);
  const [motivoRechazo, setMotivoRechazo] = useState('');

  async function autorizar(d: Devolucion) {
    setAutorizando(d.id);
    try {
      await casosUso.ventas.resolverDevolucion.ejecutar(actor, d.id, 'AUTORIZADA');
      toast.exito('Devolución autorizada', `${d.cantidad} par(es) regresaron al inventario. Reembolso ${formatearMoneda(d.monto)}.`);
      await alResolver();
    } catch (e) {
      notificarErrorCasoUso(e, toast, 'No se pudo autorizar');
    } finally {
      setAutorizando(null);
    }
  }

  async function confirmarRechazo() {
    if (!rechazar) return;
    try {
      await casosUso.ventas.resolverDevolucion.ejecutar(actor, rechazar.id, 'RECHAZADA', motivoRechazo);
      toast.info('Devolución rechazada', `Folio ${rechazar.folio_venta}.`);
      setRechazar(null);
      setMotivoRechazo('');
      await alResolver();
    } catch (e) {
      notificarErrorCasoUso(e, toast, 'No se pudo rechazar');
    }
  }

  if (estado.cargando && !estado.datos) return <SkeletonLoader variante="tabla" columnas={4} filas={2} />;
  if (estado.error && !estado.datos) return <EstadoError compacto mensaje={estado.error} alReintentar={() => estado.recargar()} />;

  const columnas: ColumnaTabla<Devolucion>[] = [
    {
      clave: 'folio',
      encabezado: 'Venta',
      principal: true,
      celda: (d) => (
        <div>
          <p className="font-mono font-semibold">{d.folio_venta}</p>
          <p className="text-xs text-slate-500">{formatearFechaHora(d.fecha)}</p>
        </div>
      ),
    },
    { clave: 'motivo', encabezado: 'Motivo', claseCelda: 'max-w-xs', celda: (d) => d.motivo },
    { clave: 'cant', encabezado: 'Pares', numerica: true, celda: (d) => d.cantidad },
    { clave: 'monto', encabezado: 'Reembolso', numerica: true, celda: (d) => formatearMoneda(d.monto, { conCodigo: false }) },
  ];

  const motivoValido = motivoRechazo.trim().length >= 5;

  return (
    <>
      <Tabla
        tamano="SMALL"
        puntoQuiebre="md"
        titulo="Devoluciones pendientes"
        columnas={columnas}
        filas={estado.datos ?? []}
        obtenerClave={(d) => d.id}
        vacio={<EstadoVacio compacto icono="task_alt" titulo="Sin pendientes" subtitulo="No hay devoluciones esperando autorización." />}
        acciones={(d) => (
          <>
            <Boton tamano="sm" variante="secundario" iconoInicio="verified" cargando={autorizando === d.id} onClick={() => autorizar(d)}>
              Autorizar
            </Boton>
            <Boton tamano="sm" variante="fantasma" soloIcono="cancel" aria-label="Rechazar" title="Rechazar" className="text-rose-600 hover:bg-rose-50" onClick={() => setRechazar(d)} />
          </>
        )}
      />
      <ModalConfirmacionDestructiva
        abierto={rechazar !== null}
        alCerrar={() => {
          setRechazar(null);
          setMotivoRechazo('');
        }}
        alConfirmar={confirmarRechazo}
        titulo="¿Rechazar esta devolución?"
        descripcion="El calzado no regresa al inventario y no se hace reembolso."
        textoConfirmar="Sí, rechazar"
        confirmacionDeshabilitada={!motivoValido}
      >
        <CampoTexto
          multilinea
          etiqueta="Motivo del rechazo"
          obligatorio
          value={motivoRechazo}
          onChange={(e) => setMotivoRechazo(e.target.value)}
          maxLength={250}
          ayuda="Mínimo 5 caracteres."
          error={motivoRechazo.length > 0 && !motivoValido ? 'Escribe el motivo del rechazo (mínimo 5 caracteres).' : null}
        />
      </ModalConfirmacionDestructiva>
    </>
  );
}

