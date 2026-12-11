/**
 * Gestión de Sucursales (agente 06-crud) · ruta `/gestion-sucursales`.
 *
 * - Dueño (`sucursales.gestionar`): alta ilimitada, edición completa, desactivación y reactivación.
 * - Gerente (`sucursales.editar_propia`): solo ve su sede y ajusta horario y rebaja máxima.
 * - No se desactiva una sucursal con traspasos pendientes o apartados vigentes (regla del caso de uso;
 *   aquí se advierte antes de intentarlo).
 */
import { useMemo, useState } from 'react';
import {
  ESQUEMA_SUCURSAL,
  REGLAS_NEGOCIO,
  enlaceWhatsApp,
  tieneAccesoGlobal,
  type Id,
  type Sucursal,
  type ValoresSucursal,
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
  BadgeEstado,
  BarraAccionesFormulario,
  BarraBusqueda,
  Boton,
  CampoTexto,
  Chips,
  EstadoVacio,
  Formulario,
  Modal,
  ModalConfirmacionDestructiva,
  SkeletonLoader,
  Tabla,
  TarjetaKpi,
  formatearFecha,
  formatearNumero,
  useFormularioReglas,
  useToast,
  type ColumnaTabla,
  type OpcionChip,
} from '@/presentacion/componentes/ui';
import { useSesionActiva } from '@/presentacion/contexto/ContextoAutenticacion';

type EstadoFiltro = 'ACTIVA' | 'INACTIVA';

const OPCIONES_ESTADO: OpcionChip<EstadoFiltro>[] = [
  { valor: 'ACTIVA', etiqueta: 'Activas', icono: 'check_circle' },
  { valor: 'INACTIVA', etiqueta: 'Inactivas', icono: 'pause_circle' },
];

interface Indicadores {
  personal: Map<Id, number> | null;
  pares: Map<Id, { disponibles: number; apartados: number; modelos: number }>;
}

