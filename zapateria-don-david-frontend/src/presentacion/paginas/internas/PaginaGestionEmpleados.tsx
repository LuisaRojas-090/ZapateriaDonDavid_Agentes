/**
 * Empleados y Roles (agente 06-crud) · ruta `/gestion-empleados`.
 *
 * Padrón de personal con alta, edición, reasignación de sucursal y suspensión/reactivación.
 * La matriz de permisos del dominio reserva `empleados.gestionar` al Dueño: los casos de uso
 * rechazan a cualquier otro rol, así que la ruta también se limita al Dueño.
 * Nadie puede suspender su propia cuenta (regla del caso de uso, reflejada en la UI).
 */
import { useMemo, useState } from 'react';
import {
  ESQUEMA_EMPLEADO,
  ETIQUETAS_ROL,
  ROLES_USUARIO,
  reglaDe,
  usuarioDeCorreo,
  type ContextoEmpleado,
  type Empleado,
  type Id,
  type RolUsuario,
  type ValoresEmpleado,
} from '@/dominio';
import { casosUso } from '@/infraestructura/contenedor';
import { CampoContrasena } from '@/presentacion/componentes/autenticacion/CampoContrasena';
import { IndicadorFortaleza } from '@/presentacion/componentes/autenticacion/IndicadorFortaleza';
import {
  BarraFiltros,
  ContenedorModulo,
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
  formatearNumero,
  opcionesDesdeRegla,
  useFormularioReglas,
  useToast,
  type ColumnaTabla,
  type OpcionChip,
  type OpcionSelector,
} from '@/presentacion/componentes/ui';
import { useSesionActiva } from '@/presentacion/contexto/ContextoAutenticacion';

type EstadoFiltro = 'ACTIVO' | 'SUSPENDIDO';

const ICONOS_ROL: Record<RolUsuario, string> = {
  DUENO: 'workspace_premium',
  GERENTE: 'manage_accounts',
  VENDEDOR: 'point_of_sale',
  ALMACENISTA: 'inventory_2',
};

const TONOS_ROL = { DUENO: 'primario', GERENTE: 'acento', VENDEDOR: 'info', ALMACENISTA: 'neutro' } as const;

const OPCIONES_ROL: OpcionSelector[] = opcionesDesdeRegla(reglaDe(ESQUEMA_EMPLEADO, 'rol'), ETIQUETAS_ROL).map((o) => ({
  ...o,
  icono: ICONOS_ROL[o.valor as RolUsuario],
}));

const OPCIONES_ESTADO: OpcionChip<EstadoFiltro>[] = [
  { valor: 'ACTIVO', etiqueta: 'Activos', icono: 'check_circle' },
  { valor: 'SUSPENDIDO', etiqueta: 'Suspendidos', icono: 'person_off' },
];

function valoresDeEmpleado(e: Empleado, cambios: Partial<ValoresEmpleado> = {}): ValoresEmpleado {
  return {
    nombre_completo: e.nombre_completo,
    correo: e.correo,
    telefono: e.telefono,
    contrasena: '',
    confirmar_contrasena: '',
    rol: e.rol,
    sucursal_id: e.sucursal_id,
    activo: e.activo,
    ...cambios,
  };
}

