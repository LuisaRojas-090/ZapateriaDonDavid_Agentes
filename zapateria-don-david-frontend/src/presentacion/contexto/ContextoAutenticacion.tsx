/**
 * Contexto global de sesión (agente 04-autenticacion).
 *
 * - Guarda en memoria el empleado autenticado, su rol, su sucursal activa y el token de sesión.
 *   Nunca guarda la contraseña: las credenciales solo viajan al caso de uso `iniciarSesion`.
 * - Restaura la sesión vigente al cargar (`obtenerSesionActual`).
 * - Vigila la inactividad y cierra la sesión automáticamente con aviso previo.
 *
 * Debe montarse dentro de `<BrowserRouter>` y de `<ProveedorToast>`.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  REGLAS_NEGOCIO,
  tieneAccesoGlobal,
  tienePermiso,
  type Empleado,
  type Id,
  type Permiso,
  type RolUsuario,
  type Sesion,
  type Sucursal,
  type ValoresInicioSesion,
} from '@/dominio';
import { casosUso, sesionApi } from '@/infraestructura/contenedor';
import { ModalAvisoInactividad } from '@/presentacion/componentes/autenticacion/ModalAvisoInactividad';
import { RUTAS_AUTENTICACION, type MotivoCierreSesion } from '@/presentacion/rutas/rutasAutenticacion';
import { useMonitorInactividad } from './useMonitorInactividad';

export type EstadoSesion = 'verificando' | 'autenticado' | 'anonimo';

/** Sesión activa en la presentación: lo mínimo que necesitan las pantallas internas. */
export interface SesionActiva {
  token: string;
  empleado: Empleado;
  rol: RolUsuario;
  /** Sucursal con la que se opera. `null` solo para el Dueño = vista consolidada de todas las sucursales. */
  sucursalActivaId: Id | null;
  iniciadaEn: string;
}

export interface ValorContextoAutenticacion {
  estado: EstadoSesion;
  sesion: SesionActiva | null;
  /** Atajos de `sesion` (null si no hay sesión). */
  empleado: Empleado | null;
  rol: RolUsuario | null;
  sucursalActivaId: Id | null;
  /** Sucursales que el usuario puede ver (todas para el Dueño, activas para el resto). */
  sucursales: Sucursal[];
  /** Sucursal activa resuelta, o `null` en la vista consolidada del Dueño. */
  sucursalActiva: Sucursal | null;
  /** Valida con F01 e inicia sesión. Lanza `ErrorValidacion` o `ErrorAutenticacion`. */
  iniciarSesion: (valores: ValoresInicioSesion) => Promise<SesionActiva>;
  /** Cierra la sesión, limpia el estado sensible y redirige a `/iniciar-sesion`. */
  cerrarSesion: (motivo?: MotivoCierreSesion) => Promise<void>;
  /** Solo el Dueño puede cambiar de sucursal; `null` = todas las sucursales. */
  cambiarSucursalActiva: (sucursalId: Id | null) => void;
  /** Vuelve a leer las sucursales de la sesión (llamar tras crear, editar o activar/desactivar una sucursal). */
  recargarSucursales: () => Promise<void>;
  tienePermiso: (permiso: Permiso) => boolean;
  /** ¿Puede operar con datos de esta sucursal? */
  puedeOperarSucursal: (sucursalId: Id) => boolean;
}

const ContextoAutenticacion = createContext<ValorContextoAutenticacion | null>(null);

/** La elección de sucursal del Dueño sobrevive a recargar la pestaña (no es un dato sensible). */
const CLAVE_SUCURSAL_ACTIVA = 'zdd:sucursal-activa';

function leerSucursalGuardada(): Id | null {
  try {
    return sessionStorage.getItem(CLAVE_SUCURSAL_ACTIVA) || null;
  } catch {
    return null;
  }
}

function guardarSucursal(id: Id | null): void {
  try {
    if (id) sessionStorage.setItem(CLAVE_SUCURSAL_ACTIVA, id);
    else sessionStorage.removeItem(CLAVE_SUCURSAL_ACTIVA);
  } catch {
    // almacenamiento no disponible: la elección dura solo en memoria
  }
}

