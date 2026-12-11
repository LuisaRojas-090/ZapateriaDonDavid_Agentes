/**
 * Movimientos de Almacén (agente 08-logistica) · ruta `/movimientos-almacen`.
 *
 * Registro auditado (`movimientos.registrar`) de alteraciones físicas fuera de la venta:
 * entrada de mercancía, merma, calzado dañado y cambio de talla (origen → destino).
 * Sucursal, calzado, cantidad y motivo son obligatorios; la fecha y el usuario responsable
 * los asigna el sistema. El historial es tabular, filtrable y exportable a CSV.
 */
import { useMemo, useState } from 'react';
import type { ArticuloInventario } from '@/aplicacion';
import {
  ESQUEMA_MOVIMIENTO,
  ETIQUETAS_TIPO_MOVIMIENTO,
  TIPOS_MOVIMIENTO,
  claveModelo,
  describirCalzado,
  entero,
  hoy,
  numero,
  tieneAccesoGlobal,
  type Calzado,
  type Id,
  type MovimientoAlmacen,
  type Sucursal,
  type TipoMovimiento,
} from '@/dominio';
import { casosUso } from '@/infraestructura/contenedor';
import {
  BarraFiltros,
  ContenedorModulo,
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
  BarraAccionesFormulario,
  BarraBusqueda,
  Boton,
  CampoTexto,
  Chips,
  EstadoVacio,
  Formulario,
  Modal,
  Selector,
  Tabla,
  TarjetaKpi,
  formatearFechaHora,
  formatearNumero,
  formatearTalla,
  useFormularioReglas,
  useToast,
  type ColumnaTabla,
  type OpcionChip,
  type TonoUi,
} from '@/presentacion/componentes/ui';
import { useSesionActiva } from '@/presentacion/contexto/ContextoAutenticacion';
import { BotonExportarCsv, useNombresEmpleados } from './PaginaCajaInformes';

const PRESENTACION_TIPO: Record<TipoMovimiento, { etiqueta: string; descripcion: string; icono: string; tono: TonoUi; signo: string }> = {
  ENTRADA: { etiqueta: 'Entrada de mercancía nueva', descripcion: 'Suma pares a la sucursal.', icono: 'add_box', tono: 'exito', signo: '+' },
  MERMA: { etiqueta: 'Salida por merma', descripcion: 'Resta pares (extravío, robo, faltante).', icono: 'remove_circle', tono: 'advertencia', signo: '−' },
  DANADO: { etiqueta: 'Calzado dañado', descripcion: 'Resta pares que no pueden venderse.', icono: 'broken_image', tono: 'error', signo: '−' },
  CAMBIO_TALLA: { etiqueta: 'Ajuste por cambio de talla', descripcion: 'Pasa pares de una talla a otra del mismo modelo.', icono: 'swap_horiz', tono: 'info', signo: '↔' },
};

const OPCIONES_TIPO: OpcionChip<TipoMovimiento>[] = TIPOS_MOVIMIENTO.map((t) => ({
  valor: t,
  etiqueta: ETIQUETAS_TIPO_MOVIMIENTO[t],
  icono: PRESENTACION_TIPO[t].icono,
}));

const TODAS = '__todas__';