export function PaginaGestionEmpleados() {
  const { empleado: actor, sucursales } = useSesionActiva();
  const toast = useToast();

  const empleados = useCarga(() => casosUso.empleados.listar.ejecutar(actor), [actor.id]);
  const lista = empleados.datos ?? [];

  const nombreSucursal = (id: Id | null) => (id ? (sucursales.find((s) => s.id === id)?.nombre ?? 'Sucursal no disponible') : 'Todas las sucursales');
  const opcionesSucursal = useMemo<OpcionSelector[]>(
    () => sucursales.filter((s) => s.activa).map((s) => ({ valor: s.id, etiqueta: s.nombre, descripcion: s.domicilio, icono: 'storefront' })),
    [sucursales],
  );

  // ----- Filtros -----
  const [busqueda, setBusqueda] = useState('');
  const [roles, setRoles] = useState<RolUsuario[]>([]);
  const [sucursalFiltro, setSucursalFiltro] = useState<Id[]>([]);
  const [estado, setEstado] = useState<EstadoFiltro[]>([]);

  const opcionesRolChip = useMemo<OpcionChip<RolUsuario>[]>(
    () => ROLES_USUARIO.map((r) => ({ valor: r, etiqueta: ETIQUETAS_ROL[r], icono: ICONOS_ROL[r], contador: lista.filter((e) => e.rol === r).length })),
    [lista],
  );
  const opcionesSucursalChip = useMemo<OpcionChip<Id>[]>(() => sucursales.map((s) => ({ valor: s.id, etiqueta: s.nombre, icono: 'storefront' })), [sucursales]);

  const filtrados = useMemo(
    () =>
      lista
        .filter((e) => {
          if (roles.length && !roles.includes(e.rol)) return false;
          if (sucursalFiltro.length && !sucursalFiltro.includes(e.sucursal_id ?? '')) return false;
          if (estado.includes('ACTIVO') && !e.activo) return false;
          if (estado.includes('SUSPENDIDO') && e.activo) return false;
          return coincideBusqueda(busqueda, [e.nombre_completo, e.correo, e.telefono, ETIQUETAS_ROL[e.rol]]);
        })
        .sort((a, b) => Number(b.activo) - Number(a.activo) || a.nombre_completo.localeCompare(b.nombre_completo, 'es')),
    [lista, busqueda, roles, sucursalFiltro, estado],
  );

  // ----- Diálogos -----
  const [formulario, setFormulario] = useState<{ empleado: Empleado | null } | null>(null);
  const [reasignar, setReasignar] = useState<Empleado | null>(null);
  const [suspender, setSuspender] = useState<Empleado | null>(null);

  async function actualizar(e: Empleado, cambios: Partial<ValoresEmpleado>, mensaje: string) {
    const actualizado = await casosUso.empleados.actualizar.ejecutar(actor, e.id, valoresDeEmpleado(e, cambios));
    toast.exito(mensaje, actualizado.nombre_completo);
    await empleados.recargar(true);
  }

  async function cambiarEstado(e: Empleado, activo: boolean) {
    try {
      const r = await casosUso.empleados.cambiarEstado.ejecutar(actor, e.id, activo);
      toast.exito(activo ? 'Cuenta reactivada' : 'Cuenta suspendida', activo ? `${r.nombre_completo} ya puede iniciar sesión.` : `${r.nombre_completo} ya no puede iniciar sesión.`);
      setSuspender(null);
      await empleados.recargar(true);
    } catch (err) {
      notificarErrorCasoUso(err, toast, activo ? 'No se pudo reactivar' : 'No se pudo suspender');
    }
  }

  const columnas: ColumnaTabla<Empleado>[] = [
    {
      clave: 'nombre',
      encabezado: 'Empleado',
      principal: true,
      celda: (e) => (
        <div className="min-w-0">
          <p className="font-semibold text-slate-900">
            {e.nombre_completo}
            {e.id === actor.id && <span className="ml-2 text-xs font-medium text-brand-accent-700">(tú)</span>}
          </p>
          <p className="truncate text-xs font-normal text-slate-500">
            <span className="font-mono">{usuarioDeCorreo(e.correo)}</span> · {e.correo}
          </p>
        </div>
      ),
    },
    {
      clave: 'rol',
      encabezado: 'Rol',
      celda: (e) => (
        <Badge tono={TONOS_ROL[e.rol]} icono={ICONOS_ROL[e.rol]}>
          {ETIQUETAS_ROL[e.rol]}
        </Badge>
      ),
    },
    { clave: 'sucursal', encabezado: 'Sucursal', celda: (e) => nombreSucursal(e.sucursal_id) },
    { clave: 'telefono', encabezado: 'Teléfono', ocultarEnMovil: true, celda: (e) => <span className="tabular-nums">{formatearTelefono(e.telefono)}</span> },
    { clave: 'estado', encabezado: 'Estado', celda: (e) => <BadgeEstado estado={e.activo ? 'ACTIVO' : 'SUSPENDIDO'} tamano="sm" /> },
  ];

  const activos = lista.filter((e) => e.activo).length;

  return (
    <ContenedorModulo>
      <EncabezadoModulo
        seccion="Organización"
        titulo="Empleados y roles"
        icono="badge"
        descripcion="Padrón de personal: rol operativo, sucursal asignada y estado de la cuenta."
        acciones={
          <Boton iconoInicio="person_add" onClick={() => setFormulario({ empleado: null })}>
            Nuevo empleado
          </Boton>
        }
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <TarjetaKpi etiqueta="Personal activo" valor={formatearNumero(activos)} icono="groups" />
        <TarjetaKpi etiqueta="Suspendidos" valor={formatearNumero(lista.length - activos)} icono="person_off" tono="error" />
        <TarjetaKpi etiqueta="Gerentes" valor={formatearNumero(lista.filter((e) => e.rol === 'GERENTE' && e.activo).length)} icono="manage_accounts" tono="acento" />
        <TarjetaKpi
          etiqueta="Vendedores y almacenistas"
          valor={formatearNumero(lista.filter((e) => (e.rol === 'VENDEDOR' || e.rol === 'ALMACENISTA') && e.activo).length)}
          icono="point_of_sale"
          tono="exito"
        />
      </div>

      <BarraFiltros
        busqueda={<BarraBusqueda valor={busqueda} onCambio={setBusqueda} placeholder="Buscar por nombre, usuario, correo o teléfono…" etiqueta="Buscar empleado" tamano="lg" />}
        resumen={`${filtrados.length} de ${lista.length} empleados`}
      >
        <GrupoFiltro etiqueta="Rol">
          <Chips etiqueta="Rol" opciones={opcionesRolChip} seleccion={roles} onCambio={setRoles} multiple textoTodos="Todos" />
        </GrupoFiltro>
        <GrupoFiltro etiqueta="Sucursal">
          <Chips etiqueta="Sucursal" opciones={opcionesSucursalChip} seleccion={sucursalFiltro} onCambio={setSucursalFiltro} textoTodos="Todas" />
        </GrupoFiltro>
        <GrupoFiltro etiqueta="Estado">
          <Chips etiqueta="Estado" opciones={OPCIONES_ESTADO} seleccion={estado} onCambio={setEstado} textoTodos="Todos" />
        </GrupoFiltro>
      </BarraFiltros>

      <Tabla
        titulo="Empleados"
        tamano="LG"
        puntoQuiebre="md"
        columnas={columnas}
        filas={filtrados}
        obtenerClave={(e) => e.id}
        cargando={empleados.cargando && !empleados.datos}
        error={empleados.datos ? null : empleados.error}
        alReintentar={() => empleados.recargar()}
        alSeleccionarFila={(e) => setFormulario({ empleado: e })}
        vacio={
          <EstadoVacio
            compacto
            icono="person_search"
            titulo={lista.length === 0 ? 'Aún no hay personal registrado' : 'Sin coincidencias'}
            subtitulo={lista.length === 0 ? 'Registra a tu primer empleado.' : 'Prueba con otra búsqueda o quita filtros.'}
          />
        }
        acciones={(e) => (
          <>
            <Boton variante="fantasma" tamano="sm" soloIcono="edit" aria-label={`Editar a ${e.nombre_completo}`} title="Editar" onClick={() => setFormulario({ empleado: e })} />
            {e.rol !== 'DUENO' && e.activo && (
              <Boton variante="fantasma" tamano="sm" soloIcono="move_up" aria-label="Reasignar sucursal" title="Reasignar sucursal" onClick={() => setReasignar(e)} />
            )}
            {e.id !== actor.id &&
              (e.activo ? (
                <Boton variante="fantasma" tamano="sm" soloIcono="person_off" aria-label="Suspender cuenta" title="Suspender cuenta" className="text-rose-600 hover:bg-rose-50" onClick={() => setSuspender(e)} />
              ) : (
                <Boton variante="fantasma" tamano="sm" soloIcono="how_to_reg" aria-label="Reactivar cuenta" title="Reactivar cuenta" onClick={() => cambiarEstado(e, true)} />
              ))}
          </>
        )}
      />

      {/* ---------------- Alta / edición ---------------- */}
      <Modal
        abierto={formulario !== null}
        alCerrar={() => setFormulario(null)}
        titulo={formulario?.empleado ? 'Editar empleado' : 'Nuevo empleado'}
        descripcion={formulario?.empleado ? `Usuario: ${usuarioDeCorreo(formulario.empleado.correo)}` : 'El correo será su usuario para iniciar sesión.'}
        icono={formulario?.empleado ? 'edit' : 'person_add'}
        tamano="lg"
        cerrarConFondo={false}
      >
        {formulario && (
          <FormularioEmpleado
            key={formulario.empleado?.id ?? 'nuevo'}
            empleado={formulario.empleado}
            esPropio={formulario.empleado?.id === actor.id}
            opcionesSucursal={opcionesSucursal}
            alCancelar={() => setFormulario(null)}
            alGuardar={async (valores) => {
              const datos = { ...valores, sucursal_id: valores.rol === 'DUENO' ? null : valores.sucursal_id };
              const guardado = formulario.empleado
                ? await casosUso.empleados.actualizar.ejecutar(actor, formulario.empleado.id, datos)
                : await casosUso.empleados.crear.ejecutar(actor, datos);
              setFormulario(null);
              toast.exito(formulario.empleado ? 'Empleado actualizado' : 'Empleado registrado', `${guardado.nombre_completo} · usuario ${usuarioDeCorreo(guardado.correo)}`);
              await empleados.recargar(true);
            }}
          />
        )}
      </Modal>

      {/* ---------------- Reasignación rápida ---------------- */}
      {reasignar && (
        <ModalReasignar
          empleado={reasignar}
          opciones={opcionesSucursal}
          nombreSucursal={nombreSucursal}
          alCerrar={() => setReasignar(null)}
          alConfirmar={async (sucursalId) => {
            try {
              await actualizar(reasignar, { sucursal_id: sucursalId }, `Reasignado a ${nombreSucursal(sucursalId)}`);
              setReasignar(null);
            } catch (e) {
              notificarErrorCasoUso(e, toast, 'No se pudo reasignar');
            }
          }}
        />
      )}

      {/* ---------------- Suspensión ---------------- */}
      <ModalConfirmacionDestructiva
        abierto={suspender !== null}
        alCerrar={() => setSuspender(null)}
        alConfirmar={() => (suspender ? cambiarEstado(suspender, false) : undefined)}
        titulo="¿Suspender esta cuenta?"
        descripcion="El empleado no podrá iniciar sesión. Sus ventas, apartados y movimientos se conservan y puedes reactivarlo cuando quieras."
        textoConfirmar="Sí, suspender"
        palabraConfirmacion={suspender ? usuarioDeCorreo(suspender.correo) : undefined}
      >
        {suspender && (
          <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-800">
            <strong className="font-semibold">{suspender.nombre_completo}</strong>
            <br />
            {ETIQUETAS_ROL[suspender.rol]} · {nombreSucursal(suspender.sucursal_id)}
          </p>
        )}
      </ModalConfirmacionDestructiva>
    </ContenedorModulo>
  );
}

