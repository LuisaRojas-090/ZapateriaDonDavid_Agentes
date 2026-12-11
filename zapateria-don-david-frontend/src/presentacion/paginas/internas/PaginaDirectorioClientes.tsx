/**
 * Directorio de Clientes (agente 06-crud) · ruta `/directorio-clientes`.
 *
 * Dueño, Gerente y Vendedor consultan y registran clientes (`clientes.gestionar`).
 * Solo Dueño y Gerente eliminan (`clientes.eliminar`), y nunca con apartados vigentes.
 * El detalle integra el historial de apartados, abonos y saldo pendiente para la atención en mostrador.
 * Gerente y Vendedor solo ven apartados, abonos y saldos de su sucursal (sección 1.3.2 del PDF);
 * el Dueño ve todas las sucursales.
 */
import { useMemo, useState } from 'react';
import type { HistorialCliente } from '@/aplicacion';
import {
  ESQUEMA_CLIENTE,
  ETIQUETAS_FORMA_PAGO,
  describirCalzado,
  type AbonoApartado,
  type Apartado,
  type Cliente,
  type Id,
  type ValoresCliente,
  tieneAccesoGlobal,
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
  Boton,
  CampoTexto,
  Chips,
  EstadoError,
  EstadoVacio,
  Formulario,
  Modal,
  ModalConfirmacionDestructiva,
  SkeletonLoader,
  Tabla,
  TarjetaKpi,
  formatearFecha,
  formatearFechaHora,
  formatearMoneda,
  formatearNumero,
  useFormularioReglas,
  useToast,
  type ColumnaTabla,
  type OpcionChip,
} from '@/presentacion/componentes/ui';
import { useSesionActiva } from '@/presentacion/contexto/ContextoAutenticacion';

type FiltroCliente = 'CON_APARTADO' | 'SIN_APARTADO';

const OPCIONES_FILTRO: OpcionChip<FiltroCliente>[] = [
  { valor: 'CON_APARTADO', etiqueta: 'Con apartado vigente', icono: 'bookmark' },
  { valor: 'SIN_APARTADO', etiqueta: 'Sin apartados', icono: 'bookmark_border' },
];

interface ResumenApartados {
  vigentes: number;
  saldo: number;
}

