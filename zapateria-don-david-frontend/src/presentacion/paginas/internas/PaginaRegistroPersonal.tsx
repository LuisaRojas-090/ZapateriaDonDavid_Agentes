import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ESQUEMA_EMPLEADO,
  ETIQUETAS_ROL,
  ErrorPermisos,
  ErrorSinConexion,
  ErrorValidacion,
  reglaDe,
  usuarioDeCorreo,
  validarFormulario,
  type ContextoEmpleado,
  type Empleado,
  type ValoresEmpleado,
} from '@/dominio';
import { casosUso } from '@/infraestructura/contenedor';
import { CampoContrasena } from '@/presentacion/componentes/autenticacion/CampoContrasena';
import { IndicadorFortaleza } from '@/presentacion/componentes/autenticacion/IndicadorFortaleza';
import {
  Alerta,
  BarraAccionesFormulario,
  Boton,
  CampoTexto,
  CasillaVerificacion,
  Formulario,
  opcionesDesdeRegla,
  SeccionFormulario,
  Selector,
  Tarjeta,
  useFormularioReglas,
  useToast,
  type OpcionSelector,
} from '@/presentacion/componentes/ui';
import { useSesionActiva } from '@/presentacion/contexto/ContextoAutenticacion';
import { RUTAS_AUTENTICACION } from '@/presentacion/rutas/rutasAutenticacion';

const VALORES_INICIALES: ValoresEmpleado = {
  nombre_completo: '',
  correo: '',
  telefono: '',
  contrasena: '',
  confirmar_contrasena: '',
  rol: '',
  sucursal_id: '',
  activo: true,
};

const ICONOS_ROL: Record<string, string> = {
  DUENO: 'workspace_premium',
  GERENTE: 'manage_accounts',
  VENDEDOR: 'point_of_sale',
  ALMACENISTA: 'inventory_2',
};

const DESCRIPCIONES_ROL: Record<string, string> = {
  DUENO: 'Acceso total a todas las sucursales',
  GERENTE: 'Autoriza traspasos, rebajas y corte de su tienda',
  VENDEDOR: 'Ventas, clientes y apartados (sin costos)',
  ALMACENISTA: 'Inventario, entradas, mermas y traspasos',
};

const OPCIONES_ROL: OpcionSelector[] = opcionesDesdeRegla(reglaDe(ESQUEMA_EMPLEADO, 'rol'), ETIQUETAS_ROL).map((o) => ({
  ...o,
  icono: ICONOS_ROL[o.valor],
  descripcion: DESCRIPCIONES_ROL[o.valor],
}));

