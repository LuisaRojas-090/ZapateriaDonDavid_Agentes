/**
 * Traspasos entre Sucursales (agente 08-logistica) · ruta `/traspasos-sucursales`.
 *
 * - Solicitud (`traspasos.solicitar`): origen, destino distinto, calzado/talla con existencia en origen
 *   y cantidad. Nace en PENDIENTE y NO altera existencias.
 * - Autorización (`traspasos.resolver`): solo Dueño y Gerente ven «Autorizar» y «Rechazar».
 *   Al autorizar, el caso de uso descuenta del origen y suma al destino en una sola operación,
 *   registrando autorizador y fecha.
 * - Historial tabular con badges de estado y exportación a CSV.
 */
import { useMemo, useState } from 'react';
import type { ArticuloInventario } from '@/aplicacion';
import {
  ESQUEMA_RESOLUCION_TRASPASO,
  ESQUEMA_SOLICITUD_TRASPASO,
  describirCalzado,
  entero,
  hoy,
  tieneAccesoGlobal,
  validarFormulario,
  type EstadoTraspaso,
  type Id,
  type Sucursal,
  type Traspaso,
} from '@/dominio';
import { casosUso } from '@/infraestructura/contenedor';
import {
  BarraFiltros,
  ContenedorModulo,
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
  BadgeEstado,
  BarraAccionesFormulario,
  BarraBusqueda,
  Boton,
  CampoTexto,
  Chips,
  EstadoVacio,
  Formulario,
  Icono,
  Modal,
  ModalConfirmacionDestructiva,
  Selector,
  Tabla,
  TarjetaKpi,
  formatearFechaHora,
  formatearNumero,
  useFormularioReglas,
  useToast,
  type ColumnaTabla,
  type OpcionChip,
} from '@/presentacion/componentes/ui';
import { useSesionActiva } from '@/presentacion/contexto/ContextoAutenticacion';
import { BotonExportarCsv, useNombresEmpleados } from './PaginaCajaInformes';

const OPCIONES_ESTADO: OpcionChip<EstadoTraspaso>[] = [
  { valor: 'PENDIENTE', etiqueta: 'Pendientes', icono: 'schedule' },
  { valor: 'AUTORIZADO', etiqueta: 'Autorizados', icono: 'verified' },
  { valor: 'RECHAZADO', etiqueta: 'Rechazados', icono: 'cancel' },
];

const TODAS = '__todas__';