export function PaginaDirectorioClientes() {
  const { empleado: actor, rol, tienePermiso, sucursales } = useSesionActiva();
  const toast = useToast();
  const vistaGlobal = tieneAccesoGlobal(rol);
  const puedeGestionar = tienePermiso('clientes.gestionar');
  const puedeEliminar = tienePermiso('clientes.eliminar');
  const verApartados = tienePermiso('apartados.ver');

  const clientes = useCarga(() => casosUso.clientes.listar.ejecutar(actor), [actor.id]);
  const vigentes = useCarga(
    async () => (verApartados ? casosUso.apartados.listar.ejecutar(actor, { estado: 'VIGENTE' }) : []),
    [actor.id, verApartados],
  );

  const porCliente = useMemo(() => {
    const mapa = new Map<Id, ResumenApartados>();
    for (const a of vigentes.datos ?? []) {
      const r = mapa.get(a.cliente_id) ?? { vigentes: 0, saldo: 0 };
      r.vigentes += 1;
      r.saldo = Math.round((r.saldo + a.saldo_restante) * 100) / 100;
      mapa.set(a.cliente_id, r);
    }
    return mapa;
  }, [vigentes.datos]);

  const [busqueda, setBusqueda] = useState('');
  const [filtro, setFiltro] = useState<FiltroCliente[]>([]);

  const lista = clientes.datos ?? [];
  const filtrados = useMemo(
    () =>
      lista
        .filter((c) => {
          const tiene = porCliente.has(c.id);
          if (filtro.includes('CON_APARTADO') && !tiene) return false;
          if (filtro.includes('SIN_APARTADO') && tiene) return false;
          return coincideBusqueda(busqueda, [c.nombre_completo, c.telefono, formatearTelefono(c.telefono)]);
        })
        .sort((a, b) => a.nombre_completo.localeCompare(b.nombre_completo, 'es')),
    [lista, busqueda, filtro, porCliente],
  );

  const saldoTotal = useMemo(() => [...porCliente.values()].reduce((s, r) => s + r.saldo, 0), [porCliente]);

  const [detalle, setDetalle] = useState<Cliente | null>(null);
  const [formulario, setFormulario] = useState<{ cliente: Cliente | null } | null>(null);
  const [eliminar, setEliminar] = useState<Cliente | null>(null);

  async function recargarTodo() {
    await Promise.all([clientes.recargar(true), vigentes.recargar(true)]);
  }

  async function confirmarEliminar() {
    if (!eliminar) return;
    try {
      await casosUso.clientes.eliminar.ejecutar(actor, eliminar.id);
      toast.exito('Cliente eliminado', eliminar.nombre_completo);
      setEliminar(null);
      if (detalle?.id === eliminar.id) setDetalle(null);
      await recargarTodo();
    } catch (e) {
      notificarErrorCasoUso(e, toast, 'No se pudo eliminar');
    }
  }

  const columnas: ColumnaTabla<Cliente>[] = [
    {
      clave: 'nombre',
      encabezado: 'Cliente',
      principal: true,
      celda: (c) => <span className="font-semibold text-slate-900">{c.nombre_completo}</span>,
    },
    {
      clave: 'telefono',
      encabezado: 'Teléfono',
      celda: (c) => (
        <a href={`tel:${c.telefono}`} onClick={(e) => e.stopPropagation()} className="tabular-nums text-brand-primary-700 hover:underline">
          {formatearTelefono(c.telefono)}
        </a>
      ),
    },
    ...(verApartados
      ? [
          {
            clave: 'apartados',
            encabezado: 'Apartados vigentes',
            numerica: true,
            celda: (c: Cliente) => {
              const r = porCliente.get(c.id);
              return r ? <Badge tono="info" icono="bookmark">{r.vigentes}</Badge> : <span className="text-slate-400">0</span>;
            },
          },
          {
            clave: 'saldo',
            encabezado: 'Saldo pendiente',
            numerica: true,
            celda: (c: Cliente) => {
              const r = porCliente.get(c.id);
              return r ? <span className="font-semibold text-amber-700">{formatearMoneda(r.saldo, { conCodigo: false })}</span> : '—';
            },
          },
        ]
      : []),
    {
      clave: 'observaciones',
      encabezado: 'Observaciones',
      ocultarEnMovil: true,
      claseCelda: 'max-w-xs truncate',
      celda: (c) => c.observaciones ?? <span className="text-slate-400">—</span>,
    },
    { clave: 'alta', encabezado: 'Alta', ocultarEnMovil: true, celda: (c) => formatearFecha(c.creado_en) },
  ];

  return (
    <ContenedorModulo>
      <EncabezadoModulo
        seccion="Clientes"
        titulo="Directorio de clientes"
        icono="contacts"
        descripcion={
          vistaGlobal
            ? 'Compradores registrados con sus apartados vigentes, abonos y saldos pendientes de todas las sucursales.'
            : 'Compradores registrados. Apartados, abonos y saldos de tu sucursal.'
        }
        acciones={
          puedeGestionar && (
            <Boton iconoInicio="person_add" onClick={() => setFormulario({ cliente: null })}>
              Nuevo cliente
            </Boton>
          )
        }
      />

      {verApartados && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <TarjetaKpi etiqueta="Clientes registrados" valor={formatearNumero(lista.length)} icono="groups" />
          <TarjetaKpi etiqueta="Con apartado vigente" valor={formatearNumero(porCliente.size)} icono="bookmark" tono="acento" />
          <TarjetaKpi etiqueta={vistaGlobal ? 'Saldo por cobrar' : 'Saldo por cobrar en tu sucursal'} valor={formatearMoneda(saldoTotal)} icono="payments" tono="advertencia" />
        </div>
      )}

      <BarraFiltros
        busqueda={
          <BarraBusqueda valor={busqueda} onCambio={setBusqueda} placeholder="Buscar por nombre o teléfono…" etiqueta="Buscar cliente" tamano="lg" />
        }
        resumen={`${filtrados.length} de ${lista.length} clientes`}
      >
        {verApartados && (
          <GrupoFiltro etiqueta="Apartados">
            <Chips etiqueta="Apartados" opciones={OPCIONES_FILTRO} seleccion={filtro} onCambio={setFiltro} textoTodos="Todos" />
          </GrupoFiltro>
        )}
      </BarraFiltros>

      <Tabla
        titulo="Directorio de clientes"
        tamano="LG"
        puntoQuiebre="md"
        columnas={columnas}
        filas={filtrados}
        obtenerClave={(c) => c.id}
        cargando={clientes.cargando && !clientes.datos}
        error={clientes.datos ? null : clientes.error}
        alReintentar={() => clientes.recargar()}
        alSeleccionarFila={setDetalle}
        vacio={
          <EstadoVacio
            compacto
            icono="person_search"
            titulo={lista.length === 0 ? 'Aún no hay clientes' : 'Sin coincidencias'}
            subtitulo={lista.length === 0 ? 'Registra al primer cliente para abrirle apartados.' : 'Prueba con otro nombre o teléfono.'}
            accion={
              lista.length === 0 && puedeGestionar ? (
                <Boton iconoInicio="person_add" onClick={() => setFormulario({ cliente: null })}>
                  Nuevo cliente
                </Boton>
              ) : undefined
            }
          />
        }
        acciones={(c) => (
          <>
            <Boton variante="fantasma" tamano="sm" soloIcono="visibility" aria-label={`Ver historial de ${c.nombre_completo}`} title="Ver historial" onClick={() => setDetalle(c)} />
            {puedeGestionar && (
              <Boton variante="fantasma" tamano="sm" soloIcono="edit" aria-label="Editar" title="Editar" onClick={() => setFormulario({ cliente: c })} />
            )}
            {puedeEliminar && (
              <Boton
                variante="fantasma"
                tamano="sm"
                soloIcono="delete"
                aria-label="Eliminar"
                title="Eliminar"
                className="text-rose-600 hover:bg-rose-50"
                onClick={() => setEliminar(c)}
              />
            )}
          </>
        )}
      />

      {/* ---------------- Detalle e historial ---------------- */}
      <Modal
        abierto={detalle !== null}
        alCerrar={() => setDetalle(null)}
        titulo={detalle?.nombre_completo ?? ''}
        descripcion={detalle ? `Tel. ${formatearTelefono(detalle.telefono)} · cliente desde ${formatearFecha(detalle.creado_en)}` : undefined}
        icono="person"
        tamano="xl"
        acciones={
          detalle && (
            <>
              <Boton variante="secundario" onClick={() => setDetalle(null)}>
                Cerrar
              </Boton>
              {puedeGestionar && (
                <Boton
                  iconoInicio="edit"
                  onClick={() => {
                    setFormulario({ cliente: detalle });
                    setDetalle(null);
                  }}
                >
                  Editar datos
                </Boton>
              )}
            </>
          )
        }
      >
        {detalle && (
          <DetalleCliente
            key={detalle.id}
            clienteId={detalle.id}
            nombreSucursal={(id) => sucursales.find((s) => s.id === id)?.nombre ?? 'Otra sucursal'}
          />
        )}
      </Modal>

      {/* ---------------- Alta / edición ---------------- */}
      <Modal
        abierto={formulario !== null}
        alCerrar={() => setFormulario(null)}
        titulo={formulario?.cliente ? 'Editar cliente' : 'Nuevo cliente'}
        descripcion={formulario?.cliente ? formulario.cliente.nombre_completo : 'El teléfono identifica al cliente: no puede repetirse.'}
        icono={formulario?.cliente ? 'edit' : 'person_add'}
        cerrarConFondo={false}
      >
        {formulario && (
          <FormularioCliente
            key={formulario.cliente?.id ?? 'nuevo'}
            cliente={formulario.cliente}
            alCancelar={() => setFormulario(null)}
            alGuardar={async (valores) => {
              const guardado = formulario.cliente
                ? await casosUso.clientes.actualizar.ejecutar(actor, formulario.cliente.id, valores)
                : await casosUso.clientes.crear.ejecutar(actor, valores);
              setFormulario(null);
              toast.exito(formulario.cliente ? 'Cliente actualizado' : 'Cliente registrado', guardado.nombre_completo);
              await recargarTodo();
            }}
          />
        )}
      </Modal>

      {/* ---------------- Eliminación ---------------- */}
      <ModalConfirmacionDestructiva
        abierto={eliminar !== null}
        alCerrar={() => setEliminar(null)}
        alConfirmar={confirmarEliminar}
        titulo="¿Eliminar este cliente?"
        descripcion="Se quitará del directorio. Esta acción no se puede deshacer."
        textoConfirmar="Sí, eliminar"
        confirmacionDeshabilitada={eliminar ? porCliente.has(eliminar.id) : false}
      >
        {eliminar && (
          <div className="space-y-3">
            <p className="rounded-lg bg-slate-50 p-3 text-sm font-medium text-slate-800">
              {eliminar.nombre_completo} · {formatearTelefono(eliminar.telefono)}
            </p>
            {porCliente.has(eliminar.id) && (
              <Alerta tono="advertencia" titulo="Tiene apartados vigentes">
                {porCliente.get(eliminar.id)?.vigentes} apartado(s) con saldo de {formatearMoneda(porCliente.get(eliminar.id)?.saldo)}. Liquídalos o
                cancélalos antes de eliminar al cliente.
              </Alerta>
            )}
          </div>
        )}
      </ModalConfirmacionDestructiva>
    </ContenedorModulo>
  );
}