export function PaginaMovimientosAlmacen() {
  const { empleado: actor, rol, sucursales, sucursalActivaId, tienePermiso } = useSesionActiva();
  const toast = useToast();
  const esGlobal = tieneAccesoGlobal(rol);
  const puedeRegistrar = tienePermiso('movimientos.registrar');
  const { nombre } = useNombresEmpleados();

  const [tipos, setTipos] = useState<TipoMovimiento[]>([]);
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [sucursalFiltro, setSucursalFiltro] = useState<string>(esGlobal ? (sucursalActivaId ?? TODAS) : (actor.sucursal_id ?? ''));
  const [busqueda, setBusqueda] = useState('');
  const [nuevo, setNuevo] = useState(false);

  const rangoInvalido = desde !== '' && hasta !== '' && hasta < desde;
  const filtro = {
    tipo: tipos[0],
    desde: desde || null,
    hasta: hasta || null,
    sucursal_id: sucursalFiltro === TODAS ? null : sucursalFiltro || null,
  };

  const movimientos = useCarga(
    async () => (rangoInvalido ? [] : casosUso.movimientos.listar.ejecutar(actor, filtro)),
    [actor.id, filtro.tipo, filtro.desde, filtro.hasta, filtro.sucursal_id, rangoInvalido],
  );
  const inventario = useCarga(() => casosUso.inventario.listar.ejecutar(actor), [actor.id]);

  const calzadoPorId = useMemo(() => new Map((inventario.datos ?? []).map((a) => [a.calzado.id, a.calzado])), [inventario.datos]);
  const nombreSucursal = (id: Id) => sucursales.find((s) => s.id === id)?.nombre ?? 'Sucursal';
  const describir = (id: Id | null) => {
    if (!id) return '—';
    const c = calzadoPorId.get(id);
    return c ? describirCalzado(c) : 'Calzado';
  };

  const lista = movimientos.datos ?? [];
  const filtrados = useMemo(
    () =>
      lista
        .filter((m) => coincideBusqueda(busqueda, [describir(m.calzado_id), describir(m.calzado_destino_id), m.motivo, nombre(m.usuario_id)]))
        .sort((a, b) => b.fecha.localeCompare(a.fecha)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lista, busqueda, calzadoPorId],
  );

  const pares = (t: TipoMovimiento[]) => filtrados.filter((m) => t.includes(m.tipo)).reduce((s, m) => s + m.cantidad, 0);

  const columnas: ColumnaTabla<MovimientoAlmacen>[] = [
    { clave: 'fecha', encabezado: 'Fecha', principal: true, celda: (m) => <span className="tabular-nums">{formatearFechaHora(m.fecha)}</span> },
    {
      clave: 'tipo',
      encabezado: 'Tipo',
      celda: (m) => (
        <div className="flex flex-wrap gap-1">
          <Badge tono={PRESENTACION_TIPO[m.tipo].tono} icono={PRESENTACION_TIPO[m.tipo].icono} tamano="sm">
            {ETIQUETAS_TIPO_MOVIMIENTO[m.tipo]}
          </Badge>
          {m.pendiente_sincronizacion && (
            <Badge tono="advertencia" icono="cloud_upload" tamano="sm">
              Por sincronizar
            </Badge>
          )}
        </div>
      ),
    },
    ...(esGlobal && sucursalFiltro === TODAS ? [{ clave: 'sucursal', encabezado: 'Sucursal', celda: (m: MovimientoAlmacen) => nombreSucursal(m.sucursal_id) }] : []),
    {
      clave: 'calzado',
      encabezado: 'Calzado',
      celda: (m) =>
        m.tipo === 'CAMBIO_TALLA' ? (
          <div>
            <p>{describir(m.calzado_id)}</p>
            <p className="text-xs text-slate-500">→ Talla {formatearTalla(calzadoPorId.get(m.calzado_destino_id ?? '')?.talla)}</p>
          </div>
        ) : (
          describir(m.calzado_id)
        ),
    },
    {
      clave: 'cantidad',
      encabezado: 'Pares',
      numerica: true,
      celda: (m) => (
        <span className={m.tipo === 'ENTRADA' ? 'font-semibold text-emerald-700' : m.tipo === 'CAMBIO_TALLA' ? 'font-semibold text-sky-700' : 'font-semibold text-rose-700'}>
          {PRESENTACION_TIPO[m.tipo].signo}
          {m.cantidad}
        </span>
      ),
    },
    { clave: 'motivo', encabezado: 'Motivo', claseCelda: 'max-w-xs', celda: (m) => <span className="line-clamp-2">{m.motivo}</span> },
    { clave: 'usuario', encabezado: 'Responsable', ocultarEnMovil: true, celda: (m) => nombre(m.usuario_id) },
  ];

  const csvEncabezados = ['Fecha', 'Tipo', 'Sucursal', 'Calzado', 'Talla destino', 'Pares', 'Motivo', 'Responsable', 'Sincronizado'];
  const csvFilas = filtrados.map((m) => [
    formatearFechaHora(m.fecha),
    ETIQUETAS_TIPO_MOVIMIENTO[m.tipo],
    nombreSucursal(m.sucursal_id),
    describir(m.calzado_id),
    m.calzado_destino_id ? formatearTalla(calzadoPorId.get(m.calzado_destino_id)?.talla) : '',
    m.tipo === 'ENTRADA' ? m.cantidad : m.tipo === 'CAMBIO_TALLA' ? m.cantidad : -m.cantidad,
    m.motivo,
    nombre(m.usuario_id),
    m.pendiente_sincronizacion ? 'No' : 'Sí',
  ]);

  return (
    <ContenedorModulo>
      <EncabezadoModulo
        seccion="Inventario"
        titulo="Movimientos de almacén"
        icono="inventory"
        descripcion="Entradas, mermas, calzado dañado y cambios de talla. Cada movimiento queda registrado con fecha, responsable y motivo."
        acciones={
          puedeRegistrar && (
            <Boton iconoInicio="add" onClick={() => setNuevo(true)}>
              Registrar movimiento
            </Boton>
          )
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <TarjetaKpi etiqueta="Pares que entraron" valor={formatearNumero(pares(['ENTRADA']))} icono="add_box" tono="exito" />
        <TarjetaKpi etiqueta="Pares dados de baja" valor={formatearNumero(pares(['MERMA', 'DANADO']))} icono="remove_circle" tono="error" />
        <TarjetaKpi etiqueta="Pares cambiados de talla" valor={formatearNumero(pares(['CAMBIO_TALLA']))} icono="swap_horiz" />
      </div>

      <BarraFiltros
        busqueda={<BarraBusqueda valor={busqueda} onCambio={setBusqueda} placeholder="Buscar por modelo, motivo o responsable…" etiqueta="Buscar movimiento" tamano="lg" />}
        resumen={
          <span className="flex flex-wrap items-center justify-between gap-2">
            <span>
              {filtrados.length} movimiento(s) · el historial no se puede editar ni eliminar.
            </span>
            <BotonExportarCsv nombreArchivo={`movimientos-almacen-${hoy()}`} encabezados={csvEncabezados} filas={csvFilas} />
          </span>
        }
      >
        <GrupoFiltro etiqueta="Tipo">
          <Chips etiqueta="Tipo de movimiento" opciones={OPCIONES_TIPO} seleccion={tipos} onCambio={setTipos} textoTodos="Todos" />
        </GrupoFiltro>
        <GrupoFiltro etiqueta="Periodo">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <CampoTexto etiqueta="Desde" type="date" max={hoy()} value={desde} onChange={(e) => setDesde(e.target.value)} reservarEspacioMensaje={false} />
            <CampoTexto
              etiqueta="Hasta"
              type="date"
              max={hoy()}
              value={hasta}
              onChange={(e) => setHasta(e.target.value)}
              error={rangoInvalido ? 'La fecha final no puede ser anterior a la inicial.' : null}
              reservarEspacioMensaje={false}
            />
            {esGlobal && (
              <Selector
                etiqueta="Sucursal"
                valor={sucursalFiltro}
                onCambio={(v) => setSucursalFiltro(v ?? TODAS)}
                opciones={[{ valor: TODAS, etiqueta: 'Todas las sucursales' }, ...sucursales.map((s) => ({ valor: s.id, etiqueta: s.nombre }))]}
                reservarEspacioMensaje={false}
              />
            )}
            {(desde || hasta) && (
              <Boton variante="fantasma" tamano="sm" iconoInicio="close" className="self-end" onClick={() => { setDesde(''); setHasta(''); }}>
                Quitar fechas
              </Boton>
            )}
          </div>
        </GrupoFiltro>
      </BarraFiltros>

      <Tabla
        titulo="Historial de movimientos de almacén"
        tamano="LG"
        puntoQuiebre="lg"
        columnas={columnas}
        filas={filtrados}
        obtenerClave={(m) => m.id}
        cargando={movimientos.cargando && !movimientos.datos}
        error={movimientos.datos ? null : movimientos.error}
        alReintentar={() => movimientos.recargar()}
        vacio={
          <EstadoVacio
            compacto
            icono="inventory"
            titulo={lista.length === 0 ? 'Sin movimientos' : 'Sin coincidencias'}
            subtitulo={lista.length === 0 ? 'No hay movimientos con estos filtros.' : 'Prueba con otra búsqueda.'}
          />
        }
      />

      <Modal
        abierto={nuevo}
        alCerrar={() => setNuevo(false)}
        titulo="Registrar movimiento de almacén"
        descripcion="La existencia de la sucursal se actualiza al guardar."
        icono="inventory"
        tamano="lg"
        cerrarConFondo={false}
      >
        {nuevo && (
          <FormularioMovimiento
            sucursales={sucursales}
            inventario={inventario.datos ?? []}
            cargandoInventario={inventario.cargando && !inventario.datos}
            alCancelar={() => setNuevo(false)}
            alGuardar={async (m, enCola) => {
              setNuevo(false);
              if (enCola) toast.advertencia('Movimiento guardado sin conexión', 'Se sincronizará al recuperar la conexión.');
              else toast.exito('Movimiento registrado', `${ETIQUETAS_TIPO_MOVIMIENTO[m.tipo]} · ${m.cantidad} par(es)`);
              await Promise.all([movimientos.recargar(true), inventario.recargar(true)]);
            }}
          />
        )}
      </Modal>
    </ContenedorModulo>
  );
}

// ===========================================================================
// F08 · Formulario de movimiento
// ===========================================================================

function FormularioMovimiento({
  sucursales,
  inventario,
  cargandoInventario,
  alGuardar,
  alCancelar,
}: {
  sucursales: Sucursal[];
  inventario: ArticuloInventario[];
  cargandoInventario: boolean;
  alGuardar: (m: MovimientoAlmacen, enCola: boolean) => Promise<void>;
  alCancelar: () => void;
}) {
  const { empleado: actor, rol, sucursalActivaId } = useSesionActiva();
  const toast = useToast();
  const esGlobal = tieneAccesoGlobal(rol);
  const sucursalInicial = esGlobal ? (sucursalActivaId ?? '') : (actor.sucursal_id ?? '');

  // Campos que determinan el contexto de validación: se reflejan fuera del hook para calcularlo antes.
  const [tipo, setTipo] = useState<TipoMovimiento | ''>('');
  const [sucursalId, setSucursalId] = useState<string>(sucursalInicial);
  const [calzadoId, setCalzadoId] = useState<string>('');
  const [tallaDestino, setTallaDestino] = useState<string>('');
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);

  const articulo = inventario.find((a) => a.calzado.id === calzadoId) ?? null;
  const calzado = articulo?.calzado ?? null;
  const existenciaDe = (a: ArticuloInventario) => a.existencias.find((e) => e.sucursal_id === sucursalId)?.cantidad ?? 0;
  const existencia = articulo && sucursalId ? existenciaDe(articulo) : null;

  const tallasDestino: Calzado[] = useMemo(
    () =>
      calzado
        ? inventario
            .map((a) => a.calzado)
            .filter((c) => c.activo && c.id !== calzado.id && claveModelo(c) === claveModelo(calzado))
            .sort((a, b) => a.talla - b.talla)
        : [],
    [inventario, calzado],
  );
  const destino = tallaDestino !== '' ? (tallasDestino.find((c) => c.talla === numero(tallaDestino)) ?? null) : null;

  const f = useFormularioReglas({
    esquema: ESQUEMA_MOVIMIENTO,
    valoresIniciales: { tipo: '', sucursal_id: sucursalInicial, calzado_id: '', talla_destino: '', cantidad: '1', motivo: '' },
    contexto: {
      existencia,
      talla_origen: calzado?.talla ?? null,
      existe_talla_destino: tipo === 'CAMBIO_TALLA' && calzado && tallaDestino !== '' ? destino !== null : null,
    },
  });

  const opcionesCalzado = useMemo(
    () =>
      inventario
        .filter((a) => a.calzado.activo && (tipo === 'ENTRADA' || !sucursalId || existenciaDe(a) > 0))
        .sort((a, b) => describirCalzado(a.calzado).localeCompare(describirCalzado(b.calzado), 'es'))
        .map((a) => ({
          valor: a.calzado.id,
          etiqueta: describirCalzado(a.calzado),
          descripcion: sucursalId ? `Existencia en la sucursal: ${existenciaDe(a)}` : undefined,
        })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [inventario, tipo, sucursalId],
  );

  const cantidad = Math.max(0, entero(f.valores.cantidad));
  const despues =
    existencia === null || !tipo || cantidad === 0
      ? null
      : tipo === 'ENTRADA'
        ? existencia + cantidad
        : existencia - cantidad;

  const guardar = f.enviar(async (valores) => {
    setErrorGeneral(null);
    try {
      const { dato, en_cola } = await casosUso.movimientos.registrar.ejecutar(actor, {
        ...valores,
        talla_destino: valores.tipo === 'CAMBIO_TALLA' ? valores.talla_destino : null,
      });
      await alGuardar(dato, en_cola);
    } catch (e) {
      setErrorGeneral(mensajeDeError(e));
      notificarErrorCasoUso(e, toast, 'No se pudo registrar el movimiento', f.asignarErrores);
    }
  });

  const sucursalesOperables = esGlobal ? sucursales.filter((s) => s.activa) : sucursales.filter((s) => s.id === actor.sucursal_id);

  return (
    <Formulario onSubmit={guardar} columnas={2} aria-label="Registrar movimiento de almacén">
      {errorGeneral && (
        <Alerta tono="error" className="col-span-full" alCerrar={() => setErrorGeneral(null)}>
          {errorGeneral}
        </Alerta>
      )}

      <Selector
        {...f.selector('tipo')}
        valor={tipo || null}
        onCambio={(v) => {
          setTipo((v ?? '') as TipoMovimiento | '');
          f.asignar('tipo', v ?? '', true);
          if (v !== 'CAMBIO_TALLA') {
            setTallaDestino('');
            f.asignar('talla_destino', '');
          }
        }}
        opciones={TIPOS_MOVIMIENTO.map((t) => ({
          valor: t,
          etiqueta: PRESENTACION_TIPO[t].etiqueta,
          descripcion: PRESENTACION_TIPO[t].descripcion,
          icono: PRESENTACION_TIPO[t].icono,
        }))}
      />

      <Selector
        {...f.selector('sucursal_id')}
        valor={sucursalId || null}
        deshabilitado={!esGlobal}
        onCambio={(v) => {
          setSucursalId(v ?? '');
          f.asignar('sucursal_id', v ?? '', true);
        }}
        opciones={sucursalesOperables.map((s) => ({ valor: s.id, etiqueta: s.nombre }))}
      />

      <div className="md:col-span-2">
        <Selector
          {...f.selector('calzado_id')}
          buscable
          cargando={cargandoInventario}
          valor={calzadoId || null}
          onCambio={(v) => {
            setCalzadoId(v ?? '');
            setTallaDestino('');
            f.asignar('calzado_id', v ?? '', true);
            f.asignar('talla_destino', '');
          }}
          opciones={opcionesCalzado}
          textoSinResultados={tipo === 'ENTRADA' ? 'Sin coincidencias.' : 'No hay calzado con existencia en la sucursal.'}
        />
      </div>

      {tipo === 'CAMBIO_TALLA' && (
        <div className="md:col-span-2">
          {calzado && tallasDestino.length === 0 ? (
            <Alerta tono="advertencia" titulo="No hay otras tallas de este modelo">
              Da de alta el mismo modelo y color en la talla destino desde Inventario antes de registrar el cambio.
            </Alerta>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <p className="mb-1.5 text-sm font-medium text-slate-700">Talla origen</p>
                <p className="flex h-10 items-center rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-700">
                  {calzado ? formatearTalla(calzado.talla) : 'Elige el calzado'}
                </p>
              </div>
              <Selector
                {...f.selector('talla_destino')}
                valor={tallaDestino || null}
                deshabilitado={!calzado}
                onCambio={(v) => {
                  setTallaDestino(v ?? '');
                  f.asignar('talla_destino', v ?? '', true);
                }}
                opciones={tallasDestino.map((c) => ({ valor: String(c.talla), etiqueta: `Talla ${formatearTalla(c.talla)}` }))}
              />
            </div>
          )}
        </div>
      )}

      <CampoTexto {...f.campo('cantidad')} sufijo="pares" />
      <div>
        <p className="mb-1.5 text-sm font-medium text-slate-700">Existencia en la sucursal</p>
        <p className="flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm tabular-nums text-slate-700">
          {existencia === null ? (
            'Elige sucursal y calzado'
          ) : (
            <>
              <span className="font-semibold">{existencia}</span>
              {despues !== null && (
                <>
                  <span aria-hidden>→</span>
                  <span className={despues < 0 ? 'font-semibold text-rose-700' : 'font-semibold text-slate-900'}>{despues}</span>
                  {tipo === 'CAMBIO_TALLA' && destino && <span className="text-xs text-slate-500">(+{cantidad} en talla {formatearTalla(destino.talla)})</span>}
                </>
              )}
            </>
          )}
        </p>
      </div>

      <div className="md:col-span-2">
        <CampoTexto {...f.campo('motivo')} mostrarContador />
      </div>

      <Alerta tono="info" className="col-span-full">
        Se registrará a nombre de <strong>{actor.nombre_completo}</strong> con la fecha y hora actuales. El movimiento no se puede editar después.
      </Alerta>

      <BarraAccionesFormulario>
        <Boton variante="secundario" onClick={alCancelar} disabled={f.enviando}>
          Cancelar
        </Boton>
        <Boton type="submit" iconoInicio="save" cargando={f.enviando} textoCargando="Registrando…">
          Registrar movimiento
        </Boton>
      </BarraAccionesFormulario>
    </Formulario>
  );
}