export function PaginaTraspasosSucursales() {
  const { empleado: actor, rol, sucursales, sucursalActivaId, tienePermiso, puedeOperarSucursal } = useSesionActiva();
  const toast = useToast();
  const esGlobal = tieneAccesoGlobal(rol);
  const puedeSolicitar = tienePermiso('traspasos.solicitar');
  const puedeResolver = tienePermiso('traspasos.resolver');
  const { nombre } = useNombresEmpleados();

  const [estados, setEstados] = useState<EstadoTraspaso[]>([]);
  const [busqueda, setBusqueda] = useState('');
  const [sucursalFiltro, setSucursalFiltro] = useState<string>(esGlobal ? (sucursalActivaId ?? TODAS) : (actor.sucursal_id ?? ''));
  const [nuevo, setNuevo] = useState(false);
  const [autorizar, setAutorizar] = useState<Traspaso | null>(null);
  const [rechazar, setRechazar] = useState<Traspaso | null>(null);

  const sucursalConsulta = sucursalFiltro === TODAS ? null : sucursalFiltro || null;
  const traspasos = useCarga(
    () => casosUso.traspasos.listar.ejecutar(actor, { sucursal_id: sucursalConsulta }),
    [actor.id, sucursalConsulta],
  );
  const inventario = useCarga(() => casosUso.inventario.listar.ejecutar(actor), [actor.id]);
  const articuloPorId = useMemo(() => new Map((inventario.datos ?? []).map((a) => [a.calzado.id, a])), [inventario.datos]);

  const nombreSucursal = (id: Id) => sucursales.find((s) => s.id === id)?.nombre ?? 'Sucursal';
  const describir = (id: Id) => {
    const a = articuloPorId.get(id);
    return a ? describirCalzado(a.calzado) : 'Calzado';
  };
  const existenciaEn = (sucursalId: Id, calzadoId: Id) =>
    articuloPorId.get(calzadoId)?.existencias.find((e) => e.sucursal_id === sucursalId)?.cantidad ?? 0;
  const participa = (t: Traspaso) => puedeOperarSucursal(t.sucursal_origen_id) || puedeOperarSucursal(t.sucursal_destino_id);
  const puedeResolverEste = (t: Traspaso) => puedeResolver && t.estado === 'PENDIENTE' && participa(t);

  const lista = traspasos.datos ?? [];
  const filtrados = useMemo(
    () =>
      lista
        .filter((t) => (estados.length === 0 || estados.includes(t.estado)))
        .filter((t) =>
          coincideBusqueda(busqueda, [t.folio, describir(t.calzado_id), nombreSucursal(t.sucursal_origen_id), nombreSucursal(t.sucursal_destino_id), nombre(t.solicitante_id)]),
        )
        .sort((a, b) =>
          a.estado === 'PENDIENTE' && b.estado !== 'PENDIENTE' ? -1 : b.estado === 'PENDIENTE' && a.estado !== 'PENDIENTE' ? 1 : b.fecha_solicitud.localeCompare(a.fecha_solicitud),
        ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lista, estados, busqueda, articuloPorId, sucursales],
  );

  const contar = (e: EstadoTraspaso) => lista.filter((t) => t.estado === e).length;

  async function recargarTodo() {
    await Promise.all([traspasos.recargar(true), inventario.recargar(true)]);
  }

  const columnas: ColumnaTabla<Traspaso>[] = [
    {
      clave: 'folio',
      encabezado: 'Folio',
      principal: true,
      celda: (t) => (
        <div>
          <p className="font-mono font-semibold text-slate-900">{t.folio}</p>
          <p className="text-xs font-normal text-slate-500">{formatearFechaHora(t.fecha_solicitud)}</p>
        </div>
      ),
    },
    { clave: 'calzado', encabezado: 'Calzado', celda: (t) => describir(t.calzado_id) },
    {
      clave: 'ruta',
      encabezado: 'Origen → destino',
      celda: (t) => (
        <span className="inline-flex flex-wrap items-center gap-1">
          {nombreSucursal(t.sucursal_origen_id)}
          <Icono nombre="arrow_forward" tamano="sm" className="text-slate-400" />
          {nombreSucursal(t.sucursal_destino_id)}
        </span>
      ),
    },
    { clave: 'cantidad', encabezado: 'Pares', numerica: true, celda: (t) => <span className="font-semibold">{t.cantidad}</span> },
    { clave: 'solicito', encabezado: 'Solicitó', ocultarEnMovil: true, celda: (t) => nombre(t.solicitante_id) },
    { clave: 'estado', encabezado: 'Estado', celda: (t) => <BadgeEstado estado={t.estado} tamano="sm" /> },
    {
      clave: 'resolucion',
      encabezado: 'Resolución',
      ocultarEnMovil: true,
      claseCelda: 'max-w-xs',
      celda: (t) =>
        t.estado === 'PENDIENTE' ? (
          <span className="text-xs text-slate-500">Sin afectar existencias</span>
        ) : (
          <div className="text-xs">
            <p className="text-slate-700">
              {nombre(t.autorizador_id)} · {formatearFechaHora(t.fecha_resolucion)}
            </p>
            {t.motivo_rechazo && <p className="text-rose-700">{t.motivo_rechazo}</p>}
          </div>
        ),
    },
  ];

  const csvEncabezados = ['Folio', 'Fecha de solicitud', 'Calzado', 'Origen', 'Destino', 'Pares', 'Solicitó', 'Estado', 'Resolvió', 'Fecha de resolución', 'Motivo de rechazo', 'Observaciones'];
  const csvFilas = filtrados.map((t) => [
    t.folio,
    formatearFechaHora(t.fecha_solicitud),
    describir(t.calzado_id),
    nombreSucursal(t.sucursal_origen_id),
    nombreSucursal(t.sucursal_destino_id),
    t.cantidad,
    nombre(t.solicitante_id),
    t.estado,
    t.autorizador_id ? nombre(t.autorizador_id) : '',
    t.fecha_resolucion ? formatearFechaHora(t.fecha_resolucion) : '',
    t.motivo_rechazo ?? '',
    t.observaciones ?? '',
  ]);

  return (
    <ContenedorModulo>
      <EncabezadoModulo
        seccion="Inventario"
        titulo="Traspasos entre sucursales"
        icono="local_shipping"
        descripcion={
          puedeResolver
            ? 'Solicita, autoriza o rechaza traslados de calzado. Las existencias solo cambian al autorizar.'
            : 'Solicita traslados de calzado. Un Gerente o el Dueño debe autorizarlos para que cambien las existencias.'
        }
        acciones={
          puedeSolicitar && (
            <Boton iconoInicio="add" onClick={() => setNuevo(true)}>
              Solicitar traspaso
            </Boton>
          )
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <TarjetaKpi etiqueta="Pendientes de autorizar" valor={formatearNumero(contar('PENDIENTE'))} icono="schedule" tono="advertencia" />
        <TarjetaKpi etiqueta="Autorizados" valor={formatearNumero(contar('AUTORIZADO'))} icono="verified" tono="exito" />
        <TarjetaKpi etiqueta="Rechazados" valor={formatearNumero(contar('RECHAZADO'))} icono="cancel" tono="error" />
      </div>

      <BarraFiltros
        busqueda={<BarraBusqueda valor={busqueda} onCambio={setBusqueda} placeholder="Buscar por folio, modelo, sucursal o solicitante…" etiqueta="Buscar traspaso" tamano="lg" />}
        resumen={
          <span className="flex flex-wrap items-center justify-between gap-2">
            <span>
              {filtrados.length} de {lista.length} traspasos
            </span>
            <BotonExportarCsv nombreArchivo={`traspasos-${hoy()}`} encabezados={csvEncabezados} filas={csvFilas} />
          </span>
        }
      >
        <GrupoFiltro etiqueta="Estado">
          <Chips etiqueta="Estado" opciones={OPCIONES_ESTADO} seleccion={estados} onCambio={setEstados} textoTodos="Todos" />
        </GrupoFiltro>
        {esGlobal && (
          <GrupoFiltro etiqueta="Sucursal">
            <Selector
              className="md:max-w-xs"
              valor={sucursalFiltro}
              onCambio={(v) => setSucursalFiltro(v ?? TODAS)}
              opciones={[{ valor: TODAS, etiqueta: 'Todas las sucursales' }, ...sucursales.map((s) => ({ valor: s.id, etiqueta: s.nombre }))]}
              reservarEspacioMensaje={false}
            />
          </GrupoFiltro>
        )}
      </BarraFiltros>

      <Tabla
        titulo="Historial de traspasos"
        tamano="LG"
        puntoQuiebre="lg"
        columnas={columnas}
        filas={filtrados}
        obtenerClave={(t) => t.id}
        cargando={traspasos.cargando && !traspasos.datos}
        error={traspasos.datos ? null : traspasos.error}
        alReintentar={() => traspasos.recargar()}
        vacio={
          <EstadoVacio
            compacto
            icono="local_shipping"
            titulo={lista.length === 0 ? 'Aún no hay traspasos' : 'Sin coincidencias'}
            subtitulo={lista.length === 0 ? 'Las solicitudes aparecerán aquí.' : 'Cambia el estado o la búsqueda.'}
          />
        }
        acciones={(t) =>
          puedeResolverEste(t) ? (
            <>
              <Boton tamano="sm" variante="secundario" iconoInicio="verified" onClick={() => setAutorizar(t)}>
                Autorizar
              </Boton>
              <Boton tamano="sm" variante="fantasma" iconoInicio="cancel" className="text-rose-600 hover:bg-rose-50" onClick={() => setRechazar(t)}>
                Rechazar
              </Boton>
            </>
          ) : null
        }
      />

      {/* ---------------- Solicitud ---------------- */}
      <Modal
        abierto={nuevo}
        alCerrar={() => setNuevo(false)}
        titulo="Solicitar traspaso"
        descripcion="La solicitud queda pendiente y no mueve existencias hasta que se autorice."
        icono="local_shipping"
        tamano="lg"
        cerrarConFondo={false}
      >
        {nuevo && (
          <FormularioSolicitud
            sucursales={sucursales}
            inventario={inventario.datos ?? []}
            cargandoInventario={inventario.cargando && !inventario.datos}
            alCancelar={() => setNuevo(false)}
            alGuardar={async (t) => {
              setNuevo(false);
              toast.exito('Traspaso solicitado', `${t.folio} quedó pendiente de autorización.`);
              await recargarTodo();
            }}
          />
        )}
      </Modal>

      {/* ---------------- Autorización ---------------- */}
      <ModalAutorizar
        traspaso={autorizar}
        describir={describir}
        nombreSucursal={nombreSucursal}
        existenciaEn={existenciaEn}
        solicitante={autorizar ? nombre(autorizar.solicitante_id) : ''}
        alCerrar={() => setAutorizar(null)}
        alAutorizado={async (t) => {
          setAutorizar(null);
          toast.exito('Traspaso autorizado', `${t.folio}: ${t.cantidad} par(es) pasaron de ${nombreSucursal(t.sucursal_origen_id)} a ${nombreSucursal(t.sucursal_destino_id)}.`);
          await recargarTodo();
        }}
      />

      {/* ---------------- Rechazo ---------------- */}
      <ModalRechazar
        traspaso={rechazar}
        resumen={rechazar ? `${rechazar.folio} · ${describir(rechazar.calzado_id)} · ${rechazar.cantidad} par(es)` : ''}
        alCerrar={() => setRechazar(null)}
        alRechazado={async (t) => {
          setRechazar(null);
          toast.info('Traspaso rechazado', `${t.folio}. Las existencias no cambiaron.`);
          await recargarTodo();
        }}
      />
    </ContenedorModulo>
  );
}

// ===========================================================================
// F09 · Solicitud
// ===========================================================================

function FormularioSolicitud({
  sucursales,
  inventario,
  cargandoInventario,
  alGuardar,
  alCancelar,
}: {
  sucursales: Sucursal[];
  inventario: ArticuloInventario[];
  cargandoInventario: boolean;
  alGuardar: (t: Traspaso) => Promise<void>;
  alCancelar: () => void;
}) {
  const { empleado: actor, rol } = useSesionActiva();
  const toast = useToast();
  const esGlobal = tieneAccesoGlobal(rol);
  const activas = sucursales.filter((s) => s.activa);
  const propia = actor.sucursal_id ?? '';

  // Por defecto, Gerente y Almacenista piden mercancía PARA su sucursal (destino = propia).
  const [origen, setOrigen] = useState<string>('');
  const [destino, setDestino] = useState<string>(esGlobal ? '' : propia);
  const [calzadoId, setCalzadoId] = useState<string>('');
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);

  const existenciaEn = (a: ArticuloInventario, sucursalId: string) => a.existencias.find((e) => e.sucursal_id === sucursalId)?.cantidad ?? 0;
  const articulo = inventario.find((a) => a.calzado.id === calzadoId) ?? null;
  const existenciaOrigen = articulo && origen ? existenciaEn(articulo, origen) : null;

  const f = useFormularioReglas({
    esquema: ESQUEMA_SOLICITUD_TRASPASO,
    valoresIniciales: { sucursal_origen_id: '', sucursal_destino_id: destino, calzado_id: '', cantidad: '1', observaciones: '' },
    contexto: { existencia_origen: existenciaOrigen },
  });

  const noParticipa = !esGlobal && origen !== '' && destino !== '' && origen !== propia && destino !== propia;
  const cantidad = Math.max(0, entero(f.valores.cantidad));

  const opcionesCalzado = useMemo(
    () =>
      origen
        ? inventario
            .filter((a) => a.calzado.activo && existenciaEn(a, origen) > 0)
            .sort((a, b) => describirCalzado(a.calzado).localeCompare(describirCalzado(b.calzado), 'es'))
            .map((a) => ({
              valor: a.calzado.id,
              etiqueta: describirCalzado(a.calzado),
              descripcion: `Existencia en origen: ${existenciaEn(a, origen)}${destino ? ` · en destino: ${existenciaEn(a, destino)}` : ''}`,
            }))
        : [],
    [inventario, origen, destino],
  );

  const guardar = f.enviar(async (valores) => {
    if (noParticipa) return;
    setErrorGeneral(null);
    try {
      await alGuardar(await casosUso.traspasos.solicitar.ejecutar(actor, valores));
    } catch (e) {
      setErrorGeneral(mensajeDeError(e));
      notificarErrorCasoUso(e, toast, 'No se pudo solicitar el traspaso', f.asignarErrores);
    }
  });

  const opcionesSucursal = activas.map((s) => ({ valor: s.id, etiqueta: s.id === propia ? `${s.nombre} (tu sucursal)` : s.nombre }));

  return (
    <Formulario onSubmit={guardar} columnas={2} aria-label="Solicitar traspaso">
      {errorGeneral && (
        <Alerta tono="error" className="col-span-full" alCerrar={() => setErrorGeneral(null)}>
          {errorGeneral}
        </Alerta>
      )}
      <Selector
        {...f.selector('sucursal_origen_id')}
        valor={origen || null}
        onCambio={(v) => {
          setOrigen(v ?? '');
          setCalzadoId('');
          f.asignar('sucursal_origen_id', v ?? '', true);
          f.asignar('calzado_id', '');
        }}
        opciones={opcionesSucursal.map((o) => ({ ...o, deshabilitada: o.valor === destino }))}
      />
      <Selector
        {...f.selector('sucursal_destino_id')}
        valor={destino || null}
        onCambio={(v) => {
          setDestino(v ?? '');
          f.asignar('sucursal_destino_id', v ?? '', true);
        }}
        opciones={opcionesSucursal.map((o) => ({ ...o, deshabilitada: o.valor === origen }))}
      />

      {noParticipa && (
        <Alerta tono="advertencia" className="col-span-full">
          Solo puedes solicitar traspasos en los que participe tu sucursal (como origen o destino).
        </Alerta>
      )}

      <div className="md:col-span-2">
        <Selector
          {...f.selector('calzado_id')}
          buscable
          cargando={cargandoInventario}
          deshabilitado={!origen}
          valor={calzadoId || null}
          onCambio={(v) => {
            setCalzadoId(v ?? '');
            f.asignar('calzado_id', v ?? '', true);
          }}
          opciones={opcionesCalzado}
          placeholder={origen ? 'Busca por marca, modelo o talla' : 'Primero elige la sucursal de origen'}
          textoSinResultados="El origen no tiene calzado con existencia."
        />
      </div>

      <CampoTexto {...f.campo('cantidad')} max={existenciaOrigen ?? undefined} sufijo="pares" />
      <div>
        <p className="mb-1.5 text-sm font-medium text-slate-700">Disponible en origen</p>
        <p className="flex h-10 items-center rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm tabular-nums text-slate-700">
          {existenciaOrigen === null ? '—' : (
            <>
              <span className="font-semibold">{existenciaOrigen}</span>
              {cantidad > existenciaOrigen && <span className="ml-2 text-xs font-medium text-rose-700">Existencia insuficiente</span>}
            </>
          )}
        </p>
      </div>

      <div className="md:col-span-2">
        <CampoTexto {...f.campo('observaciones')} mostrarContador />
      </div>

      <BarraAccionesFormulario>
        <Boton variante="secundario" onClick={alCancelar} disabled={f.enviando}>
          Cancelar
        </Boton>
        <Boton type="submit" iconoInicio="send" cargando={f.enviando} textoCargando="Enviando…" disabled={noParticipa}>
          Enviar solicitud
        </Boton>
      </BarraAccionesFormulario>
    </Formulario>
  );
}