// ===========================================================================
// Detalle: apartados, abonos y saldo
// ===========================================================================

function DetalleCliente({ clienteId, nombreSucursal }: { clienteId: Id; nombreSucursal: (id: Id) => string }) {
  const { empleado: actor } = useSesionActiva();

  const historial = useCarga<{ datos: HistorialCliente; articulos: Map<Id, string> }>(async () => {
    const datos = await casosUso.clientes.obtenerHistorial.ejecutar(actor, clienteId);
    const ids = [...new Set(datos.apartados.map((a) => a.calzado_id))];
    const articulos = new Map<Id, string>();
    await Promise.all(
      ids.map(async (id) => {
        try {
          const a = await casosUso.inventario.obtener.ejecutar(actor, id);
          articulos.set(id, describirCalzado(a.calzado));
        } catch {
          // Artículo no disponible para este rol o eliminado: se muestra genérico.
        }
      }),
    );
    return { datos, articulos };
  }, [actor.id, clienteId]);

  if (historial.cargando) return <SkeletonLoader variante="tabla" columnas={4} filas={3} />;
  if (historial.error || !historial.datos) {
    return <EstadoError compacto mensaje={historial.error ?? undefined} alReintentar={() => historial.recargar()} />;
  }

  const { datos, articulos } = historial.datos;
  const { cliente, apartados, abonos, saldo_pendiente, alcance_sucursal_id } = datos;
  const vigentes = apartados.filter((a) => a.estado === 'VIGENTE');
  const totalAbonado = abonos.reduce((s, a) => s + a.monto, 0);
  const folio = new Map(apartados.map((a) => [a.id, a.folio]));
  const articulo = (id: Id) => articulos.get(id) ?? 'Artículo';
  const ordenados = [...apartados].sort((a, b) => (a.estado === b.estado ? b.fecha_creacion.localeCompare(a.fecha_creacion) : a.estado === 'VIGENTE' ? -1 : 1));

  const columnasApartados: ColumnaTabla<Apartado>[] = [
    {
      clave: 'folio',
      encabezado: 'Folio',
      principal: true,
      celda: (a) => (
        <div>
          <p className="font-mono font-semibold text-slate-900">{a.folio}</p>
          <p className="text-xs font-normal text-slate-500">{articulo(a.calzado_id)}</p>
        </div>
      ),
    },
    { clave: 'sucursal', encabezado: 'Sucursal', celda: (a) => nombreSucursal(a.sucursal_id) },
    { clave: 'total', encabezado: 'Total', numerica: true, celda: (a) => formatearMoneda(a.precio_total, { conCodigo: false }) },
    { clave: 'abonado', encabezado: 'Abonado', numerica: true, celda: (a) => formatearMoneda(a.total_abonado, { conCodigo: false }) },
    {
      clave: 'saldo',
      encabezado: 'Saldo',
      numerica: true,
      celda: (a) => <span className={a.saldo_restante > 0 ? 'font-semibold text-amber-700' : undefined}>{formatearMoneda(a.saldo_restante, { conCodigo: false })}</span>,
    },
    { clave: 'limite', encabezado: 'Fecha límite', celda: (a) => formatearFecha(a.fecha_limite) },
    { clave: 'estado', encabezado: 'Estado', celda: (a) => <BadgeEstado estado={a.estado} tamano="sm" /> },
  ];

  const columnasAbonos: ColumnaTabla<AbonoApartado>[] = [
    { clave: 'fecha', encabezado: 'Fecha', principal: true, celda: (a) => formatearFechaHora(a.fecha) },
    { clave: 'folio', encabezado: 'Apartado', celda: (a) => <span className="font-mono">{folio.get(a.apartado_id) ?? '—'}</span> },
    { clave: 'forma', encabezado: 'Forma de pago', celda: (a) => ETIQUETAS_FORMA_PAGO[a.forma_pago] },
    { clave: 'tipo', encabezado: 'Tipo', celda: (a) => (a.es_anticipo ? <Badge tono="primario" tamano="sm">Anticipo</Badge> : 'Abono') },
    { clave: 'monto', encabezado: 'Monto', numerica: true, celda: (a) => formatearMoneda(a.monto, { conCodigo: false }) },
  ];

  return (
    <div className="space-y-6">
      {alcance_sucursal_id && (
        <Alerta tono="info" titulo={`Historial de ${nombreSucursal(alcance_sucursal_id)}`}>
          Solo se muestran apartados y abonos de tu sucursal.
        </Alerta>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <TarjetaKpi etiqueta="Apartados vigentes" valor={formatearNumero(vigentes.length)} icono="bookmark" tono="acento" />
        <TarjetaKpi etiqueta="Saldo pendiente" valor={formatearMoneda(saldo_pendiente)} icono="payments" tono={saldo_pendiente > 0 ? 'advertencia' : 'exito'} />
        <TarjetaKpi etiqueta="Total abonado" valor={formatearMoneda(totalAbonado)} icono="savings" tono="exito" />
      </div>

      {cliente.observaciones && (
        <dl className="rounded-lg bg-slate-50 p-3">
          <DatoDetalle etiqueta="Observaciones">{cliente.observaciones}</DatoDetalle>
        </dl>
      )}

      <section>
        <h3 className="mb-2 text-sm font-semibold text-slate-900">Apartados</h3>
        <Tabla
          tamano="SMALL"
          puntoQuiebre="md"
          titulo="Apartados del cliente"
          columnas={columnasApartados}
          filas={ordenados}
          obtenerClave={(a) => a.id}
          vacio={<EstadoVacio compacto icono="bookmark_border" titulo="Sin apartados" subtitulo="Este cliente aún no ha apartado calzado." />}
        />
      </section>

      <section>
        <h3 className="mb-2 text-sm font-semibold text-slate-900">Abonos realizados</h3>
        <Tabla
          tamano="SMALL"
          puntoQuiebre="md"
          titulo="Abonos del cliente"
          columnas={columnasAbonos}
          filas={[...abonos].sort((a, b) => b.fecha.localeCompare(a.fecha))}
          obtenerClave={(a) => a.id}
          vacio={<EstadoVacio compacto icono="receipt_long" titulo="Sin abonos" subtitulo="Aquí aparecerán anticipos y abonos." />}
        />
      </section>
    </div>
  );
}

// ===========================================================================
// F05 · Formulario de cliente
// ===========================================================================

function FormularioCliente({
  cliente,
  alGuardar,
  alCancelar,
}: {
  cliente: Cliente | null;
  alGuardar: (valores: ValoresCliente) => Promise<void>;
  alCancelar: () => void;
}) {
  const toast = useToast();
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const f = useFormularioReglas({
    esquema: ESQUEMA_CLIENTE,
    valoresIniciales: {
      nombre_completo: cliente?.nombre_completo ?? '',
      telefono: cliente?.telefono ?? '',
      observaciones: cliente?.observaciones ?? '',
    },
    contexto: undefined,
  });

  const guardar = f.enviar(async (valores) => {
    setErrorGeneral(null);
    try {
      await alGuardar(valores);
    } catch (e) {
      setErrorGeneral(mensajeDeError(e));
      notificarErrorCasoUso(e, toast, 'No se pudo guardar el cliente', f.asignarErrores);
    }
  });

  return (
    <Formulario onSubmit={guardar} aria-label={cliente ? 'Editar cliente' : 'Nuevo cliente'}>
      {errorGeneral && (
        <Alerta tono="error" alCerrar={() => setErrorGeneral(null)}>
          {errorGeneral}
        </Alerta>
      )}
      <CampoTexto {...f.campo('nombre_completo')} icono="badge" autoComplete="off" />
      <CampoTexto {...f.campo('telefono')} icono="call" />
      <CampoTexto {...f.campo('observaciones')} mostrarContador />
      <BarraAccionesFormulario>
        <Boton variante="secundario" onClick={alCancelar} disabled={f.enviando}>
          Cancelar
        </Boton>
        <Boton type="submit" iconoInicio="save" cargando={f.enviando} textoCargando="Guardando…">
          {cliente ? 'Guardar cambios' : 'Registrar cliente'}
        </Boton>
      </BarraAccionesFormulario>
    </Formulario>
  );
}
