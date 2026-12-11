/**
 * Árbol de rutas de Zapatería Don David (agente 10-navegacion).
 *
 * - `PublicLayout`: portal de clientes (catálogo, detalle, consulta de apartado, sucursales).
 * - `AdminLayout`: sistema interno con menú lateral fijo (lg+), cajón móvil con `backdrop-blur`,
 *   barra inferior de accesos rápidos y `Topbar` (sucursal activa, conexión, usuario, cierre de sesión).
 * - El menú se construye con `modulosVisibles(rol)` y cada ruta privada se protege con `RutaPorRol`
 *   usando EL MISMO permiso de `MODULOS_SISTEMA`: nunca se muestra un enlace que lleve a «acceso denegado».
 * - Todas las páginas se cargan con `React.lazy` (un fragmento por pantalla).
 * - `/` → `/catalogo`; rutas inexistentes → `PaginaNoEncontrada` dentro del layout que corresponda a la sesión.
 */
import { Component, Suspense, lazy, useCallback, useEffect, useMemo, useState, useSyncExternalStore, type ComponentType, type ReactNode } from 'react';
import { Link, NavLink, Navigate, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import {
  ETIQUETAS_ROL,
  MODULOS_SISTEMA,
  modulosVisibles,
  tieneAccesoGlobal,
  type ModuloSistema,
  type Permiso,
  type RolUsuario,
} from '@/dominio';
import { casosUso, servicioSincronizacion } from '@/infraestructura/contenedor';
import {
  BarraNavegacionInferior,
  Boton,
  Cajon,
  ElementoNavegacion,
  EstadoError,
  Icono,
  IndicadorConexion,
  Selector,
  Spinner,
  cx,
  useToast,
} from '@/presentacion/componentes/ui';
import { useAuth, useSesionActiva } from '@/presentacion/contexto/ContextoAutenticacion';
import { RutaPorRol, RutaPrivada, RutaSoloInvitados } from './RutaPrivada';
import { RUTAS_AUTENTICACION } from './rutasAutenticacion';

// ===========================================================================
// Carga diferida de pantallas (las páginas usan exportaciones con nombre)
// ===========================================================================

/** `React.lazy` sobre una exportación con nombre; expone `precargar` para descargar el fragmento por adelantado. */
function perezosa<M extends Record<string, unknown>, K extends keyof M>(cargar: () => Promise<M>, nombre: K) {
  return Object.assign(
    lazy(async () => ({ default: (await cargar())[nombre] as ComponentType })),
    { precargar: () => cargar().then(() => undefined) },
  );
}

const PaginaCatalogoPublico = perezosa(() => import('../paginas/publicas/PaginaCatalogoPublico'), 'PaginaCatalogoPublico');
const PaginaDetalleProductoPublico = perezosa(() => import('../paginas/publicas/PaginaDetalleProductoPublico'), 'PaginaDetalleProductoPublico');
const PaginaConsultaApartadoPublico = perezosa(() => import('../paginas/publicas/PaginaConsultaApartadoPublico'), 'PaginaConsultaApartadoPublico');
const PaginaDirectorioSucursalesPublico = perezosa(
  () => import('../paginas/publicas/PaginaDirectorioSucursalesPublico'),
  'PaginaDirectorioSucursalesPublico',
);
const PaginaIniciarSesion = perezosa(() => import('../paginas/publicas/PaginaIniciarSesion'), 'PaginaIniciarSesion');
const PaginaRecuperarContrasena = perezosa(() => import('../paginas/publicas/PaginaRecuperarContrasena'), 'PaginaRecuperarContrasena');

const PaginaPanelPrincipal = perezosa(() => import('../paginas/internas/PaginaPanelPrincipal'), 'PaginaPanelPrincipal');
const PaginaPuntoVenta = perezosa(() => import('../paginas/internas/PaginaPuntoVenta'), 'PaginaPuntoVenta');
const PaginaGestionApartados = perezosa(() => import('../paginas/internas/PaginaGestionApartados'), 'PaginaGestionApartados');
const PaginaInventarioPrecios = perezosa(() => import('../paginas/internas/PaginaInventarioPrecios'), 'PaginaInventarioPrecios');
const PaginaMovimientosAlmacen = perezosa(() => import('../paginas/internas/PaginaMovimientosAlmacen'), 'PaginaMovimientosAlmacen');
const PaginaTraspasosSucursales = perezosa(() => import('../paginas/internas/PaginaTraspasosSucursales'), 'PaginaTraspasosSucursales');
const PaginaDirectorioClientes = perezosa(() => import('../paginas/internas/PaginaDirectorioClientes'), 'PaginaDirectorioClientes');
const PaginaCajaInformes = perezosa(() => import('../paginas/internas/PaginaCajaInformes'), 'PaginaCajaInformes');
const PaginaGestionEmpleados = perezosa(() => import('../paginas/internas/PaginaGestionEmpleados'), 'PaginaGestionEmpleados');
const PaginaGestionSucursales = perezosa(() => import('../paginas/internas/PaginaGestionSucursales'), 'PaginaGestionSucursales');
const PaginaRegistroPersonal = perezosa(() => import('../paginas/internas/PaginaRegistroPersonal'), 'PaginaRegistroPersonal');

/**
 * Las sucursales tienen conexión intermitente (sección 2.3 del PDF): al entrar al sistema se descargan
 * en segundo plano las pantallas internas que el rol puede abrir, para que sigan disponibles sin red.
 */
function precargarPantallas(paginas: { precargar: () => Promise<void> }[]) {
  const ejecutar = () => {
    for (const p of paginas) void p.precargar().catch(() => undefined);
  };
  const ventana = window as Window & { requestIdleCallback?: (cb: () => void) => number };
  if (ventana.requestIdleCallback) ventana.requestIdleCallback(ejecutar);
  else window.setTimeout(ejecutar, 1500);
}

/** Si un fragmento no se puede descargar (p. ej. sin red), muestra un aviso con reintento en lugar de dejar la pantalla en blanco. */
class LimiteErrorCarga extends Component<{ children: ReactNode }, { fallo: boolean }> {
  state = { fallo: false };

  static getDerivedStateFromError() {
    return { fallo: true };
  }

  render() {
    if (!this.state.fallo) return this.props.children;
    return (
      <div className="mx-auto max-w-lg px-4 py-16">
        <EstadoError
          titulo="No se pudo abrir esta pantalla"
          mensaje="Parece que la conexión se interrumpió mientras se descargaba. Verifica la red e inténtalo de nuevo."
          alReintentar={() => window.location.reload()}
        />
      </div>
    );
  }
}

// ===========================================================================
// Configuración de navegación (presentación de los módulos del dominio)
// ===========================================================================

type ClaveModulo = ModuloSistema['clave'];

/** Pantalla, icono, grupo y mensaje de acceso denegado de cada módulo. */
type PaginaPerezosa = ReturnType<typeof perezosa>;

const PRESENTACION_MODULO: Record<ClaveModulo, { icono: string; grupo: GrupoMenu; pagina: PaginaPerezosa; denegado: string; roles?: readonly RolUsuario[] }> = {
  panel: { icono: 'dashboard', grupo: 'General', pagina: PaginaPanelPrincipal, denegado: 'Tu cuenta no tiene acceso al panel.' },
  'punto-venta': { icono: 'point_of_sale', grupo: 'Ventas', pagina: PaginaPuntoVenta, denegado: 'Tu rol no puede registrar ventas.' },
  apartados: { icono: 'bookmark', grupo: 'Ventas', pagina: PaginaGestionApartados, denegado: 'Tu rol no tiene acceso a los apartados.' },
  clientes: { icono: 'contacts', grupo: 'Ventas', pagina: PaginaDirectorioClientes, denegado: 'Tu rol no tiene acceso al directorio de clientes.' },
  inventario: { icono: 'inventory_2', grupo: 'Inventario', pagina: PaginaInventarioPrecios, denegado: 'Tu rol no tiene acceso al inventario.' },
  movimientos: { icono: 'swap_vert', grupo: 'Inventario', pagina: PaginaMovimientosAlmacen, denegado: 'Tu rol no registra movimientos de almacén.' },
  traspasos: { icono: 'local_shipping', grupo: 'Inventario', pagina: PaginaTraspasosSucursales, denegado: 'Tu rol no tiene acceso a los traspasos.' },
  caja: { icono: 'request_quote', grupo: 'Administración', pagina: PaginaCajaInformes, denegado: 'Solo el Dueño y los Gerentes acceden a caja e informes.' },
  empleados: { icono: 'badge', grupo: 'Administración', pagina: PaginaGestionEmpleados, denegado: 'Solo el Dueño administra al personal.' },
  sucursales: { icono: 'storefront', grupo: 'Administración', pagina: PaginaGestionSucursales, denegado: 'Solo el Dueño y los Gerentes administran sucursales.' },
  'registro-personal': {
    icono: 'person_add',
    grupo: 'Administración',
    pagina: PaginaRegistroPersonal,
    denegado: 'Solo el Dueño puede registrar personal.',
    roles: ['DUENO'],
  },
};

type GrupoMenu = 'General' | 'Ventas' | 'Inventario' | 'Administración';
const ORDEN_GRUPOS: GrupoMenu[] = ['General', 'Ventas', 'Inventario', 'Administración'];

/** Las 4 operaciones principales de cada rol para la barra inferior móvil. */
const ACCESOS_RAPIDOS: Record<RolUsuario, ClaveModulo[]> = {
  DUENO: ['panel', 'punto-venta', 'inventario', 'caja'],
  GERENTE: ['punto-venta', 'apartados', 'inventario', 'traspasos'],
  VENDEDOR: ['punto-venta', 'apartados', 'inventario', 'clientes'],
  ALMACENISTA: ['inventario', 'movimientos', 'traspasos', 'panel'],
};

const ETIQUETA_CORTA: Partial<Record<ClaveModulo, string>> = {
  panel: 'Panel',
  'punto-venta': 'Vender',
  apartados: 'Apartados',
  clientes: 'Clientes',
  inventario: 'Inventario',
  movimientos: 'Movimientos',
  traspasos: 'Traspasos',
  caja: 'Caja',
};

const RUTAS_PUBLICAS = [
  { ruta: '/catalogo', etiqueta: 'Catálogo de Calzado', icono: 'steps' },
  { ruta: '/consulta-apartado', etiqueta: 'Consultar mi Apartado', icono: 'bookmark' },
  { ruta: '/sucursales-horarios', etiqueta: 'Sucursales y Horarios', icono: 'storefront' },
] as const;

// ===========================================================================
// Router
// ===========================================================================

export function AppRouter() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/catalogo" replace />} />

      {/* Portal público */}
      <Route element={<PublicLayout />}>
        <Route path="/catalogo" element={<PaginaCatalogoPublico />} />
        <Route path="/catalogo/producto/:id" element={<PaginaDetalleProductoPublico />} />
        <Route path="/consulta-apartado" element={<PaginaConsultaApartadoPublico />} />
        <Route path="/sucursales-horarios" element={<PaginaDirectorioSucursalesPublico />} />
      </Route>

      {/* Acceso (marco propio de autenticación) */}
      <Route
        path={RUTAS_AUTENTICACION.iniciarSesion}
        element={
          <CargaDiferida pantallaCompleta>
            <PaginaIniciarSesion />
          </CargaDiferida>
        }
      />
      <Route
        path={RUTAS_AUTENTICACION.recuperarContrasena}
        element={
          <RutaSoloInvitados>
            <CargaDiferida pantallaCompleta>
              <PaginaRecuperarContrasena />
            </CargaDiferida>
          </RutaSoloInvitados>
        }
      />

      {/* Sistema interno: cada ruta exige el mismo permiso que su entrada de menú */}
      <Route
        element={
          <RutaPrivada>
            <AdminLayout />
          </RutaPrivada>
        }
      >
        {MODULOS_SISTEMA.map((m) => {
          const p = PRESENTACION_MODULO[m.clave];
          const Pagina = p.pagina;
          return (
            <Route
              key={m.clave}
              path={m.ruta}
              element={
                <RutaPorRol permiso={m.permiso as Permiso} roles={p.roles} mensaje={p.denegado}>
                  <Pagina />
                </RutaPorRol>
              }
            />
          );
        })}
      </Route>

      <Route path="*" element={<NoEncontradaSegunSesion />} />
    </Routes>
  );
}