// ===========================================================================
// F10 · Autorización y rechazo
// ===========================================================================

function ModalAutorizar({
  traspaso: t,
  describir,
  nombreSucursal,
  existenciaEn,
  solicitante,
  alCerrar,
  alAutorizado,
}: {
  traspaso: Traspaso | null;
  describir: (id: Id) => string;
  nombreSucursal: (id: Id) => string;
  existenciaEn: (sucursalId: Id, calzadoId: Id) => number;
  solicitante: string;
  alCerrar: () => void;
  alAutorizado: (t: Traspaso) => Promise<void>;
}) {
  const { empleado: actor } = useSesionActiva();
  const toast = useToast();
  const [procesando, setProcesando] = useState(false);

  const origen = t ? existenciaEn(t.sucursal_origen_id, t.calzado_id) : 0;
  const destino = t ? existenciaEn(t.sucursal_destino_id, t.calzado_id) : 0;
  const insuficiente = t !== null && origen < t.cantidad;

  async function confirmar() {
    if (!t) return;
    setProcesando(true);
    try {
      const resuelto = await casosUso.traspasos.resolver.ejecutar(actor, t.id, { decision: 'AUTORIZADO' });
      await alAutorizado(resuelto);
    } catch (e) {
      notificarErrorCasoUso(e, toast, 'No se pudo autorizar el traspaso');
    } finally {
      setProcesando(false);
    }
  }

  return (
    <Modal
      abierto={t !== null}
      alCerrar={alCerrar}
      titulo="¿Autorizar traspaso?"
      descripcion="Se descuenta del origen y se suma al destino en una sola operación. Quedarás registrado como autorizador."
      icono="verified"
      claseIcono="bg-emerald-100 text-emerald-700"
      bloqueado={procesando}
      cerrarConFondo={false}
      acciones={
        <>
          <Boton variante="secundario" onClick={alCerrar} disabled={procesando}>
            Cancelar
          </Boton>
          <Boton iconoInicio="verified" onClick={confirmar} cargando={procesando} textoCargando="Autorizando…" disabled={insuficiente}>
            Sí, autorizar
          </Boton>
        </>
      }
    >
      {t && (
        <div className="space-y-4">
          <dl className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-4">
            <DatoDetalle etiqueta="Folio">
              <span className="font-mono font-semibold">{t.folio}</span>
            </DatoDetalle>
            <DatoDetalle etiqueta="Solicitó">{solicitante}</DatoDetalle>
            <DatoDetalle etiqueta="Calzado" className="col-span-2">
              {describir(t.calzado_id)}
            </DatoDetalle>
            {t.observaciones && (
              <DatoDetalle etiqueta="Observaciones" className="col-span-2">
                {t.observaciones}
              </DatoDetalle>
            )}
          </dl>
          <table className="w-full text-sm">
            <caption className="sr-only">Efecto en existencias</caption>
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
                <th className="py-2">Sucursal</th>
                <th className="py-2 text-right">Actual</th>
                <th className="py-2 text-right">Movimiento</th>
                <th className="py-2 text-right">Después</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              <tr className="border-b border-slate-100">
                <td className="py-2">{nombreSucursal(t.sucursal_origen_id)} (origen)</td>
                <td className="py-2 text-right">{origen}</td>
                <td className="py-2 text-right text-rose-700">−{t.cantidad}</td>
                <td className={insuficiente ? 'py-2 text-right font-semibold text-rose-700' : 'py-2 text-right font-semibold'}>{origen - t.cantidad}</td>
              </tr>
              <tr>
                <td className="py-2">{nombreSucursal(t.sucursal_destino_id)} (destino)</td>
                <td className="py-2 text-right">{destino}</td>
                <td className="py-2 text-right text-emerald-700">+{t.cantidad}</td>
                <td className="py-2 text-right font-semibold">{destino + t.cantidad}</td>
              </tr>
            </tbody>
          </table>
          {insuficiente && (
            <Alerta tono="error" titulo="Existencia insuficiente en el origen">
              El origen ya no tiene {t.cantidad} par(es) disponibles. Rechaza la solicitud o espera a que haya existencia.
            </Alerta>
          )}
        </div>
      )}
    </Modal>
  );
}

