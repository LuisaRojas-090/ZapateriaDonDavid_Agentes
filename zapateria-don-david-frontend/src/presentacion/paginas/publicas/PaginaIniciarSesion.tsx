import { useMemo, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ESQUEMA_INICIO_SESION,
  ETIQUETAS_ROL,
  ErrorAutenticacion,
  ErrorSinConexion,
  ErrorValidacion,
  tieneAccesoGlobal,
  type ValoresInicioSesion,
} from '@/dominio';
import { CampoContrasena } from '@/presentacion/componentes/autenticacion/CampoContrasena';
import { MarcoAutenticacion } from '@/presentacion/componentes/autenticacion/MarcoAutenticacion';
import {
  Alerta,
  Boton,
  CampoTexto,
  Formulario,
  Selector,
  useFormularioReglas,
  useToast,
  type OpcionSelector,
} from '@/presentacion/componentes/ui';
import { useAuth } from '@/presentacion/contexto/ContextoAutenticacion';
import { PantallaVerificandoSesion } from '@/presentacion/rutas/RutaPrivada';
import {
  RUTAS_AUTENTICACION,
  rutaDestinoSegura,
  type EstadoRutaInterceptada,
  type MotivoCierreSesion,
} from '@/presentacion/rutas/rutasAutenticacion';

const VALORES_INICIALES: ValoresInicioSesion = { usuario_o_correo: '', contrasena: '' };

/** Valor del selector para la vista consolidada del Dueño. */
const TODAS_LAS_SUCURSALES = '__todas__';

const AVISOS_MOTIVO: Record<Exclude<MotivoCierreSesion, 'cierre-manual'>, { tono: 'info' | 'advertencia'; titulo: string; texto: string }> = {
  inactividad: {
    tono: 'info',
    titulo: 'Sesión cerrada por inactividad',
    texto: 'Por seguridad cerramos tu sesión tras un periodo sin actividad. Vuelve a iniciar sesión para continuar.',
  },
  'sesion-expirada': {
    tono: 'advertencia',
    titulo: 'Tu sesión expiró',
    texto: 'Inicia sesión de nuevo para continuar donde te quedaste.',
  },
};