/** F02 · Registro de personal interno (`/registro-personal`). Exclusivo del Dueño. */
export function PaginaRegistroPersonal() {
  const { empleado: actor, sucursales } = useSesionActiva();
  const toast = useToast();
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [registrado, setRegistrado] = useState<Empleado | null>(null);

  const contexto = useMemo<ContextoEmpleado>(
    () => ({ modo: 'crear', sucursales_activas: sucursales.filter((s) => s.activa).map((s) => s.id) }),
    [sucursales],
  );
  const opcionesSucursal = useMemo<OpcionSelector[]>(
    () =>
      sucursales
        .filter((s) => s.activa)
        .map((s) => ({ valor: s.id, etiqueta: s.nombre, descripcion: s.domicilio, icono: 'storefront' })),
    [sucursales],
  );

  const f = useFormularioReglas({ esquema: ESQUEMA_EMPLEADO, valoresIniciales: VALORES_INICIALES, contexto });
  const esDueno = f.valores.rol === 'DUENO';

  // Bloqueo de envío: el botón solo se habilita cuando todo el formulario es válido.
  const formularioValido = validarFormulario(ESQUEMA_EMPLEADO, f.valores, contexto).esValido;
  const hayErroresVisibles = Object.keys(f.errores).length > 0;

  const registrar = f.enviar(async (valores) => {
    setErrorGeneral(null);
    try {
      const nuevo = await casosUso.empleados.crear.ejecutar(actor, {
        ...valores,
        sucursal_id: valores.rol === 'DUENO' ? null : valores.sucursal_id,
      });
      setRegistrado(nuevo);
      f.reiniciar();
      toast.exito('Empleado registrado', `${nuevo.nombre_completo} ya puede iniciar sesión.`);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (error) {
      // La contraseña nunca se conserva tras un intento fallido.
      f.reiniciar({ ...valores, contrasena: '', confirmar_contrasena: '' });
      if (error instanceof ErrorValidacion) {
        f.asignarErrores(error.errores);
        setErrorGeneral(error.message);
      } else if (error instanceof ErrorPermisos || error instanceof ErrorSinConexion) {
        setErrorGeneral(error.message);
      } else {
        setErrorGeneral('No se pudo registrar al empleado. Intenta de nuevo.');
      }
    }
  });

  const nombreSucursal = (id: string | null) => (id ? (sucursales.find((s) => s.id === id)?.nombre ?? id) : 'Todas las sucursales');

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 p-4 sm:p-6">
      <header>
        <p className="text-sm font-medium text-brand-accent-700">Personal</p>
        <h1 className="text-2xl font-bold text-slate-900">Registro de personal</h1>
        <p className="mt-1 text-sm text-slate-500">
          Da de alta cuentas internas. La contraseña se envía cifrada al servidor y nunca se muestra después.
        </p>
      </header>

      {registrado && (
        <Alerta
          tono="exito"
          titulo={`${registrado.nombre_completo} quedó registrado`}
          alCerrar={() => setRegistrado(null)}
          acciones={
            <Link to="/gestion-empleados" className="text-sm font-semibold underline">
              Ver empleados
            </Link>
          }
        >
          {ETIQUETAS_ROL[registrado.rol]} · {nombreSucursal(registrado.sucursal_id)} · usuario{' '}
          <strong className="font-mono">{usuarioDeCorreo(registrado.correo)}</strong>
        </Alerta>
      )}

      <Tarjeta>
        <Formulario columnas={2} onSubmit={registrar} aria-label="Registro de personal">
          {errorGeneral && (
            <Alerta tono="error" className="col-span-full" alCerrar={() => setErrorGeneral(null)}>
              {errorGeneral}
            </Alerta>
          )}

          <SeccionFormulario titulo="Datos personales">
            <div className="grid grid-cols-1 gap-x-4 gap-y-4 md:grid-cols-2">
              <CampoTexto {...f.campo('nombre_completo')} icono="badge" autoComplete="name" claseContenedor="md:col-span-2" />
              <CampoTexto {...f.campo('correo')} icono="mail" autoComplete="off" />
              <CampoTexto {...f.campo('telefono')} icono="call" />
            </div>
          </SeccionFormulario>

          <SeccionFormulario titulo="Acceso" descripcion="Contraseña inicial que el empleado podrá cambiar con «¿Olvidaste tu contraseña?».">
            <div className="grid grid-cols-1 gap-x-4 gap-y-4 md:grid-cols-2">
              <CampoContrasena
                {...f.campo('contrasena')}
                autoComplete="new-password"
                complemento={<IndicadorFortaleza contrasena={f.valores.contrasena ?? ''} />}
              />
              <CampoContrasena {...f.campo('confirmar_contrasena')} autoComplete="new-password" />
            </div>
          </SeccionFormulario>

          <SeccionFormulario titulo="Rol y sucursal">
            <div className="grid grid-cols-1 gap-x-4 gap-y-4 md:grid-cols-2">
              <Selector {...f.selector('rol')} opciones={OPCIONES_ROL} icono="shield_person" />
              {esDueno ? (
                <Alerta tono="info" titulo="Alcance global" className="self-start md:mt-6">
                  El Dueño tiene acceso a todas las sucursales actuales y futuras.
                </Alerta>
              ) : (
                <Selector
                  {...f.selector('sucursal_id')}
                  opciones={opcionesSucursal}
                  cargando={opcionesSucursal.length === 0}
                  icono="storefront"
                />
              )}
              <CasillaVerificacion {...f.casilla('activo')} className="md:col-span-2" />
            </div>
          </SeccionFormulario>

          <BarraAccionesFormulario
            inicio={
              !formularioValido && (
                <p className="text-xs text-slate-500">
                  {hayErroresVisibles ? 'Corrige los campos marcados para continuar.' : 'Completa los campos obligatorios (*) para habilitar el registro.'}
                </p>
              )
            }
          >
            <Link
              to={RUTAS_AUTENTICACION.panelPrincipal}
              className="inline-flex h-10 items-center justify-center rounded-lg px-4 text-sm font-semibold text-brand-primary-700 hover:bg-brand-primary-50"
            >
              Cancelar
            </Link>
            <Boton type="submit" iconoInicio="person_add" cargando={f.enviando} textoCargando="Registrando…" disabled={!formularioValido}>
              Registrar empleado
            </Boton>
          </BarraAccionesFormulario>
        </Formulario>
      </Tarjeta>
    </div>
  );
}
