/**
 * Gestión de Apartados (agente 07-operaciones) · ruta `/gestion-apartados`.
 *
 * - Apertura (`apartados.abrir`): cliente existente o alta rápida, 1 par disponible en la sucursal,
 *   anticipo mínimo (20 %) y saldo calculados al instante. Reserva la unidad en el inventario.
 * - Seguimiento con filtros por estado, cliente o folio y `BarraProgreso` del pago.
 * - Abono parcial (`apartados.registrarAbono`) y liquidación (abono por el saldo total → LIQUIDADO).
 * - Cancelación (`apartados.cancelar`, Dueño y Gerente) con reintegro automático al inventario.
 * - Comprobante interno (sin CFDI) con `TicketImprimible` en cada pago.
 */
import { useMemo, useState } from 'react';
import type { ArticuloInventario } from '@/aplicacion';
import {
  ESQUEMA_ABONO,
  ESQUEMA_APARTADO,
  ESQUEMA_CANCELACION_APARTADO,
  ESQUEMA_CLIENTE,
  ETIQUETAS_FORMA_PAGO,
  FORMAS_PAGO,
  REGLAS_NEGOCIO,
  calcularAnticipoMinimo,
  calcularFechaLimite,
  calcularSaldoRestante,
  describirCalzado,
  estaVencido,
  numero,
  redondearMoneda,
  tieneAccesoGlobal,
  validarFormulario,
  type AbonoApartado,
  type Apartado,
  type Calzado,
  type Cliente,
  type EstadoApartado,
  type FormaPago,
  type Id,
  type Sucursal,
} from '@/dominio';
import { casosUso } from '@/infraestructura/contenedor';
import {
  BarraFiltros,
  ContenedorModulo,
  DatoDetalle,
  EncabezadoModulo,
  GrupoFiltro,
  coincideBusqueda,
  formatearTelefono,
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
  BarraProgreso,
  Boton,
  CampoTexto,
  Chips,
  EstadoError,
  EstadoVacio,
  Formulario,
  Modal,
  ModalConfirmacionDestructiva,
  Selector,
  SkeletonLoader,
  Tabla,
  TarjetaKpi,
  formatearFecha,
  formatearFechaHora,
  formatearMoneda,
  formatearNumero,
  formatearTalla,
  useFormularioReglas,
  useToast,
  type ColumnaTabla,
  type OpcionChip,
  type TicketImprimibleProps,
} from '@/presentacion/componentes/ui';
import { useSesionActiva } from '@/presentacion/contexto/ContextoAutenticacion';
import { ModalTicket, SelectorSucursalOperacion } from './PaginaPuntoVenta';

const PIE_NO_FISCAL = 'Comprobante interno sin validez fiscal (no es CFDI). Presente este comprobante para abonar o recoger su calzado.';

const OPCIONES_ESTADO: OpcionChip<EstadoApartado>[] = [
  { valor: 'VIGENTE', etiqueta: 'Vigentes', icono: 'event_available' },
  { valor: 'LIQUIDADO', etiqueta: 'Liquidados', icono: 'task_alt' },
  { valor: 'CANCELADO', etiqueta: 'Cancelados', icono: 'do_not_disturb_on' },
];

const OPCIONES_FORMA_PAGO = FORMAS_PAGO.map((f) => ({ valor: f, etiqueta: ETIQUETAS_FORMA_PAGO[f] }));

type ModoPago = 'ABONO' | 'LIQUIDAR';

interface TicketEmitido {
  titulo: string;
  ticket: TicketImprimibleProps;
  enCola: boolean;
  liquidado: boolean;
}

interface DatosTicketApartado {
  apartado: Apartado;
  cliente: Cliente | null;
  articulo: string;
  sucursal: Sucursal | null;
  atendio?: string;
  pago?: { monto: number; forma_pago: FormaPago; tipo: 'ANTICIPO' | 'ABONO' | 'LIQUIDACION' };
}

const TITULOS_PAGO = {
  ANTICIPO: 'Comprobante de apartado',
  ABONO: 'Comprobante de abono',
  LIQUIDACION: 'Comprobante de liquidación',
} as const;

function ticketApartado({ apartado: a, cliente, articulo, sucursal, atendio, pago }: DatosTicketApartado): TicketImprimibleProps {
  const datos: NonNullable<TicketImprimibleProps['datos']> = [
    { etiqueta: 'Cliente', valor: cliente?.nombre_completo ?? '—' },
    { etiqueta: 'Teléfono', valor: cliente ? formatearTelefono(cliente.telefono) : '—' },
  ];
  if (atendio) datos.push({ etiqueta: 'Atendió', valor: atendio });
  if (pago) datos.push({ etiqueta: 'Forma de pago', valor: ETIQUETAS_FORMA_PAGO[pago.forma_pago] });
  datos.push({ etiqueta: 'Apartado el', valor: formatearFecha(a.fecha_creacion) });
  if (a.estado === 'VIGENTE') datos.push({ etiqueta: 'Fecha límite', valor: formatearFecha(a.fecha_limite) });
  if (a.estado === 'LIQUIDADO') datos.push({ etiqueta: 'Entrega', valor: 'Liquidado · calzado entregado' });
  if (a.estado === 'CANCELADO') datos.push({ etiqueta: 'Estado', valor: 'Cancelado' });
  if (a.pendiente_sincronizacion) datos.push({ etiqueta: 'Sincronización', valor: 'Pendiente' });

  const totales: NonNullable<TicketImprimibleProps['totales']> = [{ etiqueta: 'Precio del apartado', importe: a.precio_total }];
  if (pago) totales.push({ etiqueta: pago.tipo === 'ANTICIPO' ? 'Anticipo' : 'Este pago', importe: pago.monto });
  totales.push({ etiqueta: 'Total abonado', importe: a.total_abonado }, { etiqueta: 'SALDO RESTANTE', importe: a.saldo_restante, destacado: true });

  return {
    titulo: pago ? TITULOS_PAGO[pago.tipo] : 'Estado de cuenta de apartado',
    folio: a.folio,
    fecha: pago ? new Date() : a.fecha_creacion,
    sucursal: sucursal ? `${sucursal.nombre} · ${sucursal.domicilio}` : undefined,
    datos,
    renglones: [{ descripcion: articulo, detalle: 'Apartado de 1 par', cantidad: 1, importe: a.precio_total }],
    totales,
    pie: PIE_NO_FISCAL,
  };
}