/** F01 · Inicio de sesión del personal interno (`/iniciar-sesion`). */
export function PaginaIniciarSesion() {
  const auth = useAuth();
  const toast = useToast();
  const navegar = useNavigate();
  const ubicacion = useLocation();
  const [parametros] = useSearchParams();
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [paso, setPaso] = useState<'credenciales' | 'sucursal'>('credenciales');
  const [sucursalElegida, setSucursalElegida] = useState<string | null>(TODAS_LAS_SUCURSALES);

  const destino = rutaDestinoSegura((ubicacion.state as EstadoRutaInterceptada | null)?.desde);
  const motivo = parametros.get('motivo');
  const aviso = motivo && motivo in AVISOS_MOTIVO ? AVISOS_MOTIVO[motivo as keyof typeof AVISOS_MOTIVO] : null;

  const f = useFormularioReglas({ esquema: ESQUEMA_INICIO_SESION, valoresIniciales: VALORES_INICIALES, contexto: undefined });

  const opcionesSucursal = useMemo<OpcionSelector[]>(
    () => [
      { valor: TODAS_LAS_SUCURSALES, etiqueta: 'Todas las sucursales', descripcion: 'Vista consolidada', icono: 'store' },
      ...auth.sucursales.map((s) => ({
        valor: s.id,
        etiqueta: s.nombre,
        descripcion: s.activa ? s.domicilio : `${s.domicilio} · inactiva`,
        icono: 'storefront',
      })),
    ],
    [auth.sucursales],
  );

  if (auth.estado === 'verificando') return <PantallaVerificandoSesion />;
  // Ya autenticado (o recién autenticado sin pasos pendientes): ir al destino.
  if (auth.estado === 'autenticado' && paso === 'credenciales' && !f.enviando) return <Navigate to={destino} replace />;

  const entrar = f.enviar(async (valores) => {
    setErrorGeneral(null);
    try {
      const sesion = await auth.iniciarSesion(valores);
      if (tieneAccesoGlobal(sesion.rol)) {
        setPaso('sucursal');
        return;
      }
      toast.exito(`Hola, ${sesion.empleado.nombre_completo.split(' ')[0]}`, `Entraste como ${ETIQUETAS_ROL[sesion.rol]}.`);
      navegar(destino, { replace: true });
    } catch (error) {
      f.asignar('contrasena', '');
      if (error instanceof ErrorValidacion) {
        f.asignarErrores(error.errores);
        setErrorGeneral(error.message);
      } else if (error instanceof ErrorAutenticacion || error instanceof ErrorSinConexion) {
        setErrorGeneral(error.message);
      } else {
        setErrorGeneral('No pudimos iniciar sesión. Intenta de nuevo en unos momentos.');
      }
    }
  });

  function continuarConSucursal() {
    auth.cambiarSucursalActiva(sucursalElegida === TODAS_LAS_SUCURSALES ? null : sucursalElegida);
    const nombre = auth.sucursales.find((s) => s.id === sucursalElegida)?.nombre ?? 'todas las sucursales';
    toast.exito(`Hola, ${auth.empleado?.nombre_completo.split(' ')[0] ?? ''}`, `Operando en ${nombre}.`);
    navegar(destino, { replace: true });
  }

  if (paso === 'sucursal' && auth.empleado) {
    return (
      <MarcoAutenticacion titulo="Elige la sucursal activa" subtitulo="Como Dueño puedes operar en cualquier sucursal o ver todas a la vez.">
        <div className="space-y-5">
          <Alerta tono="exito" titulo={`Bienvenido, ${auth.empleado.nombre_completo}`}>
            Rol: {ETIQUETAS_ROL[auth.empleado.rol]}. Podrás cambiar de sucursal en cualquier momento.
          </Alerta>
          <Selector
            etiqueta="Sucursal activa"
            opciones={opcionesSucursal}
            valor={sucursalElegida}
            onCambio={setSucursalElegida}
            cargando={auth.sucursales.length === 0}
            icono="storefront"
            obligatorio
          />
          <Boton anchoCompleto tamano="lg" iconoFin="arrow_forward" onClick={continuarConSucursal} disabled={!sucursalElegida}>
            Continuar al panel
          </Boton>
        </div>
      </MarcoAutenticacion>
    );
  }

  return (
    <MarcoAutenticacion
      titulo="Iniciar sesión"
      subtitulo="Acceso exclusivo para el personal de Zapatería Don David."
      pie={
        <Link to="/" className="font-medium text-brand-primary-700 hover:underline">
          Volver al catálogo público
        </Link>
      }
    >
      <Formulario onSubmit={entrar} aria-label="Iniciar sesión">
        {aviso && (
          <Alerta tono={aviso.tono} titulo={aviso.titulo}>
            {aviso.texto}
          </Alerta>
        )}
        {errorGeneral && (
          <Alerta tono="error" alCerrar={() => setErrorGeneral(null)}>
            {errorGeneral}
          </Alerta>
        )}
        <CampoTexto {...f.campo('usuario_o_correo')} icono="person" autoComplete="username" autoCapitalize="off" autoFocus />
        <CampoContrasena
          {...f.campo('contrasena')}
          autoComplete="current-password"
          extraEtiqueta={
            <Link to={RUTAS_AUTENTICACION.recuperarContrasena} className="font-medium text-brand-primary-700 hover:underline">
              ¿Olvidaste tu contraseña?
            </Link>
          }
        />
        <Boton type="submit" anchoCompleto tamano="lg" cargando={f.enviando} textoCargando="Verificando…" iconoFin="login">
          Entrar
        </Boton>
      </Formulario>
    </MarcoAutenticacion>
  );
}