/** `Suspense` con indicador mientras llega el fragmento de la pantalla. */
function CargaDiferida({ children, pantallaCompleta = false }: { children: ReactNode; pantallaCompleta?: boolean }) {
  // La clave por ruta reinicia el límite de error al navegar a otra pantalla.
  const { pathname } = useLocation();
  return (
    <LimiteErrorCarga key={pathname}>
      <Suspense
        fallback={
          <div className={cx('flex items-center justify-center', pantallaCompleta ? 'min-h-screen bg-slate-50' : 'min-h-[50vh]')} role="status">
            <div className="flex flex-col items-center gap-3 text-slate-500">
              <Spinner tamano="lg" className="text-brand-primary-600" />
              <p className="text-sm">Cargando…</p>
            </div>
          </div>
        }
      >
        {children}
      </Suspense>
    </LimiteErrorCarga>
  );
}

/** El 404 se integra al layout administrativo si hay sesión y al público si no. */
function NoEncontradaSegunSesion() {
  const { estado } = useAuth();
  if (estado === 'verificando') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50" role="status">
        <Spinner tamano="lg" className="text-brand-primary-600" />
      </div>
    );
  }
  if (estado === 'autenticado') {
    return (
      <AdminLayout>
        <PaginaNoEncontrada privada />
      </AdminLayout>
    );
  }
  return (
    <PublicLayout>
      <PaginaNoEncontrada privada={false} />
    </PublicLayout>
  );
}