export function PaginaGestionApartados() {
  const { empleado: actor, rol, sucursales, sucursalActivaId, sucursalActiva, tienePermiso } = useSesionActiva();
  const toast = useToast();
  const puedeGestionar = tienePermiso('apartados.gestionar');
  const puedeCancelar = tienePermiso('apartados.cancelar');
  const vistaConsolidada = tieneAccesoGlobal(rol) && !sucursalActivaId;

  const apartados = useCarga(
    () => casosUso.apartados.listar.ejecutar(actor, { sucursal_id: sucursalActivaId }),
    [actor.id, sucursalActivaId],
  );
  const clientes = useCarga(async () => (tienePermiso('clientes.ver') ? casosUso.clientes.listar.ejecutar(actor) : []), [actor.id]);
  const inventario = useCarga(() => casosUso.inventario.listar.ejecutar(actor), [actor.id]);

  const clientePorId = useMemo(() => new Map((clientes.datos ?? []).map((c) => [c.id, c])), [clientes.datos]);
  const articuloPorId = useMemo(() => new Map((inventario.datos ?? []).map((a) => [a.calzado.id, a])), [inventario.datos]);
  const sucursalPorId = useMemo(() => new Map(sucursales.map((s) => [s.id, s])), [sucursales]);

  const describir = (calzadoId: Id) => {
    const a = articuloPorId.get(calzadoId);
    return a ? describirCalzado(a.calzado) : 'Calzado';
  };

  const [estados, setEstados] = useState<EstadoApartado[]>(['VIGENTE']);
  const [busqueda, setBusqueda] = useState('');

  const lista = apartados.datos ?? [];
  const filtrados = useMemo(
    () =>
      lista
        .filter((a) => {
          if (estados.length > 0 && !estados.includes(a.estado)) return false;
          const c = clientePorId.get(a.cliente_id);
          return coincideBusqueda(busqueda, [a.folio, c?.nombre_completo, c?.telefono, describir(a.calzado_id)]);
        })
        .sort((a, b) =>
          a.estado === 'VIGENTE' && b.estado === 'VIGENTE'
            ? a.fecha_limite.localeCompare(b.fecha_limite)
            : b.fecha_creacion.localeCompare(a.fecha_creacion),
        ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lista, estados, busqueda, clientePorId, articuloPorId],
  );

  const vigentes = lista.filter((a) => a.estado === 'VIGENTE');
  const saldoPorCobrar = vigentes.reduce((s, a) => redondearMoneda(s + a.saldo_restante), 0);
  const vencidos = vigentes.filter((a) => estaVencido(a)).length;

  const [nuevo, setNuevo] = useState(false);
  const [pago, setPago] = useState<{ apartado: Apartado; modo: ModoPago } | null>(null);
  const [cancelar, setCancelar] = useState<Apartado | null>(null);
  const [detalle, setDetalle] = useState<Apartado | null>(null);
  const [emitido, setEmitido] = useState<TicketEmitido | null>(null);

  async function recargarTodo() {
    await Promise.all([apartados.recargar(true), inventario.recargar(true)]);
  }

  const columnas: ColumnaTabla<Apartado>[] = [
    {
      clave: 'folio',
      encabezado: 'Folio',
      principal: true,
      celda: (a) => (
        <div className="min-w-0">
          <p className="font-mono font-semibold text-slate-900">{a.folio}</p>
          <p className="text-xs font-normal text-slate-500">{describir(a.calzado_id)}</p>
        </div>
      ),
    },
    {
      clave: 'cliente',
      encabezado: 'Cliente',
      celda: (a) => {
        const c = clientePorId.get(a.cliente_id);
        return c ? (
          <div>
            <p className="font-medium text-slate-900">{c.nombre_completo}</p>
            <p className="text-xs tabular-nums text-slate-500">{formatearTelefono(c.telefono)}</p>
          </div>
        ) : (
          '—'
        );
      },
    },
    ...(vistaConsolidada
      ? [{ clave: 'sucursal', encabezado: 'Sucursal', celda: (a: Apartado) => sucursalPorId.get(a.sucursal_id)?.nombre ?? '—' }]
      : []),
    {
      clave: 'progreso',
      encabezado: 'Pago',
      ancho: 'w-56',
      celda: (a) => (
        <BarraProgreso
          tamano="sm"
          valor={a.total_abonado}
          maximo={a.precio_total}
          tono={a.estado === 'CANCELADO' ? 'neutro' : undefined}
          detalle={`${formatearMoneda(a.total_abonado, { conCodigo: false })} de ${formatearMoneda(a.precio_total, { conCodigo: false })}`}
        />
      ),
    },
    {
      clave: 'saldo',
      encabezado: 'Saldo',
      numerica: true,
      celda: (a) => (
        <span className={a.estado === 'VIGENTE' && a.saldo_restante > 0 ? 'font-semibold text-amber-700' : 'text-slate-500'}>
          {formatearMoneda(a.saldo_restante, { conCodigo: false })}
        </span>
      ),
    },
    { clave: 'limite', encabezado: 'Fecha límite', ocultarEnMovil: true, celda: (a) => formatearFecha(a.fecha_limite) },
    {
      clave: 'estado',
      encabezado: 'Estado',
      celda: (a) => (
        <div className="flex flex-wrap gap-1">
          <BadgeEstado estado={estaVencido(a) ? 'VENCIDO' : a.estado} tamano="sm" />
          {a.pendiente_sincronizacion && <BadgeEstado estado="PENDIENTE_SINCRONIZACION" tamano="sm" />}
        </div>
      ),
    },
  ];

  return (
    <ContenedorModulo>
      <EncabezadoModulo
        seccion="Ventas"
        titulo="Gestión de apartados"
        icono="bookmark"
        descripcion={
          vistaConsolidada
            ? 'Apartados de todas las sucursales. Para abrir uno nuevo elige la sucursal donde se reserva el calzado.'
            : `Apartados de ${sucursalActiva?.nombre ?? 'tu sucursal'}: anticipo mínimo del ${REGLAS_NEGOCIO.PORCENTAJE_ANTICIPO_MINIMO} % y ${REGLAS_NEGOCIO.DIAS_VIGENCIA_APARTADO} días para liquidar.`
        }
        acciones={
          puedeGestionar && (
            <Boton iconoInicio="bookmark_add" onClick={() => setNuevo(true)}>
              Nuevo apartado
            </Boton>
          )
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <TarjetaKpi etiqueta="Apartados vigentes" valor={formatearNumero(vigentes.length)} icono="bookmark" tono="acento" />
        <TarjetaKpi etiqueta="Saldo por cobrar" valor={formatearMoneda(saldoPorCobrar)} icono="payments" tono="advertencia" />
        <TarjetaKpi
          etiqueta="Vencidos sin liquidar"
          valor={formatearNumero(vencidos)}
          icono="event_busy"
          tono={vencidos > 0 ? 'error' : 'exito'}
          detalle={vencidos > 0 ? 'Revisa si procede cancelarlos.' : undefined}
        />
      </div>

      <BarraFiltros
        busqueda={
          <BarraBusqueda valor={busqueda} onCambio={setBusqueda} placeholder="Buscar por folio, cliente, teléfono o modelo…" etiqueta="Buscar apartado" tamano="lg" />
        }
        resumen={`${filtrados.length} de ${lista.length} apartados`}
      >
        <GrupoFiltro etiqueta="Estado">
          <Chips etiqueta="Estado" opciones={OPCIONES_ESTADO} seleccion={estados} onCambio={setEstados} textoTodos="Todos" />
        </GrupoFiltro>
      </BarraFiltros>

      <Tabla
        titulo="Apartados"
        tamano="LG"
        puntoQuiebre="lg"
        columnas={columnas}
        filas={filtrados}
        obtenerClave={(a) => a.id}
        cargando={apartados.cargando && !apartados.datos}
        error={apartados.datos ? null : apartados.error}
        alReintentar={() => apartados.recargar()}
        alSeleccionarFila={setDetalle}
        vacio={
          <EstadoVacio
            compacto
            icono="bookmark_border"
            titulo={lista.length === 0 ? 'Aún no hay apartados' : 'Sin coincidencias'}
            subtitulo={lista.length === 0 ? 'Abre el primer apartado con el anticipo del cliente.' : 'Cambia el estado o la búsqueda.'}
            accion={
              lista.length === 0 && puedeGestionar ? (
                <Boton iconoInicio="bookmark_add" onClick={() => setNuevo(true)}>
                  Nuevo apartado
                </Boton>
              ) : undefined
            }
          />
        }
        acciones={(a) => (
          <>
            <Boton variante="fantasma" tamano="sm" soloIcono="visibility" aria-label={`Ver apartado ${a.folio}`} title="Ver detalle" onClick={() => setDetalle(a)} />
            {a.estado === 'VIGENTE' && puedeGestionar && (
              <>
                <Boton variante="fantasma" tamano="sm" soloIcono="add_card" aria-label="Registrar abono" title="Registrar abono" onClick={() => setPago({ apartado: a, modo: 'ABONO' })} />
                <Boton variante="fantasma" tamano="sm" soloIcono="task_alt" aria-label="Liquidar" title="Liquidar" className="text-emerald-700 hover:bg-emerald-50" onClick={() => setPago({ apartado: a, modo: 'LIQUIDAR' })} />
              </>
            )}
            {a.estado === 'VIGENTE' && puedeCancelar && (
              <Boton variante="fantasma" tamano="sm" soloIcono="cancel" aria-label="Cancelar apartado" title="Cancelar apartado" className="text-rose-600 hover:bg-rose-50" onClick={() => setCancelar(a)} />
            )}
          </>
        )}
      />

      {/* ---------------- Nuevo apartado ---------------- */}
      <Modal
        abierto={nuevo}
        alCerrar={() => setNuevo(false)}
        titulo="Nuevo apartado"
        descripcion={`Se reserva 1 par en la sucursal. Anticipo mínimo del ${REGLAS_NEGOCIO.PORCENTAJE_ANTICIPO_MINIMO} %.`}
        icono="bookmark_add"
        tamano="lg"
        cerrarConFondo={false}
      >
        {nuevo && (
          <FormularioApartado
            sucursalFija={sucursalActiva}
            sucursales={sucursales}
            inventario={inventario.datos ?? []}
            cargandoInventario={inventario.cargando && !inventario.datos}
            clientes={clientes.datos ?? []}
            cargandoClientes={clientes.cargando}
            alCrearCliente={() => clientes.recargar(true)}
            alCancelar={() => setNuevo(false)}
            alGuardar={async ({ apartado, enCola, cliente, calzado, anticipo, forma_pago }) => {
              setNuevo(false);
              if (enCola) toast.advertencia('Apartado guardado sin conexión', `Folio provisional ${apartado.folio}.`);
              else toast.exito('Apartado registrado', `Folio ${apartado.folio}. Se reservó 1 par.`);
              setEmitido({
                titulo: 'Apartado registrado',
                enCola,
                liquidado: apartado.estado === 'LIQUIDADO',
                ticket: ticketApartado({
                  apartado,
                  cliente,
                  articulo: describirCalzado(calzado),
                  sucursal: sucursalPorId.get(apartado.sucursal_id) ?? null,
                  atendio: actor.nombre_completo,
                  pago: { monto: anticipo, forma_pago, tipo: apartado.estado === 'LIQUIDADO' ? 'LIQUIDACION' : 'ANTICIPO' },
                }),
              });
              await recargarTodo();
            }}
          />
        )}
      </Modal>

      {/* ---------------- Abono / liquidación ---------------- */}
      <Modal
        abierto={pago !== null}
        alCerrar={() => setPago(null)}
        titulo={pago?.modo === 'LIQUIDAR' ? 'Liquidar apartado' : 'Registrar abono'}
        descripcion={pago ? `${pago.apartado.folio} · ${describir(pago.apartado.calzado_id)}` : undefined}
        icono={pago?.modo === 'LIQUIDAR' ? 'task_alt' : 'add_card'}
        claseIcono={pago?.modo === 'LIQUIDAR' ? 'bg-emerald-100 text-emerald-700' : undefined}
        cerrarConFondo={false}
      >
        {pago && (
          <FormularioPago
            key={`${pago.apartado.id}-${pago.modo}`}
            apartado={pago.apartado}
            modo={pago.modo}
            cliente={clientePorId.get(pago.apartado.cliente_id) ?? null}
            alCancelar={() => setPago(null)}
            alGuardar={async ({ apartado, abono, enCola }) => {
              setPago(null);
              const liquidado = apartado.estado === 'LIQUIDADO';
              if (enCola) toast.advertencia('Pago guardado sin conexión', 'Se sincronizará al recuperar la conexión.');
              else if (liquidado) toast.exito('Apartado liquidado', `${apartado.folio}: entrega del calzado habilitada.`);
              else toast.exito('Abono registrado', `Saldo restante ${formatearMoneda(apartado.saldo_restante)}.`);
              setEmitido({
                titulo: liquidado ? 'Apartado liquidado' : 'Abono registrado',
                enCola,
                liquidado,
                ticket: ticketApartado({
                  apartado,
                  cliente: clientePorId.get(apartado.cliente_id) ?? null,
                  articulo: describir(apartado.calzado_id),
                  sucursal: sucursalPorId.get(apartado.sucursal_id) ?? null,
                  atendio: actor.nombre_completo,
                  pago: { monto: abono.monto, forma_pago: abono.forma_pago, tipo: liquidado ? 'LIQUIDACION' : 'ABONO' },
                }),
              });
              await recargarTodo();
            }}
          />
        )}
      </Modal>

      {/* ---------------- Cancelación ---------------- */}
      <ModalCancelacion
        apartado={cancelar}
        descripcionArticulo={cancelar ? describir(cancelar.calzado_id) : ''}
        cliente={cancelar ? (clientePorId.get(cancelar.cliente_id) ?? null) : null}
        alCerrar={() => setCancelar(null)}
        alCancelado={async (a) => {
          setCancelar(null);
          if (detalle?.id === a.id) setDetalle(null);
          toast.exito('Apartado cancelado', `${a.folio}: el par regresó al inventario de la sucursal.`);
          await recargarTodo();
        }}
      />

      {/* ---------------- Detalle ---------------- */}
      <Modal
        abierto={detalle !== null}
        alCerrar={() => setDetalle(null)}
        titulo={detalle ? `Apartado ${detalle.folio}` : ''}
        descripcion={detalle ? describir(detalle.calzado_id) : undefined}
        icono="bookmark"
        tamano="xl"
      >
        {detalle && (
          <DetalleApartadoVista
            key={`${detalle.id}-${detalle.total_abonado}-${detalle.estado}`}
            apartadoId={detalle.id}
            sucursal={sucursalPorId.get(detalle.sucursal_id) ?? null}
            puedeGestionar={puedeGestionar}
            puedeCancelar={puedeCancelar}
            alAbonar={(a, modo) => {
              setDetalle(null);
              setPago({ apartado: a, modo });
            }}
            alCancelar={(a) => {
              setDetalle(null);
              setCancelar(a);
            }}
            alReimprimir={(ticket) => {
              setDetalle(null);
              setEmitido({ titulo: 'Estado de cuenta', ticket, enCola: false, liquidado: false });
            }}
          />
        )}
      </Modal>

      <ModalTicket
        abierto={emitido !== null}
        alCerrar={() => setEmitido(null)}
        titulo={emitido?.titulo ?? ''}
        ticket={emitido?.ticket ?? null}
        aviso={
          emitido?.enCola ? (
            <Alerta tono="advertencia" titulo="Pendiente de sincronizar">
              La operación se guardó sin conexión. Se enviará al servidor al recuperar la conexión.
            </Alerta>
          ) : emitido?.liquidado ? (
            <Alerta tono="exito" titulo="Entrega habilitada">
              El apartado está liquidado: entrega el calzado al cliente.
            </Alerta>
          ) : null
        }
      />
    </ContenedorModulo>
  );
}

// ===========================================================================
// F13 · Apertura de apartado
// ===========================================================================

interface ApartadoCreado {
  apartado: Apartado;
  enCola: boolean;
  cliente: Cliente | null;
  calzado: Calzado;
  anticipo: number;
  forma_pago: FormaPago;
}

function FormularioApartado({
  sucursalFija,
  sucursales,
  inventario,
  cargandoInventario,
  clientes,
  cargandoClientes,
  alCrearCliente,
  alGuardar,
  alCancelar,
}: {
  sucursalFija: Sucursal | null;
  sucursales: Sucursal[];
  inventario: ArticuloInventario[];
  cargandoInventario: boolean;
  clientes: Cliente[];
  cargandoClientes: boolean;
  alCrearCliente: () => Promise<void>;
  alGuardar: (creado: ApartadoCreado) => Promise<void>;
  alCancelar: () => void;
}) {
  const { empleado: actor, cambiarSucursalActiva, tienePermiso } = useSesionActiva();
  const toast = useToast();
  const [sucursalElegida, setSucursalElegida] = useState<Id | null>(sucursalFija?.id ?? null);
  const sucursalId = sucursalFija?.id ?? sucursalElegida;
  const [calzadoId, setCalzadoId] = useState<Id | null>(null);
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [altaCliente, setAltaCliente] = useState(false);
  const [clientesExtra, setClientesExtra] = useState<Cliente[]>([]);

  const disponibles = useMemo(
    () =>
      sucursalId
        ? inventario
            .map((a) => ({ calzado: a.calzado, existencia: a.existencias.find((e) => e.sucursal_id === sucursalId)?.cantidad ?? 0 }))
            .filter((p) => p.calzado.activo && p.existencia > 0)
            .sort((x, y) => describirCalzado(x.calzado).localeCompare(describirCalzado(y.calzado), 'es'))
        : [],
    [inventario, sucursalId],
  );
  const elegido = disponibles.find((p) => p.calzado.id === calzadoId) ?? null;
  const precio = elegido?.calzado.precio_publico ?? null;

  const f = useFormularioReglas({
    esquema: ESQUEMA_APARTADO,
    valoresIniciales: { cliente_id: '', calzado_id: '', anticipo: '', forma_pago: 'EFECTIVO' },
    contexto: { precio_total: precio, existencia: elegido ? elegido.existencia : calzadoId ? 0 : null },
  });

  const anticipoMinimo = precio !== null ? calcularAnticipoMinimo(precio) : null;
  const anticipo = numero(f.valores.anticipo, NaN);
  const anticipoValido = Number.isFinite(anticipo) && anticipo >= 0;
  const saldo = precio !== null ? calcularSaldoRestante(precio, anticipoValido ? anticipo : 0) : null;
  const fechaLimite = calcularFechaLimite(new Date().toISOString());
  const listaClientes = useMemo(() => {
    const ids = new Set(clientes.map((c) => c.id));
    return [...clientes, ...clientesExtra.filter((c) => !ids.has(c.id))];
  }, [clientes, clientesExtra]);

  const guardar = f.enviar(async (valores) => {
    if (!sucursalId || !elegido) return;
    setErrorGeneral(null);
    try {
      const { dato, en_cola } = await casosUso.apartados.abrir.ejecutar(actor, sucursalId, valores);
      await alGuardar({
        apartado: dato,
        enCola: en_cola,
        cliente: listaClientes.find((c) => c.id === dato.cliente_id) ?? null,
        calzado: elegido.calzado,
        anticipo: dato.total_abonado,
        forma_pago: valores.forma_pago as FormaPago,
      });
    } catch (e) {
      setErrorGeneral(mensajeDeError(e));
      notificarErrorCasoUso(e, toast, 'No se pudo abrir el apartado', f.asignarErrores);
    }
  });

  if (!sucursalId) {
    return (
      <div className="space-y-4">
        <Alerta tono="info">Estás en la vista consolidada. Elige la sucursal donde se reservará el calzado.</Alerta>
        <SelectorSucursalOperacion
          sucursales={sucursales}
          alElegir={(id) => {
            setSucursalElegida(id);
            cambiarSucursalActiva(id);
          }}
        />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {errorGeneral && (
        <Alerta tono="error" alCerrar={() => setErrorGeneral(null)}>
          {errorGeneral}
        </Alerta>
      )}

      {/* Cliente: fuera del <form> para permitir el alta rápida sin anidar formularios. */}
      <section className="space-y-3">
        <div className="flex items-end gap-2">
          <Selector
            {...f.selector('cliente_id')}
            className="flex-1"
            buscable
            cargando={cargandoClientes}
            opciones={listaClientes.map((c) => ({ valor: c.id, etiqueta: c.nombre_completo, descripcion: formatearTelefono(c.telefono) }))}
            textoSinResultados="Sin coincidencias. Registra al cliente con «Nuevo»."
          />
          {tienePermiso('clientes.gestionar') && !altaCliente && (
            <Boton variante="secundario" iconoInicio="person_add" className="mb-6" onClick={() => setAltaCliente(true)}>
              Nuevo
            </Boton>
          )}
        </div>
        {altaCliente && (
          <AltaRapidaCliente
            alCancelar={() => setAltaCliente(false)}
            alCrear={async (cliente) => {
              setClientesExtra((prev) => [...prev, cliente]);
              f.asignar('cliente_id', cliente.id, true);
              setAltaCliente(false);
              toast.exito('Cliente registrado', cliente.nombre_completo);
              await alCrearCliente();
            }}
          />
        )}
      </section>

      <Formulario onSubmit={guardar} aria-label="Nuevo apartado">
        <Selector
          {...f.selector('calzado_id')}
          buscable
          cargando={cargandoInventario}
          valor={calzadoId}
          onCambio={(v) => {
            setCalzadoId(v);
            f.asignar('calzado_id', v ?? '', true);
          }}
          opciones={disponibles.map((p) => ({
            valor: p.calzado.id,
            etiqueta: `${p.calzado.marca} ${p.calzado.modelo} · ${p.calzado.color} · T${formatearTalla(p.calzado.talla)}`,
            descripcion: `${formatearMoneda(p.calzado.precio_publico, { conCodigo: false })} · ${p.existencia} disponible(s)`,
          }))}
          textoSinResultados="No hay calzado con existencia en esta sucursal."
        />

        <dl className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-4 text-sm sm:grid-cols-4">
          <DatoDetalle etiqueta="Precio del apartado">
            <span className="font-semibold tabular-nums">{formatearMoneda(precio)}</span>
          </DatoDetalle>
          <DatoDetalle etiqueta={`Anticipo mínimo (${REGLAS_NEGOCIO.PORCENTAJE_ANTICIPO_MINIMO} %)`}>
            <span className="font-semibold tabular-nums text-brand-primary-700">{formatearMoneda(anticipoMinimo)}</span>
          </DatoDetalle>
          <DatoDetalle etiqueta="Saldo restante">
            <span className="font-semibold tabular-nums text-amber-700">{formatearMoneda(saldo)}</span>
          </DatoDetalle>
          <DatoDetalle etiqueta="Fecha límite">
            <span className="font-semibold">{formatearFecha(fechaLimite)}</span>
          </DatoDetalle>
        </dl>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <CampoTexto {...f.campo('anticipo')} disabled={precio === null} />
            {anticipoMinimo !== null && (
              <Boton
                variante="fantasma"
                tamano="sm"
                iconoInicio="bolt"
                className="-mt-3"
                onClick={() => f.asignar('anticipo', anticipoMinimo.toFixed(2), true)}
              >
                Usar el mínimo ({formatearMoneda(anticipoMinimo, { conCodigo: false })})
              </Boton>
            )}
          </div>
          <Selector {...f.selector('forma_pago')} opciones={OPCIONES_FORMA_PAGO} />
        </div>

        {precio !== null && saldo === 0 && anticipoValido && (
          <Alerta tono="info">El anticipo cubre el precio completo: el apartado quedará liquidado al guardarlo.</Alerta>
        )}

        <BarraAccionesFormulario>
          <Boton variante="secundario" onClick={alCancelar} disabled={f.enviando}>
            Cancelar
          </Boton>
          <Boton type="submit" iconoInicio="bookmark_add" cargando={f.enviando} textoCargando="Guardando…">
            Apartar y cobrar anticipo
          </Boton>
        </BarraAccionesFormulario>
      </Formulario>
    </div>
  );
}

function AltaRapidaCliente({ alCrear, alCancelar }: { alCrear: (c: Cliente) => Promise<void>; alCancelar: () => void }) {
  const { empleado: actor } = useSesionActiva();
  const toast = useToast();
  const f = useFormularioReglas({
    esquema: ESQUEMA_CLIENTE,
    valoresIniciales: { nombre_completo: '', telefono: '', observaciones: '' },
    contexto: undefined,
  });

  const crear = f.enviar(async (valores) => {
    try {
      const cliente = await casosUso.clientes.crear.ejecutar(actor, valores);
      await alCrear(cliente);
    } catch (e) {
      notificarErrorCasoUso(e, toast, 'No se pudo registrar al cliente', f.asignarErrores);
    }
  });

  return (
    <div className="space-y-3 rounded-lg border border-brand-primary-100 bg-brand-primary-50/40 p-4">
      <p className="text-sm font-semibold text-slate-900">Alta rápida de cliente</p>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <CampoTexto {...f.campo('nombre_completo')} icono="badge" autoComplete="off" />
        <CampoTexto {...f.campo('telefono')} icono="call" />
      </div>
      <div className="flex justify-end gap-2">
        <Boton variante="fantasma" tamano="sm" onClick={alCancelar} disabled={f.enviando}>
          Cancelar
        </Boton>
        <Boton tamano="sm" iconoInicio="person_add" onClick={() => crear()} cargando={f.enviando} textoCargando="Registrando…">
          Registrar cliente
        </Boton>
      </div>
    </div>
  );
}

// ===========================================================================
// F14 · Abono parcial o liquidación (abono por el saldo total)
// ===========================================================================

function FormularioPago({
  apartado,
  modo,
  cliente,
  alGuardar,
  alCancelar,
}: {
  apartado: Apartado;
  modo: ModoPago;
  cliente: Cliente | null;
  alGuardar: (r: { apartado: Apartado; abono: AbonoApartado; enCola: boolean }) => Promise<void>;
  alCancelar: () => void;
}) {
  const { empleado: actor } = useSesionActiva();
  const toast = useToast();
  const liquidar = modo === 'LIQUIDAR';
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);

  const f = useFormularioReglas({
    esquema: ESQUEMA_ABONO,
    valoresIniciales: { monto_abono: liquidar ? apartado.saldo_restante.toFixed(2) : '', forma_pago: 'EFECTIVO' },
    contexto: { estado: apartado.estado, saldo_restante: apartado.saldo_restante },
  });

  const monto = numero(f.valores.monto_abono, NaN);
  const montoValido = Number.isFinite(monto) && monto > 0 && monto <= apartado.saldo_restante;
  const nuevoAbonado = montoValido ? redondearMoneda(apartado.total_abonado + monto) : apartado.total_abonado;
  const nuevoSaldo = calcularSaldoRestante(apartado.precio_total, nuevoAbonado);

  const guardar = f.enviar(async (valores) => {
    setErrorGeneral(null);
    try {
      const enviados = liquidar ? { ...valores, monto_abono: apartado.saldo_restante } : valores;
      const { dato, en_cola } = await casosUso.apartados.registrarAbono.ejecutar(actor, apartado.id, enviados);
      await alGuardar({ apartado: dato.apartado, abono: dato.abono, enCola: en_cola });
    } catch (e) {
      setErrorGeneral(mensajeDeError(e));
      notificarErrorCasoUso(e, toast, liquidar ? 'No se pudo liquidar' : 'No se pudo registrar el abono', f.asignarErrores);
    }
  });

  return (
    <Formulario onSubmit={guardar} aria-label={liquidar ? 'Liquidar apartado' : 'Registrar abono'}>
      {errorGeneral && (
        <Alerta tono="error" alCerrar={() => setErrorGeneral(null)}>
          {errorGeneral}
        </Alerta>
      )}
      <div className="space-y-3 rounded-lg bg-slate-50 p-4">
        {cliente && (
          <p className="text-sm text-slate-700">
            <span className="font-semibold">{cliente.nombre_completo}</span> · {formatearTelefono(cliente.telefono)}
          </p>
        )}
        <BarraProgreso
          etiqueta="Avance de pago"
          valor={nuevoAbonado}
          maximo={apartado.precio_total}
          detalle={`${formatearMoneda(nuevoAbonado, { conCodigo: false })} de ${formatearMoneda(apartado.precio_total, { conCodigo: false })}`}
        />
        <dl className="grid grid-cols-3 gap-2 text-sm">
          <DatoDetalle etiqueta="Saldo actual">
            <span className="font-semibold tabular-nums">{formatearMoneda(apartado.saldo_restante)}</span>
          </DatoDetalle>
          <DatoDetalle etiqueta="Este pago">
            <span className="font-semibold tabular-nums text-emerald-700">{montoValido ? formatearMoneda(monto) : '—'}</span>
          </DatoDetalle>
          <DatoDetalle etiqueta="Saldo después">
            <span className="font-semibold tabular-nums text-amber-700">{formatearMoneda(nuevoSaldo)}</span>
          </DatoDetalle>
        </dl>
      </div>

      {liquidar ? (
        <CampoTexto {...f.campo('monto_abono')} etiqueta="Pago final (saldo total)" readOnly ayuda="Cubre el saldo completo: el apartado pasa a Liquidado y se entrega el calzado." />
      ) : (
        <div>
          <CampoTexto {...f.campo('monto_abono')} />
          <Boton
            variante="fantasma"
            tamano="sm"
            iconoInicio="bolt"
            className="-mt-3"
            onClick={() => f.asignar('monto_abono', apartado.saldo_restante.toFixed(2), true)}
          >
            Abonar el saldo completo
          </Boton>
        </div>
      )}
      <Selector {...f.selector('forma_pago')} opciones={OPCIONES_FORMA_PAGO} />

      {!liquidar && montoValido && nuevoSaldo === 0 && (
        <Alerta tono="exito">Este abono cubre el saldo: el apartado quedará liquidado y se habilitará la entrega.</Alerta>
      )}
      {estaVencido(apartado) && (
        <Alerta tono="advertencia">La fecha límite ({formatearFecha(apartado.fecha_limite)}) ya pasó.</Alerta>
      )}

      <BarraAccionesFormulario>
        <Boton variante="secundario" onClick={alCancelar} disabled={f.enviando}>
          Cancelar
        </Boton>
        <Boton
          type="submit"
          iconoInicio={liquidar ? 'task_alt' : 'add_card'}
          cargando={f.enviando}
          textoCargando="Registrando…"
        >
          {liquidar ? `Liquidar ${formatearMoneda(apartado.saldo_restante, { conCodigo: false })}` : 'Registrar abono'}
        </Boton>
      </BarraAccionesFormulario>
    </Formulario>
  );
}

// ===========================================================================
// F15 · Cancelación con reintegro de inventario
// ===========================================================================

function ModalCancelacion({
  apartado,
  descripcionArticulo,
  cliente,
  alCerrar,
  alCancelado,
}: {
  apartado: Apartado | null;
  descripcionArticulo: string;
  cliente: Cliente | null;
  alCerrar: () => void;
  alCancelado: (a: Apartado) => Promise<void>;
}) {
  const { empleado: actor } = useSesionActiva();
  const toast = useToast();
  const [motivo, setMotivo] = useState('');
  const [tocado, setTocado] = useState(false);

  const validacion = apartado
    ? validarFormulario(ESQUEMA_CANCELACION_APARTADO, { motivo }, { estado: apartado.estado })
    : { esValido: false, errores: {} as Record<string, string> };

  function cerrar() {
    setMotivo('');
    setTocado(false);
    alCerrar();
  }

  async function confirmar() {
    if (!apartado) return;
    setTocado(true);
    if (!validacion.esValido) return;
    try {
      const cancelado = await casosUso.apartados.cancelar.ejecutar(actor, apartado.id, { motivo });
      setMotivo('');
      setTocado(false);
      await alCancelado(cancelado);
    } catch (e) {
      notificarErrorCasoUso(e, toast, 'No se pudo cancelar el apartado');
    }
  }

  return (
    <ModalConfirmacionDestructiva
      abierto={apartado !== null}
      alCerrar={cerrar}
      alConfirmar={confirmar}
      titulo="¿Cancelar este apartado?"
      descripcion="El apartado quedará como Cancelado y el par regresará automáticamente al inventario disponible de la sucursal. No se puede deshacer."
      textoConfirmar="Sí, cancelar apartado"
      palabraConfirmacion={apartado?.folio}
      confirmacionDeshabilitada={!validacion.esValido}
    >
      {apartado && (
        <div className="space-y-3">
          <div className="rounded-lg bg-slate-50 p-3 text-sm">
            <p className="font-mono font-semibold text-slate-900">{apartado.folio}</p>
            <p className="text-slate-700">{descripcionArticulo}</p>
            {cliente && <p className="text-slate-500">{cliente.nombre_completo}</p>}
            <p className="mt-1 tabular-nums text-slate-700">
              Abonado {formatearMoneda(apartado.total_abonado)} · Saldo {formatearMoneda(apartado.saldo_restante)}
            </p>
          </div>
          <CampoTexto
            multilinea
            etiqueta="Motivo de cancelación"
            obligatorio
            placeholder="Ej. Venció la fecha límite"
            value={motivo}
            maxLength={250}
            onChange={(e) => setMotivo(e.target.value)}
            onBlur={() => setTocado(true)}
            ayuda="La unidad regresa al inventario de la sucursal."
            error={tocado || motivo.length > 0 ? (validacion.errores.motivo ?? null) : null}
          />
        </div>
      )}
    </ModalConfirmacionDestructiva>
  );
}

// ===========================================================================
// Detalle con historial de abonos
// ===========================================================================

function DetalleApartadoVista({
  apartadoId,
  sucursal,
  puedeGestionar,
  puedeCancelar,
  alAbonar,
  alCancelar,
  alReimprimir,
}: {
  apartadoId: Id;
  sucursal: Sucursal | null;
  puedeGestionar: boolean;
  puedeCancelar: boolean;
  alAbonar: (a: Apartado, modo: ModoPago) => void;
  alCancelar: (a: Apartado) => void;
  alReimprimir: (ticket: TicketImprimibleProps) => void;
}) {
  const { empleado: actor } = useSesionActiva();
  const detalle = useCarga(() => casosUso.apartados.obtenerDetalle.ejecutar(actor, apartadoId), [actor.id, apartadoId]);

  if (detalle.cargando && !detalle.datos) return <SkeletonLoader variante="tabla" columnas={4} filas={3} />;
  if (!detalle.datos) return <EstadoError compacto mensaje={detalle.error ?? undefined} alReintentar={() => detalle.recargar()} />;

  const { apartado: a, abonos, cliente, calzado } = detalle.datos;
  const articulo = calzado ? describirCalzado(calzado) : 'Calzado';

  const columnas: ColumnaTabla<AbonoApartado>[] = [
    { clave: 'fecha', encabezado: 'Fecha', principal: true, celda: (x) => formatearFechaHora(x.fecha) },
    { clave: 'tipo', encabezado: 'Tipo', celda: (x) => (x.es_anticipo ? <Badge tono="primario" tamano="sm">Anticipo</Badge> : 'Abono') },
    { clave: 'forma', encabezado: 'Forma de pago', celda: (x) => ETIQUETAS_FORMA_PAGO[x.forma_pago] },
    { clave: 'monto', encabezado: 'Monto', numerica: true, celda: (x) => formatearMoneda(x.monto, { conCodigo: false }) },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <BadgeEstado estado={estaVencido(a) ? 'VENCIDO' : a.estado} />
        {a.pendiente_sincronizacion && <BadgeEstado estado="PENDIENTE_SINCRONIZACION" />}
        {a.estado === 'LIQUIDADO' && <Badge tono="exito" icono="local_shipping">Entrega habilitada</Badge>}
      </div>

      <BarraProgreso
        tamano="lg"
        etiqueta="Avance de pago"
        valor={a.total_abonado}
        maximo={a.precio_total}
        tono={a.estado === 'CANCELADO' ? 'neutro' : undefined}
        detalle={`${formatearMoneda(a.total_abonado, { conCodigo: false })} de ${formatearMoneda(a.precio_total, { conCodigo: false })}`}
      />

      <dl className="grid grid-cols-2 gap-4 rounded-lg bg-slate-50 p-4 sm:grid-cols-4">
        <DatoDetalle etiqueta="Cliente">
          {cliente ? (
            <>
              {cliente.nombre_completo}
              <span className="block text-xs text-slate-500">{formatearTelefono(cliente.telefono)}</span>
            </>
          ) : (
            '—'
          )}
        </DatoDetalle>
        <DatoDetalle etiqueta="Sucursal">{sucursal?.nombre ?? '—'}</DatoDetalle>
        <DatoDetalle etiqueta="Precio congelado">{formatearMoneda(a.precio_total)}</DatoDetalle>
        <DatoDetalle etiqueta="Anticipo mínimo">{formatearMoneda(a.anticipo_minimo)}</DatoDetalle>
        <DatoDetalle etiqueta="Total abonado">{formatearMoneda(a.total_abonado)}</DatoDetalle>
        <DatoDetalle etiqueta="Saldo restante">
          <span className={a.saldo_restante > 0 ? 'font-semibold text-amber-700' : undefined}>{formatearMoneda(a.saldo_restante)}</span>
        </DatoDetalle>
        <DatoDetalle etiqueta="Apartado el">{formatearFecha(a.fecha_creacion)}</DatoDetalle>
        <DatoDetalle etiqueta={a.estado === 'LIQUIDADO' ? 'Liquidado el' : a.estado === 'CANCELADO' ? 'Cancelado el' : 'Fecha límite'}>
          {formatearFecha(a.estado === 'LIQUIDADO' ? a.fecha_liquidacion : a.estado === 'CANCELADO' ? a.fecha_cancelacion : a.fecha_limite)}
        </DatoDetalle>
      </dl>

      {a.estado === 'CANCELADO' && a.motivo_cancelacion && (
        <Alerta tono="info" titulo="Motivo de cancelación">
          {a.motivo_cancelacion}
        </Alerta>
      )}

      <section>
        <h3 className="mb-2 text-sm font-semibold text-slate-900">Pagos registrados</h3>
        <Tabla
          tamano="SMALL"
          puntoQuiebre="md"
          titulo="Pagos del apartado"
          columnas={columnas}
          filas={[...abonos].sort((x, y) => x.fecha.localeCompare(y.fecha))}
          obtenerClave={(x) => x.id}
          vacio={<EstadoVacio compacto icono="receipt_long" titulo="Sin pagos" />}
        />
      </section>

      <div className="flex flex-col-reverse gap-2 border-t border-slate-200 pt-4 sm:flex-row sm:justify-end">
        <Boton
          variante="secundario"
          iconoInicio="print"
          onClick={() => alReimprimir(ticketApartado({ apartado: a, cliente, articulo, sucursal }))}
        >
          Estado de cuenta
        </Boton>
        {a.estado === 'VIGENTE' && puedeCancelar && (
          <Boton variante="secundario" iconoInicio="cancel" className="text-rose-600" onClick={() => alCancelar(a)}>
            Cancelar apartado
          </Boton>
        )}
        {a.estado === 'VIGENTE' && puedeGestionar && (
          <>
            <Boton variante="secundario" iconoInicio="add_card" onClick={() => alAbonar(a, 'ABONO')}>
              Registrar abono
            </Boton>
            <Boton iconoInicio="task_alt" onClick={() => alAbonar(a, 'LIQUIDAR')}>
              Liquidar
            </Boton>
          </>
        )}
      </div>
    </div>
  );
}