// ===========================================================================
// Reasignación de sucursal con confirmación explícita
// ===========================================================================

function ModalReasignar({
  empleado,
  opciones,
  nombreSucursal,
  alCerrar,
  alConfirmar,
}: {
  empleado: Empleado;
  opciones: OpcionSelector[];
  nombreSucursal: (id: Id | null) => string;
  alCerrar: () => void;
  alConfirmar: (sucursalId: Id) => Promise<void>;
}) {
  const [destino, setDestino] = useState<Id | null>(null);
  const [confirmado, setConfirmado] = useState(false);
  const disponibles = opciones.map((o) => ({ ...o, deshabilitada: o.valor === empleado.sucursal_id }));

  return (
    <Modal
      abierto
      alCerrar={alCerrar}
      titulo="Reasignar sucursal"
      descripcion={`${empleado.nombre_completo} · ${ETIQUETAS_ROL[empleado.rol]}`}
      icono="move_up"
      cerrarConFondo={false}
      acciones={
        <>
          <Boton variante="secundario" onClick={alCerrar}>
            Cancelar
          </Boton>
          <Boton iconoInicio="check" disabled={!destino || !confirmado} onClick={() => (destino ? alConfirmar(destino) : undefined)}>
            Confirmar reasignación
          </Boton>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-slate-600">
          Sucursal actual: <strong className="font-semibold text-slate-900">{nombreSucursal(empleado.sucursal_id)}</strong>
        </p>
        <Selector etiqueta="Nueva sucursal" obligatorio opciones={disponibles} valor={destino} onCambio={setDestino} icono="storefront" placeholder="Selecciona una sucursal activa" />
        <CasillaVerificacion
          etiqueta="Confirmo la reasignación"
          descripcion="A partir de ahora operará con el inventario y la caja de la nueva sucursal. Sus ventas anteriores no cambian."
          checked={confirmado}
          onCambio={setConfirmado}
        />
      </div>
    </Modal>
  );
}

// ===========================================================================
// F02 · Formulario de empleado (alta y edición)
// ===========================================================================

function FormularioEmpleado({
  empleado,
  esPropio,
  opcionesSucursal,
  alGuardar,
  alCancelar,
}: {
  empleado: Empleado | null;
  esPropio: boolean;
  opcionesSucursal: OpcionSelector[];
  alGuardar: (valores: ValoresEmpleado) => Promise<void>;
  alCancelar: () => void;
}) {
  const toast = useToast();
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const contexto = useMemo<ContextoEmpleado>(
    () => ({ modo: empleado ? 'editar' : 'crear', sucursales_activas: opcionesSucursal.map((o) => o.valor) }),
    [empleado, opcionesSucursal],
  );
  const f = useFormularioReglas({
    esquema: ESQUEMA_EMPLEADO,
    valoresIniciales: empleado
      ? valoresDeEmpleado(empleado)
      : { nombre_completo: '', correo: '', telefono: '', contrasena: '', confirmar_contrasena: '', rol: '', sucursal_id: '', activo: true },
    contexto,
  });
  const esDueno = f.valores.rol === 'DUENO';

  const guardar = f.enviar(async (valores) => {
    setErrorGeneral(null);
    try {
      await alGuardar(valores);
    } catch (e) {
      // La contraseña nunca se conserva tras un intento fallido.
      f.reiniciar({ ...valores, contrasena: '', confirmar_contrasena: '' });
      setErrorGeneral(mensajeDeError(e));
      notificarErrorCasoUso(e, toast, 'No se pudo guardar el empleado', f.asignarErrores);
    }
  });

  return (
    <Formulario columnas={2} onSubmit={guardar} aria-label={empleado ? 'Editar empleado' : 'Nuevo empleado'}>
      {errorGeneral && (
        <Alerta tono="error" className="col-span-full" alCerrar={() => setErrorGeneral(null)}>
          {errorGeneral}
        </Alerta>
      )}

      <SeccionFormulario titulo="Datos personales">
        <div className="grid grid-cols-1 gap-x-4 gap-y-4 md:grid-cols-2">
          <CampoTexto {...f.campo('nombre_completo')} icono="badge" autoComplete="off" claseContenedor="md:col-span-2" />
          <CampoTexto {...f.campo('correo')} icono="mail" autoComplete="off" />
          <CampoTexto {...f.campo('telefono')} icono="call" />
        </div>
      </SeccionFormulario>

      <SeccionFormulario
        titulo={empleado ? 'Cambiar contraseña' : 'Acceso'}
        descripcion={empleado ? 'Déjala en blanco para conservar la contraseña actual.' : 'Contraseña inicial; el empleado podrá cambiarla después.'}
      >
        <div className="grid grid-cols-1 gap-x-4 gap-y-4 md:grid-cols-2">
          <CampoContrasena
            {...f.campo('contrasena')}
            autoComplete="new-password"
            complemento={f.valores.contrasena ? <IndicadorFortaleza contrasena={f.valores.contrasena} /> : undefined}
          />
          <CampoContrasena {...f.campo('confirmar_contrasena')} autoComplete="new-password" />
        </div>
      </SeccionFormulario>

      <SeccionFormulario titulo="Rol y sucursal">
        <div className="grid grid-cols-1 gap-x-4 gap-y-4 md:grid-cols-2">
          <Selector {...f.selector('rol')} opciones={OPCIONES_ROL} icono="shield_person" deshabilitado={esPropio} />
          {esDueno ? (
            <Alerta tono="info" titulo="Alcance global" className="self-start md:mt-6">
              El Dueño tiene acceso a todas las sucursales.
            </Alerta>
          ) : (
            <Selector {...f.selector('sucursal_id')} opciones={opcionesSucursal} icono="storefront" />
          )}
          {!esPropio && <CasillaVerificacion {...f.casilla('activo')} className="md:col-span-2" />}
        </div>
      </SeccionFormulario>

      <BarraAccionesFormulario>
        <Boton variante="secundario" onClick={alCancelar} disabled={f.enviando}>
          Cancelar
        </Boton>
        <Boton type="submit" iconoInicio={empleado ? 'save' : 'person_add'} cargando={f.enviando} textoCargando="Guardando…">
          {empleado ? 'Guardar cambios' : 'Registrar empleado'}
        </Boton>
      </BarraAccionesFormulario>
    </Formulario>
  );
}