function ModalRechazar({
  traspaso,
  resumen,
  alCerrar,
  alRechazado,
}: {
  traspaso: Traspaso | null;
  resumen: string;
  alCerrar: () => void;
  alRechazado: (t: Traspaso) => Promise<void>;
}) {
  const { empleado: actor } = useSesionActiva();
  const toast = useToast();
  const [motivo, setMotivo] = useState('');
  const valores = { decision: 'RECHAZADO', motivo_rechazo: motivo };
  const validacion = traspaso
    ? validarFormulario(ESQUEMA_RESOLUCION_TRASPASO, valores, { estado: traspaso.estado })
    : { esValido: false, errores: {} as Record<string, string> };

  function cerrar() {
    setMotivo('');
    alCerrar();
  }

  async function confirmar() {
    if (!traspaso || !validacion.esValido) return;
    try {
      const resuelto = await casosUso.traspasos.resolver.ejecutar(actor, traspaso.id, valores);
      setMotivo('');
      await alRechazado(resuelto);
    } catch (e) {
      notificarErrorCasoUso(e, toast, 'No se pudo rechazar el traspaso');
    }
  }

  return (
    <ModalConfirmacionDestructiva
      abierto={traspaso !== null}
      alCerrar={cerrar}
      alConfirmar={confirmar}
      titulo="¿Rechazar este traspaso?"
      descripcion="La solicitud se cierra como Rechazada y las existencias no cambian."
      textoConfirmar="Sí, rechazar"
      confirmacionDeshabilitada={!validacion.esValido}
    >
      <div className="space-y-3">
        <p className="rounded-lg bg-slate-50 p-3 text-sm font-medium text-slate-800">{resumen}</p>
        <CampoTexto
          multilinea
          etiqueta="Motivo del rechazo"
          obligatorio
          placeholder="Ej. Stock reservado para apartado"
          maxLength={250}
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
          ayuda="Lo verá quien solicitó el traspaso."
          error={motivo.length > 0 ? (validacion.errores.motivo_rechazo ?? null) : null}
        />
      </div>
    </ModalConfirmacionDestructiva>
  );
}