// ===========================================================================
// Página no encontrada
// ===========================================================================

export function PaginaNoEncontrada({ privada }: { privada: boolean }) {
  const ubicacion = useLocation();
  const destino = privada ? RUTAS_AUTENTICACION.panelPrincipal : '/catalogo';
  return (
    <section className="mx-auto flex min-h-[60vh] max-w-lg flex-col items-center justify-center px-4 py-16 text-center">
      <span className="flex h-16 w-16 items-center justify-center rounded-full bg-brand-primary-50 text-brand-primary-700">
        <Icono nombre="explore_off" tamano="lg" />
      </span>
      <p className="mt-4 text-sm font-semibold uppercase tracking-wider text-brand-accent-700">Error 404</p>
      <h1 className="mt-1 text-2xl font-bold text-slate-900">No encontramos esta página</h1>
      <p className="mt-2 text-slate-600">
        La dirección <code className="break-all rounded bg-slate-100 px-1.5 py-0.5 text-sm">{ubicacion.pathname}</code> no existe o cambió de lugar.
      </p>
      <Link
        to={destino}
        replace
        className="mt-6 inline-flex h-11 items-center gap-2 rounded-lg bg-brand-primary-700 px-5 font-semibold text-white shadow-sm transition-colors hover:bg-brand-primary-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary-500 focus-visible:ring-offset-2"
      >
        <Icono nombre={privada ? 'dashboard' : 'steps'} tamano="sm" />
        {privada ? 'Volver al Panel Principal' : 'Ir al Catálogo de Calzado'}
      </Link>
    </section>
  );
}

