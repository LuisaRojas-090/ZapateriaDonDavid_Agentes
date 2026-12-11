import { useEffect, useRef, type ReactNode } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { tienePermiso, type Permiso, type RolUsuario } from '@/dominio';
import { Spinner, useToast } from '@/presentacion/componentes/ui';
import { useAuth } from '@/presentacion/contexto/ContextoAutenticacion';
import {
  RUTAS_AUTENTICACION,
  rutaDestinoSegura,
  type EstadoAccesoDenegado,
  type EstadoRutaInterceptada,
} from './rutasAutenticacion';

/** Pantalla mientras se verifica la sesión al cargar (evita parpadear el login). */
export function PantallaVerificandoSesion() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50" role="status">
      <div className="flex flex-col items-center gap-3 text-slate-500">
        <Spinner tamano="lg" className="text-brand-primary-600" />
        <p className="text-sm">Verificando sesión…</p>
      </div>
    </div>
  );
}

export interface RutaPrivadaProps {
  /** Contenido protegido. Sin `children` renderiza el `<Outlet />` de las rutas hijas. */
  children?: ReactNode;
}

/**
 * Exige sesión vigente. Sin sesión redirige a `/iniciar-sesion` guardando la ruta destino
 * (`state.desde`) para volver a ella tras autenticar.
 */
export function RutaPrivada({ children }: RutaPrivadaProps) {
  const { estado } = useAuth();
  const ubicacion = useLocation();

  if (estado === 'verificando') return <PantallaVerificandoSesion />;
  if (estado === 'anonimo') {
    const estadoNavegacion: EstadoRutaInterceptada = { desde: `${ubicacion.pathname}${ubicacion.search}${ubicacion.hash}` };
    return <Navigate to={RUTAS_AUTENTICACION.iniciarSesion} replace state={estadoNavegacion} />;
  }
  return <>{children ?? <Outlet />}</>;
}

export interface RutaPorRolProps {
  children?: ReactNode;
  /** Roles con acceso. */
  roles?: readonly RolUsuario[];
  /** Permiso de dominio requerido (`MATRIZ_PERMISOS`). Si se dan `roles` y `permiso`, deben cumplirse ambos. */
  permiso?: Permiso;
  /** Mensaje del aviso de acceso denegado. */
  mensaje?: string;
}

/** ¿El rol cumple con los roles y/o el permiso indicados? */
export function rolAutorizado(rol: RolUsuario, roles?: readonly RolUsuario[], permiso?: Permiso): boolean {
  if (roles && !roles.includes(rol)) return false;
  if (permiso && !tienePermiso(rol, permiso)) return false;
  return true;
}

/** Redirección con aviso único (StrictMode monta dos veces los efectos en desarrollo). */
function RedirigirAccesoDenegado({ mensaje }: { mensaje: string }) {
  const toast = useToast();
  const avisado = useRef(false);
  useEffect(() => {
    if (avisado.current) return;
    avisado.current = true;
    toast.error('Acceso denegado', mensaje);
  }, [toast, mensaje]);
  const estado: EstadoAccesoDenegado = { accesoDenegado: mensaje };
  return <Navigate to={RUTAS_AUTENTICACION.panelPrincipal} replace state={estado} />;
}

/**
 * Exige sesión y además un rol/permiso. Si el rol no está autorizado redirige a
 * `/panel-principal` con una notificación de acceso denegado.
 * Incluye la verificación de `RutaPrivada`, así que puede usarse sola.
 */
export function RutaPorRol({
  children,
  roles,
  permiso,
  mensaje = 'Tu rol no tiene permiso para abrir esta sección.',
}: RutaPorRolProps) {
  const { estado, rol, empleado } = useAuth();

  if (estado !== 'autenticado' || !rol || !empleado) return <RutaPrivada>{children}</RutaPrivada>;
  if (!empleado.activo || !rolAutorizado(rol, roles, permiso)) return <RedirigirAccesoDenegado mensaje={mensaje} />;
  return <>{children ?? <Outlet />}</>;
}

/** Para `/recuperar-contrasena`: si ya hay sesión, envía a la ruta interceptada o al panel. */
export function RutaSoloInvitados({ children }: { children?: ReactNode }) {
  const { estado } = useAuth();
  const ubicacion = useLocation();
  if (estado === 'verificando') return <PantallaVerificandoSesion />;
  if (estado === 'autenticado') {
    const desde = (ubicacion.state as EstadoRutaInterceptada | null)?.desde;
    return <Navigate to={rutaDestinoSegura(desde)} replace />;
  }
  return <>{children ?? <Outlet />}</>;
}