function aSesionActiva(sesion: Sesion, sucursalPreferida: Id | null): SesionActiva {
  const { empleado } = sesion;
  return {
    token: sesion.token,
    empleado,
    rol: empleado.rol,
    sucursalActivaId: tieneAccesoGlobal(empleado.rol) ? sucursalPreferida : empleado.sucursal_id,
    iniciadaEn: sesion.iniciada_en,
  };
}

export interface ProveedorAutenticacionProps {
  children: ReactNode;
  /** Minutos sin actividad antes del cierre automático. Por defecto 15 (`REGLAS_NEGOCIO`). */
  minutosInactividad?: number;
  /** Segundos de anticipación del aviso. Por defecto 60. */
  segundosAviso?: number;
}

export function ProveedorAutenticacion({
  children,
  minutosInactividad = REGLAS_NEGOCIO.MINUTOS_INACTIVIDAD,
  segundosAviso = REGLAS_NEGOCIO.SEGUNDOS_AVISO_INACTIVIDAD,
}: ProveedorAutenticacionProps) {
  const navegar = useNavigate();
  const [estado, setEstado] = useState<EstadoSesion>('verificando');
  const [sesion, setSesion] = useState<SesionActiva | null>(null);
  const [sucursales, setSucursales] = useState<Sucursal[]>([]);
  const cerrando = useRef(false);

  // Restaurar la sesión vigente al cargar la aplicación.
  useEffect(() => {
    let vigente = true;
    casosUso.autenticacion.obtenerSesionActual
      .ejecutar()
      .then((actual) => {
        if (!vigente) return;
        setSesion(actual ? aSesionActiva(actual, leerSucursalGuardada()) : null);
        setEstado(actual ? 'autenticado' : 'anonimo');
      })
      .catch(() => {
        if (!vigente) return;
        setSesion(null);
        setEstado('anonimo');
      });
    return () => {
      vigente = false;
    };
  }, []);

  // Cargar las sucursales visibles para el usuario autenticado.
  // `turnoSucursales` descarta respuestas tardías (cambio de usuario o recargas seguidas).
  const empleadoSesion = sesion?.empleado ?? null;
  const empleadoRef = useRef<Empleado | null>(empleadoSesion);
  empleadoRef.current = empleadoSesion;
  const turnoSucursales = useRef(0);

  const recargarSucursales = useCallback(async () => {
    const turno = ++turnoSucursales.current;
    const actor = empleadoRef.current;
    if (!actor) {
      setSucursales([]);
      return;
    }
    try {
      const lista = await casosUso.sucursales.listar.ejecutar(actor);
      if (turno === turnoSucursales.current) setSucursales(lista);
    } catch {
      if (turno === turnoSucursales.current) setSucursales([]);
    }
  }, []);

  const empleadoId = empleadoSesion?.id;
  useEffect(() => {
    void recargarSucursales();
    return () => {
      turnoSucursales.current++;
    };
    // Solo al cambiar de usuario, no al cambiar de sucursal activa.
  }, [empleadoId, recargarSucursales]);

  /** Borra todo lo sensible de memoria antes de navegar. */
  const limpiarEstado = useCallback(() => {
    turnoSucursales.current++;
    setSesion(null);
    setSucursales([]);
    setEstado('anonimo');
    guardarSucursal(null);
  }, []);

  const iniciarSesion = useCallback(async (valores: ValoresInicioSesion) => {
    const nueva = await casosUso.autenticacion.iniciarSesion.ejecutar(valores);
    const activa = aSesionActiva(nueva, null);
    guardarSucursal(null);
    setSesion(activa);
    setEstado('autenticado');
    return activa;
  }, []);

  const cerrarSesion = useCallback(
    async (motivo: MotivoCierreSesion = 'cierre-manual') => {
      if (cerrando.current) return;
      cerrando.current = true;
      try {
        await casosUso.autenticacion.cerrarSesion.ejecutar();
      } catch {
        // Aunque el servidor no responda, la sesión local se elimina igualmente.
      } finally {
        limpiarEstado();
        cerrando.current = false;
        const consulta = motivo === 'cierre-manual' ? '' : `?motivo=${motivo}`;
        navegar(`${RUTAS_AUTENTICACION.iniciarSesion}${consulta}`, { replace: true });
      }
    },
    [limpiarEstado, navegar],
  );

  const cambiarSucursalActiva = useCallback((sucursalId: Id | null) => {
    setSesion((actual) => {
      if (!actual || !tieneAccesoGlobal(actual.rol)) return actual;
      guardarSucursal(sucursalId);
      return { ...actual, sucursalActivaId: sucursalId };
    });
  }, []);

  // La API recibe la sucursal activa en `X-Sucursal-Activa`. Se fija durante el render (es idempotente)
  // para que las primeras peticiones de las pantallas hijas ya la lleven.
  sesionApi.establecerSucursalActiva(sesion?.sucursalActivaId ?? null);

  // 401 del servidor (sesión caducada o revocada): limpiar y volver a /iniciar-sesion.
  const estadoRef = useRef(estado);
  estadoRef.current = estado;
  useEffect(
    () =>
      sesionApi.alExpirarSesion(() => {
        if (estadoRef.current === 'autenticado') void cerrarSesion('sesion-expirada');
      }),
    [cerrarSesion],
  );

  const monitor = useMonitorInactividad({
    activo: estado === 'autenticado',
    limiteMs: minutosInactividad * 60_000,
    avisoMs: segundosAviso * 1000,
    alExpirar: () => void cerrarSesion('inactividad'),
  });

  const valor = useMemo<ValorContextoAutenticacion>(() => {
    const rol = sesion?.rol ?? null;
    return {
      estado,
      sesion,
      empleado: sesion?.empleado ?? null,
      rol,
      sucursalActivaId: sesion?.sucursalActivaId ?? null,
      sucursales,
      sucursalActiva: sucursales.find((s) => s.id === sesion?.sucursalActivaId) ?? null,
      iniciarSesion,
      cerrarSesion,
      cambiarSucursalActiva,
      recargarSucursales,
      tienePermiso: (permiso) => (sesion ? sesion.empleado.activo && tienePermiso(sesion.rol, permiso) : false),
      puedeOperarSucursal: (sucursalId) =>
        sesion ? tieneAccesoGlobal(sesion.rol) || sesion.empleado.sucursal_id === sucursalId : false,
    };
  }, [estado, sesion, sucursales, iniciarSesion, cerrarSesion, cambiarSucursalActiva, recargarSucursales]);

  return (
    <ContextoAutenticacion.Provider value={valor}>
      {children}
      <ModalAvisoInactividad
        abierto={estado === 'autenticado' && monitor.mostrandoAviso}
        segundosRestantes={monitor.segundosRestantes}
        alContinuar={monitor.continuar}
        alCerrarSesion={() => void cerrarSesion('cierre-manual')}
      />
    </ContextoAutenticacion.Provider>
  );
}

/** Alias con el nombre del contrato del agente 04. */
export const AuthProvider = ProveedorAutenticacion;

/** Acceso al contexto de sesión desde cualquier pantalla interna. */
export function useAuth(): ValorContextoAutenticacion {
  const valor = useContext(ContextoAutenticacion);
  if (!valor) throw new Error('useAuth debe usarse dentro de <ProveedorAutenticacion>.');
  return valor;
}

/** Igual que `useAuth`, pero garantiza que hay sesión (usar solo bajo `RutaPrivada`). */
export function useSesionActiva(): ValorContextoAutenticacion & { sesion: SesionActiva; empleado: Empleado; rol: RolUsuario } {
  const valor = useAuth();
  if (!valor.sesion || !valor.empleado || !valor.rol) {
    throw new Error('useSesionActiva requiere una sesión activa (envuelve la pantalla en <RutaPrivada>).');
  }
  return valor as ValorContextoAutenticacion & { sesion: SesionActiva; empleado: Empleado; rol: RolUsuario };
}