// ===========================================================================
// Layout público
// ===========================================================================

function Marca({ claro = false }: { claro?: boolean }) {
  return (
    <span className="flex items-center gap-2">
      <span className={cx('flex h-9 w-9 items-center justify-center rounded-lg', claro ? 'bg-white/10 text-brand-accent-200' : 'bg-brand-primary-700 text-white')}>
        <Icono nombre="steps" />
      </span>
      <span className={cx('text-base font-bold leading-tight', claro ? 'text-white' : 'text-slate-900')}>
        Zapatería
        <span className={cx('block text-xs font-semibold uppercase tracking-wider', claro ? 'text-brand-accent-200' : 'text-brand-accent-700')}>Don David</span>
      </span>
    </span>
  );
}

export function PublicLayout({ children }: { children?: ReactNode }) {
  const [menuAbierto, setMenuAbierto] = useState(false);
  const ubicacion = useLocation();
  useEffect(() => setMenuAbierto(false), [ubicacion.pathname]);

  const claseEnlace = ({ isActive }: { isActive: boolean }) =>
    cx(
      'rounded-lg px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary-500',
      isActive ? 'bg-brand-primary-50 text-brand-primary-700' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
    );

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm print:hidden" data-no-imprimir>
        <div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link to="/catalogo" aria-label="Zapatería Don David, ir al catálogo" className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary-500">
            <Marca />
          </Link>
          <nav aria-label="Portal de clientes" className="hidden items-center gap-1 md:flex">
            {RUTAS_PUBLICAS.map((r) => (
              <NavLink key={r.ruta} to={r.ruta} end={r.ruta !== '/catalogo'} className={claseEnlace}>
                {r.etiqueta}
              </NavLink>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            <Link
              to={RUTAS_AUTENTICACION.iniciarSesion}
              className="hidden h-9 items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary-500 sm:inline-flex"
            >
              <Icono nombre="login" tamano="sm" />
              Acceso al Sistema
            </Link>
            <Boton variante="fantasma" soloIcono="menu" aria-label="Abrir menú" className="md:hidden" onClick={() => setMenuAbierto(true)} />
          </div>
        </div>
      </header>

      <Cajon abierto={menuAbierto} alCerrar={() => setMenuAbierto(false)} titulo="Zapatería Don David" lado="derecha">
        <nav aria-label="Portal de clientes" className="space-y-1 p-3">
          {RUTAS_PUBLICAS.map((r) => (
            <ElementoNavegacion
              key={r.ruta}
              icono={r.icono}
              etiqueta={r.etiqueta}
              oscuro={false}
              activo={r.ruta === '/catalogo' ? ubicacion.pathname.startsWith('/catalogo') : ubicacion.pathname === r.ruta}
              como={({ className, children, ...resto }) => (
                <Link to={r.ruta} className={className} {...resto}>
                  {children}
                </Link>
              )}
            />
          ))}
          <div className="my-2 border-t border-slate-200" />
          <ElementoNavegacion
            icono="login"
            etiqueta="Acceso al Sistema"
            oscuro={false}
            como={({ className, children }) => (
              <Link to={RUTAS_AUTENTICACION.iniciarSesion} className={className}>
                {children}
              </Link>
            )}
          />
        </nav>
      </Cajon>

      <main className="flex-1">
        <CargaDiferida>{children ?? <Outlet />}</CargaDiferida>
      </main>

      <footer className="border-t border-slate-200 bg-white print:hidden" data-no-imprimir>
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-2 px-4 py-6 text-sm text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>© {new Date().getFullYear()} Zapatería Don David. Compras y pagos únicamente en tienda.</p>
          <Link to="/sucursales-horarios" className="font-medium text-brand-primary-700 hover:underline">
            Encuentra tu sucursal
          </Link>
        </div>
      </footer>
    </div>
  );
}

// ===========================================================================
// Layout administrativo
// ===========================================================================

/** Traspasos pendientes visibles para el usuario (insignia del menú). */
function useTraspasosPendientes(): number {
  const { empleado, sucursalActivaId, tienePermiso, rol } = useSesionActiva();
  const ubicacion = useLocation();
  const [total, setTotal] = useState(0);
  const puedeVer = tienePermiso('traspasos.ver');

  useEffect(() => {
    if (!puedeVer) {
      setTotal(0);
      return;
    }
    let vigente = true;
    const consultar = () =>
      casosUso.traspasos.listar
        .ejecutar(empleado, { estado: 'PENDIENTE', sucursal_id: tieneAccesoGlobal(rol) ? sucursalActivaId : empleado.sucursal_id })
        .then((lista) => vigente && setTotal(lista.length))
        .catch(() => undefined);
    void consultar();
    const intervalo = window.setInterval(consultar, 60_000);
    return () => {
      vigente = false;
      window.clearInterval(intervalo);
    };
    // Se recalcula al navegar (p. ej. después de autorizar en la propia pantalla de traspasos).
  }, [empleado, rol, sucursalActivaId, puedeVer, ubicacion.pathname]);

  return total;
}

/**
 * Estado de red y cola offline para el `IndicadorConexion`: lo publica el `OfflineSyncService`
 * del contenedor, que además sincroniza solo al volver la red. Aquí se notifican los resultados.
 */
function useEstadoConexion() {
  const toast = useToast();
  const estado = useSyncExternalStore(servicioSincronizacion.suscribir, servicioSincronizacion.obtenerEstado, servicioSincronizacion.obtenerEstado);

  // Vigilancia activa mientras el layout interno está montado (hay sesión).
  useEffect(() => servicioSincronizacion.iniciar(), []);

  // Resultado de cada envío de la cola, incluidos los conflictos de inventario.
  useEffect(
    () =>
      servicioSincronizacion.alSincronizar(({ origen, resultado, error }) => {
        if (error) {
          if (origen === 'manual') toast.error('No se pudo sincronizar', 'Intenta de nuevo en unos minutos.');
          return;
        }
        if (!resultado) return;
        if (resultado.con_conflicto > 0) {
          toast.advertencia(
            'Operaciones con conflicto',
            `${resultado.con_conflicto} operación(es) fueron rechazadas por el servidor (p. ej. stock insuficiente) y requieren revisión.`,
          );
        } else if (resultado.interrumpida) {
          toast.advertencia('Sincronización interrumpida', `Se enviaron ${resultado.sincronizadas}; quedan ${resultado.pendientes} en cola.`);
        } else if (resultado.sincronizadas > 0) {
          toast.exito('Sincronización completa', `${resultado.sincronizadas} operación(es) guardadas sin conexión ya están en el servidor.`);
        }
      }),
    [toast],
  );

  const sincronizar = useCallback(async () => {
    if (estado.sincronizando) return;
    if (!estado.en_linea) {
      toast.advertencia('Sin conexión', 'Las operaciones se enviarán automáticamente cuando vuelva la red.');
      return;
    }
    if (estado.pendientes - estado.con_conflicto <= 0) {
      if (estado.con_conflicto > 0) toast.advertencia('Operaciones con conflicto', `${estado.con_conflicto} operación(es) requieren revisión.`);
      else toast.info('Todo sincronizado', 'No hay operaciones pendientes.');
      return;
    }
    await servicioSincronizacion.sincronizar('manual').catch(() => undefined);
  }, [estado, toast]);

  return { enLinea: estado.en_linea, pendientes: estado.pendientes, sincronizando: estado.sincronizando, sincronizar };
}

function MenuModulos({ modulos, insignias, oscuro = true }: { modulos: ModuloSistema[]; insignias: Partial<Record<ClaveModulo, number>>; oscuro?: boolean }) {
  return (
    <nav aria-label="Módulos del sistema" className="space-y-5 px-3 py-4">
      {ORDEN_GRUPOS.map((grupo) => {
        const delGrupo = modulos.filter((m) => PRESENTACION_MODULO[m.clave].grupo === grupo);
        if (delGrupo.length === 0) return null;
        return (
          <div key={grupo}>
            <p className={cx('mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider', oscuro ? 'text-brand-primary-300' : 'text-slate-400')}>{grupo}</p>
            <ul className="space-y-0.5">
              {delGrupo.map((m) => (
                <li key={m.clave}>
                  <ElementoMenu modulo={m} insignia={insignias[m.clave]} oscuro={oscuro} />
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}

function ElementoMenu({ modulo, insignia, oscuro }: { modulo: ModuloSistema; insignia?: number; oscuro: boolean }) {
  const ubicacion = useLocation();
  const activo = ubicacion.pathname === modulo.ruta || ubicacion.pathname.startsWith(`${modulo.ruta}/`);
  return (
    <ElementoNavegacion
      icono={PRESENTACION_MODULO[modulo.clave].icono}
      etiqueta={modulo.etiqueta}
      activo={activo}
      insignia={insignia}
      oscuro={oscuro}
      como={({ className, children, ...resto }) => (
        <Link to={modulo.ruta} className={className} {...resto}>
          {children}
        </Link>
      )}
    />
  );
}

export function AdminLayout({ children }: { children?: ReactNode }) {
  const { rol } = useSesionActiva();
  const ubicacion = useLocation();
  const navegar = useNavigate();
  const [cajonAbierto, setCajonAbierto] = useState(false);
  const modulos = useMemo(() => modulosVisibles(rol), [rol]);
  const traspasosPendientes = useTraspasosPendientes();
  const insignias: Partial<Record<ClaveModulo, number>> = { traspasos: traspasosPendientes };

  useEffect(() => setCajonAbierto(false), [ubicacion.pathname]);

  // Descarga anticipada de las pantallas del rol (operación sin red en sucursal).
  useEffect(() => {
    precargarPantallas(modulos.map((m) => PRESENTACION_MODULO[m.clave].pagina));
  }, [modulos]);

  const rapidos = ACCESOS_RAPIDOS[rol]
    .map((clave) => modulos.find((m) => m.clave === clave))
    .filter((m): m is ModuloSistema => m !== undefined)
    .map((m) => ({
      clave: m.clave,
      icono: PRESENTACION_MODULO[m.clave].icono,
      etiqueta: ETIQUETA_CORTA[m.clave] ?? m.etiqueta,
      activo: ubicacion.pathname === m.ruta,
      insignia: insignias[m.clave],
      alPulsar: () => navegar(m.ruta),
    }));

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Menú lateral fijo (escritorio) */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col bg-brand-primary-700 text-white lg:flex print:hidden" data-no-imprimir>
        <div className="flex h-16 shrink-0 items-center border-b border-white/10 px-5">
          <Link to={RUTAS_AUTENTICACION.panelPrincipal} className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">
            <Marca claro />
          </Link>
        </div>
        <div className="flex-1 overflow-y-auto">
          <MenuModulos modulos={modulos} insignias={insignias} />
        </div>
        <div className="border-t border-white/10 p-3">
          <Link to="/catalogo" className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-brand-primary-200 hover:bg-white/5 hover:text-white">
            <Icono nombre="open_in_new" tamano="sm" />
            Ver catálogo público
          </Link>
        </div>
      </aside>

      {/* Cajón móvil */}
      <Cajon abierto={cajonAbierto} alCerrar={() => setCajonAbierto(false)} titulo="Zapatería Don David" oscuro>
        <MenuModulos modulos={modulos} insignias={insignias} />
      </Cajon>

      <div className="flex min-h-screen flex-col lg:pl-64">
        <Topbar alAbrirMenu={() => setCajonAbierto(true)} />
        <main className="flex-1 pb-20 lg:pb-0">
          <CargaDiferida>{children ?? <Outlet />}</CargaDiferida>
        </main>
      </div>

      {rapidos.length >= 3 && <BarraNavegacionInferior elementos={rapidos} />}
    </div>
  );
}

// ===========================================================================
// Barra superior
// ===========================================================================

const CONSOLIDADO = '__todas__';

export function Topbar({ alAbrirMenu }: { alAbrirMenu: () => void }) {
  const { empleado, rol, sucursales, sucursalActivaId, sucursalActiva, cambiarSucursalActiva, cerrarSesion } = useSesionActiva();
  const conexion = useEstadoConexion();
  const esGlobal = tieneAccesoGlobal(rol);
  const [cerrando, setCerrando] = useState(false);
  const nombreSucursal = sucursalActiva?.nombre ?? sucursales.find((s) => s.id === empleado.sucursal_id)?.nombre ?? 'Sin sucursal';

  async function salir() {
    setCerrando(true);
    try {
      await cerrarSesion('cierre-manual');
    } finally {
      setCerrando(false);
    }
  }

  return (
    <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur-sm print:hidden" data-no-imprimir>
      <div className="flex h-16 items-center gap-2 px-3 sm:gap-3 sm:px-6">
        <Boton variante="fantasma" soloIcono="menu" aria-label="Abrir menú" className="lg:hidden" onClick={alAbrirMenu} />

        <div className="min-w-0 flex-1">
          {esGlobal ? (
            <Selector
              className="max-w-[13rem] sm:max-w-xs"
              icono="storefront"
              valor={sucursalActivaId ?? CONSOLIDADO}
              onCambio={(v) => cambiarSucursalActiva(!v || v === CONSOLIDADO ? null : v)}
              opciones={[
                { valor: CONSOLIDADO, etiqueta: 'Todas las sucursales' },
                ...sucursales.map((s) => ({ valor: s.id, etiqueta: s.activa ? s.nombre : `${s.nombre} (inactiva)`, deshabilitada: !s.activa })),
              ]}
              reservarEspacioMensaje={false}
            />
          ) : (
            <p className="flex min-w-0 items-center gap-2 text-sm font-semibold text-slate-800">
              <Icono nombre="storefront" tamano="sm" className="shrink-0 text-brand-primary-600" />
              <span className="truncate">{nombreSucursal}</span>
            </p>
          )}
        </div>

        <IndicadorConexion
          enLinea={conexion.enLinea}
          pendientes={conexion.pendientes}
          sincronizando={conexion.sincronizando}
          alPulsar={conexion.sincronizar}
          compacto
        />

        <div className="hidden min-w-0 text-right md:block">
          <p className="truncate text-sm font-semibold text-slate-900">{empleado.nombre_completo}</p>
          <p className="text-xs text-slate-500">{ETIQUETAS_ROL[rol]}</p>
        </div>
        <Boton
          variante="fantasma"
          soloIcono="logout"
          aria-label="Cerrar sesión"
          title="Cerrar sesión"
          cargando={cerrando}
          onClick={salir}
          className="text-slate-600"
        />
      </div>
    </header>
  );
}