export function PaginaGestionSucursales() {
  const { empleado: actor, rol, tienePermiso, recargarSucursales } = useSesionActiva();
  const toast = useToast();
  const esDueno = tieneAccesoGlobal(rol);
  const puedeGestionar = tienePermiso('sucursales.gestionar');
  const puedeEditarPropia = tienePermiso('sucursales.editar_propia');

  const sucursales = useCarga(async () => {
    const lista = await casosUso.sucursales.listar.ejecutar(actor);
    // El Gerente solo consulta su propia sede.
    return esDueno ? lista : lista.filter((s) => s.id === actor.sucursal_id);
  }, [actor.id, esDueno]);

  const indicadores = useCarga<Indicadores>(async () => {
    const [articulos, empleados] = await Promise.all([
      casosUso.inventario.listar.ejecutar(actor),
      tienePermiso('empleados.gestionar') ? casosUso.empleados.listar.ejecutar(actor) : Promise.resolve(null),
    ]);
    const pares: Indicadores['pares'] = new Map();
    for (const a of articulos) {
      for (const e of a.existencias) {
        const r = pares.get(e.sucursal_id) ?? { disponibles: 0, apartados: 0, modelos: 0 };
        r.disponibles += e.cantidad;
        r.apartados += e.cantidad_apartada;
        if (e.cantidad > 0) r.modelos += 1;
        pares.set(e.sucursal_id, r);
      }
    }
    let personal: Map<Id, number> | null = null;
    if (empleados) {
      personal = new Map();
      for (const e of empleados) if (e.sucursal_id && e.activo) personal.set(e.sucursal_id, (personal.get(e.sucursal_id) ?? 0) + 1);
    }
    return { pares, personal };
  }, [actor.id]);

  const [busqueda, setBusqueda] = useState('');
  const [estado, setEstado] = useState<EstadoFiltro[]>([]);
  const lista = sucursales.datos ?? [];
  const filtradas = useMemo(
    () =>
      lista
        .filter((s) => {
          if (estado.includes('ACTIVA') && !s.activa) return false;
          if (estado.includes('INACTIVA') && s.activa) return false;
          return coincideBusqueda(busqueda, [s.nombre, s.domicilio, s.telefono]);
        })
        .sort((a, b) => Number(b.activa) - Number(a.activa) || a.nombre.localeCompare(b.nombre, 'es')),
    [lista, busqueda, estado],
  );

  const [detalle, setDetalle] = useState<Sucursal | null>(null);
  const [formulario, setFormulario] = useState<{ sucursal: Sucursal | null } | null>(null);
  const [desactivar, setDesactivar] = useState<Sucursal | null>(null);

  const puedeEditar = (s: Sucursal) => puedeGestionar || (puedeEditarPropia && s.id === actor.sucursal_id);
  const pares = (id: Id) => indicadores.datos?.pares.get(id);
  const personal = (id: Id) => indicadores.datos?.personal?.get(id) ?? 0;

  async function recargarTodo() {
    // También la lista de la sesión, para que el selector de sucursal activa refleje altas y cambios.
    await Promise.all([sucursales.recargar(true), indicadores.recargar(true), recargarSucursales()]);
  }

  async function cambiarActiva(s: Sucursal, activa: boolean) {
    try {
      await casosUso.sucursales.actualizar.ejecutar(actor, s.id, { activa });
      toast.exito(activa ? 'Sucursal reactivada' : 'Sucursal desactivada', s.nombre);
      setDesactivar(null);
      await recargarTodo();
    } catch (e) {
      notificarErrorCasoUso(e, toast, activa ? 'No se pudo reactivar' : 'No se pudo desactivar');
    }
  }

  const columnas: ColumnaTabla<Sucursal>[] = [
    {
      clave: 'nombre',
      encabezado: 'Sucursal',
      principal: true,
      celda: (s) => (
        <div className="min-w-0">
          <p className="font-semibold text-slate-900">{s.nombre}</p>
          <p className="truncate text-xs font-normal text-slate-500">{s.domicilio}</p>
        </div>
      ),
    },
    { clave: 'telefono', encabezado: 'Teléfono', celda: (s) => <span className="tabular-nums">{formatearTelefono(s.telefono)}</span> },
    { clave: 'horario', encabezado: 'Horario', ocultarEnMovil: true, claseCelda: 'max-w-[14rem] truncate', celda: (s) => s.horario_atencion },
    { clave: 'rebaja', encabezado: 'Rebaja máx.', numerica: true, celda: (s) => `${s.porcentaje_maximo_rebaja} %` },
    ...(esDueno
      ? [{ clave: 'personal', encabezado: 'Personal', numerica: true, celda: (s: Sucursal) => formatearNumero(personal(s.id)) }]
      : []),
    { clave: 'pares', encabezado: 'Pares en stock', numerica: true, celda: (s) => formatearNumero(pares(s.id)?.disponibles ?? 0) },
    { clave: 'estado', encabezado: 'Estado', celda: (s) => <BadgeEstado estado={s.activa ? 'ACTIVA' : 'INACTIVA'} tamano="sm" /> },
  ];

  const totales = useMemo(() => {
    const activas = lista.filter((s) => s.activa).length;
    const paresTotal = lista.reduce((t, s) => t + (indicadores.datos?.pares.get(s.id)?.disponibles ?? 0), 0);
    const personalTotal = lista.reduce((t, s) => t + (indicadores.datos?.personal?.get(s.id) ?? 0), 0);
    return { activas, paresTotal, personalTotal };
  }, [lista, indicadores.datos]);

  return (
    <ContenedorModulo>
      <EncabezadoModulo
        seccion="Organización"
        titulo={esDueno ? 'Gestión de sucursales' : 'Mi sucursal'}
        icono="storefront"
        descripcion={
          esDueno
            ? 'Puntos de venta, datos de contacto, horario y tope de rebaja. Puedes registrar tantas sucursales como necesites.'
            : 'Consulta los datos de tu sede. Puedes ajustar el horario de atención y la rebaja máxima autorizada.'
        }
        acciones={
          puedeGestionar && (
            <Boton iconoInicio="add_business" onClick={() => setFormulario({ sucursal: null })}>
              Nueva sucursal
            </Boton>
          )
        }
      />

      {esDueno && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <TarjetaKpi etiqueta="Sucursales activas" valor={`${totales.activas} de ${lista.length}`} icono="storefront" />
          <TarjetaKpi etiqueta="Personal asignado" valor={formatearNumero(totales.personalTotal)} icono="badge" tono="acento" />
          <TarjetaKpi etiqueta="Pares en inventario" valor={formatearNumero(totales.paresTotal)} icono="inventory_2" tono="exito" />
        </div>
      )}

      {esDueno && (
        <BarraFiltros
          busqueda={<BarraBusqueda valor={busqueda} onCambio={setBusqueda} placeholder="Buscar por nombre, domicilio o teléfono…" etiqueta="Buscar sucursal" tamano="lg" />}
          resumen={`${filtradas.length} de ${lista.length} sucursales`}
        >
          <GrupoFiltro etiqueta="Estado">
            <Chips etiqueta="Estado" opciones={OPCIONES_ESTADO} seleccion={estado} onCambio={setEstado} textoTodos="Todas" />
          </GrupoFiltro>
        </BarraFiltros>
      )}

      <Tabla
        titulo="Sucursales"
        tamano="LG"
        puntoQuiebre="md"
        columnas={columnas}
        filas={filtradas}
        obtenerClave={(s) => s.id}
        cargando={sucursales.cargando && !sucursales.datos}
        error={sucursales.datos ? null : sucursales.error}
        alReintentar={() => sucursales.recargar()}
        alSeleccionarFila={setDetalle}
        vacio={
          <EstadoVacio
            compacto
            icono="store"
            titulo={lista.length === 0 ? 'No hay sucursales registradas' : 'Sin coincidencias'}
            subtitulo={lista.length === 0 ? 'Registra el primer punto de venta.' : 'Prueba con otra búsqueda o filtro.'}
            accion={
              lista.length === 0 && puedeGestionar ? (
                <Boton iconoInicio="add_business" onClick={() => setFormulario({ sucursal: null })}>
                  Nueva sucursal
                </Boton>
              ) : undefined
            }
          />
        }
        acciones={(s) => (
          <>
            <Boton variante="fantasma" tamano="sm" soloIcono="visibility" aria-label={`Ver detalle de ${s.nombre}`} title="Ver detalle" onClick={() => setDetalle(s)} />
            {puedeEditar(s) && (
              <Boton variante="fantasma" tamano="sm" soloIcono="edit" aria-label="Editar" title="Editar" onClick={() => setFormulario({ sucursal: s })} />
            )}
            {puedeGestionar &&
              (s.activa ? (
                <Boton variante="fantasma" tamano="sm" soloIcono="toggle_off" aria-label="Desactivar" title="Desactivar" className="text-rose-600 hover:bg-rose-50" onClick={() => setDesactivar(s)} />
              ) : (
                <Boton variante="fantasma" tamano="sm" soloIcono="toggle_on" aria-label="Reactivar" title="Reactivar" onClick={() => cambiarActiva(s, true)} />
              ))}
          </>
        )}
      />

      {/* ---------------- Detalle ---------------- */}
      <Modal
        abierto={detalle !== null}
        alCerrar={() => setDetalle(null)}
        titulo={detalle?.nombre ?? ''}
        descripcion={detalle ? `Registrada el ${formatearFecha(detalle.creado_en)}` : undefined}
        icono="storefront"
        tamano="lg"
        acciones={
          detalle && (
            <>
              <Boton variante="secundario" onClick={() => setDetalle(null)}>
                Cerrar
              </Boton>
              {puedeEditar(detalle) && (
                <Boton
                  iconoInicio="edit"
                  onClick={() => {
                    setFormulario({ sucursal: detalle });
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
          <div className="space-y-6">
            {indicadores.cargando && !indicadores.datos ? (
              <SkeletonLoader variante="kpi" filas={1} />
            ) : (
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                {esDueno && <TarjetaKpi etiqueta="Personal activo" valor={formatearNumero(personal(detalle.id))} icono="badge" />}
                <TarjetaKpi etiqueta="Pares disponibles" valor={formatearNumero(pares(detalle.id)?.disponibles ?? 0)} icono="inventory_2" tono="exito" />
                <TarjetaKpi etiqueta="Pares apartados" valor={formatearNumero(pares(detalle.id)?.apartados ?? 0)} icono="bookmark" tono="acento" />
                <TarjetaKpi etiqueta="Artículos con stock" valor={formatearNumero(pares(detalle.id)?.modelos ?? 0)} icono="category" />
              </div>
            )}
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <DatoDetalle etiqueta="Domicilio" className="sm:col-span-2">
                {detalle.domicilio}
              </DatoDetalle>
              <DatoDetalle etiqueta="Teléfono">
                <a href={`tel:${detalle.telefono}`} className="text-brand-primary-700 hover:underline">
                  {formatearTelefono(detalle.telefono)}
                </a>
              </DatoDetalle>
              <DatoDetalle etiqueta="WhatsApp">
                <a href={enlaceWhatsApp(detalle.whatsapp)} target="_blank" rel="noreferrer" className="text-brand-primary-700 hover:underline">
                  {formatearTelefono(detalle.whatsapp)}
                </a>
              </DatoDetalle>
              <DatoDetalle etiqueta="Horario de atención">{detalle.horario_atencion}</DatoDetalle>
              <DatoDetalle etiqueta="Rebaja máxima autorizada">{detalle.porcentaje_maximo_rebaja} %</DatoDetalle>
              <DatoDetalle etiqueta="Estado operativo">
                <BadgeEstado estado={detalle.activa ? 'ACTIVA' : 'INACTIVA'} tamano="sm" />
              </DatoDetalle>
            </dl>
          </div>
        )}
      </Modal>

      {/* ---------------- Alta / edición ---------------- */}
      <Modal
        abierto={formulario !== null}
        alCerrar={() => setFormulario(null)}
        titulo={formulario?.sucursal ? 'Editar sucursal' : 'Nueva sucursal'}
        descripcion={formulario?.sucursal?.nombre ?? 'Los datos de contacto y horario se muestran en el directorio público de tiendas.'}
        icono={formulario?.sucursal ? 'edit' : 'add_business'}
        tamano="lg"
        cerrarConFondo={false}
      >
        {formulario && (
          <FormularioSucursal
            key={formulario.sucursal?.id ?? 'nueva'}
            sucursal={formulario.sucursal}
            soloOperativos={!puedeGestionar}
            alCancelar={() => setFormulario(null)}
            alGuardar={async (valores) => {
              const guardada = formulario.sucursal
                ? await casosUso.sucursales.actualizar.ejecutar(actor, formulario.sucursal.id, valores)
                : await casosUso.sucursales.crear.ejecutar(actor, valores);
              setFormulario(null);
              toast.exito(formulario.sucursal ? 'Sucursal actualizada' : 'Sucursal registrada', guardada.nombre);
              await recargarTodo();
            }}
          />
        )}
      </Modal>

      {/* ---------------- Desactivación ---------------- */}
      {desactivar && (
        <ConfirmarDesactivacion sucursal={desactivar} alCerrar={() => setDesactivar(null)} alConfirmar={() => cambiarActiva(desactivar, false)} />
      )}
    </ContenedorModulo>
  );
}

// ===========================================================================
// Confirmación con verificación previa de pendientes
// ===========================================================================

function ConfirmarDesactivacion({ sucursal, alCerrar, alConfirmar }: { sucursal: Sucursal; alCerrar: () => void; alConfirmar: () => Promise<void> }) {
  const { empleado: actor } = useSesionActiva();
  const pendientes = useCarga(async () => {
    const [apartados, traspasos] = await Promise.all([
      casosUso.apartados.listar.ejecutar(actor, { sucursal_id: sucursal.id, estado: 'VIGENTE' }),
      casosUso.traspasos.listar.ejecutar(actor, { sucursal_id: sucursal.id, estado: 'PENDIENTE' }),
    ]);
    return { apartados: apartados.length, traspasos: traspasos.length };
  }, [actor.id, sucursal.id]);

  const bloqueada = pendientes.cargando || (pendientes.datos ? pendientes.datos.apartados + pendientes.datos.traspasos > 0 : false);

  return (
    <ModalConfirmacionDestructiva
      abierto
      alCerrar={alCerrar}
      alConfirmar={alConfirmar}
      titulo="¿Desactivar esta sucursal?"
      descripcion="Una sucursal inactiva no vende, no recibe traspasos y no aparece en el catálogo público. Su historial se conserva y puedes reactivarla."
      textoConfirmar="Sí, desactivar"
      palabraConfirmacion={sucursal.nombre}
      confirmacionDeshabilitada={bloqueada}
    >
      {pendientes.cargando ? (
        <SkeletonLoader variante="lista" filas={2} />
      ) : pendientes.error ? (
        <Alerta tono="advertencia">No se pudieron verificar los pendientes: {pendientes.error}</Alerta>
      ) : (
        pendientes.datos &&
        pendientes.datos.apartados + pendientes.datos.traspasos > 0 && (
          <Alerta tono="error" titulo="Tiene operaciones pendientes">
            {pendientes.datos.apartados} apartado(s) vigente(s) y {pendientes.datos.traspasos} traspaso(s) pendiente(s). Resuélvelos antes de
            desactivarla.
          </Alerta>
        )
      )}
    </ModalConfirmacionDestructiva>
  );
}

// ===========================================================================
// F04 · Formulario de sucursal
// ===========================================================================

function FormularioSucursal({
  sucursal,
  soloOperativos,
  alGuardar,
  alCancelar,
}: {
  sucursal: Sucursal | null;
  /** Gerente: solo horario y rebaja máxima son editables. */
  soloOperativos: boolean;
  alGuardar: (valores: ValoresSucursal) => Promise<void>;
  alCancelar: () => void;
}) {
  const toast = useToast();
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const f = useFormularioReglas({
    esquema: ESQUEMA_SUCURSAL,
    valoresIniciales: {
      nombre: sucursal?.nombre ?? '',
      domicilio: sucursal?.domicilio ?? '',
      telefono: sucursal?.telefono ?? '',
      whatsapp: sucursal?.whatsapp ?? '',
      horario_atencion: sucursal?.horario_atencion ?? '',
      porcentaje_maximo_rebaja: sucursal?.porcentaje_maximo_rebaja ?? REGLAS_NEGOCIO.PORCENTAJE_REBAJA_POR_DEFECTO,
      activa: sucursal?.activa ?? true,
    },
    contexto: undefined,
  });

  const guardar = f.enviar(async (valores) => {
    setErrorGeneral(null);
    try {
      // El estado operativo solo cambia con las acciones de desactivar/reactivar (con confirmación).
      await alGuardar(valores);
    } catch (e) {
      setErrorGeneral(mensajeDeError(e));
      notificarErrorCasoUso(e, toast, 'No se pudo guardar la sucursal', f.asignarErrores);
    }
  });

  return (
    <Formulario columnas={2} onSubmit={guardar} aria-label={sucursal ? 'Editar sucursal' : 'Nueva sucursal'}>
      {errorGeneral && (
        <Alerta tono="error" className="col-span-full" alCerrar={() => setErrorGeneral(null)}>
          {errorGeneral}
        </Alerta>
      )}
      {soloOperativos && (
        <Alerta tono="info" className="col-span-full">
          Como Gerente solo puedes ajustar el horario de atención y la rebaja máxima de tu sucursal.
        </Alerta>
      )}
      <CampoTexto {...f.campo('nombre')} icono="storefront" disabled={soloOperativos} claseContenedor="md:col-span-2" />
      <CampoTexto {...f.campo('domicilio')} disabled={soloOperativos} claseContenedor="md:col-span-2" />
      <CampoTexto {...f.campo('telefono')} icono="call" disabled={soloOperativos} />
      <CampoTexto {...f.campo('whatsapp')} icono="chat" disabled={soloOperativos} />
      <CampoTexto {...f.campo('horario_atencion')} claseContenedor="md:col-span-2" />
      <CampoTexto {...f.campo('porcentaje_maximo_rebaja')} icono="percent" sufijo="%" />
      <BarraAccionesFormulario>
        <Boton variante="secundario" onClick={alCancelar} disabled={f.enviando}>
          Cancelar
        </Boton>
        <Boton type="submit" iconoInicio="save" cargando={f.enviando} textoCargando="Guardando…">
          {sucursal ? 'Guardar cambios' : 'Registrar sucursal'}
        </Boton>
      </BarraAccionesFormulario>
    </Formulario>
  );
}
