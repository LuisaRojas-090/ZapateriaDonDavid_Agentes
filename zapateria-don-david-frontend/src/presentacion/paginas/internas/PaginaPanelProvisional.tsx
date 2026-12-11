import { Link } from 'react-router-dom';
import { ETIQUETAS_ROL, modulosVisibles, tieneAccesoGlobal } from '@/dominio';
import { LogotipoDonDavid } from '@/presentacion/componentes/autenticacion/MarcoAutenticacion';
import { Badge, Boton, Selector, Tarjeta } from '@/presentacion/componentes/ui';
import { useSesionActiva } from '@/presentacion/contexto/ContextoAutenticacion';
import { FiltroPermiso, SoloConCostos } from '@/presentacion/rutas/FiltroPermiso';
import { RUTAS_AUTENTICACION } from '@/presentacion/rutas/rutasAutenticacion';

const TODAS = '__todas__';

/**
 * Destino provisional de `/panel-principal` para verificar la sesión por rol.
 * Lo reemplaza `PaginaPanelPrincipal.tsx` (agente 05-dashboard) dentro del `AdminLayout` (agente 10).
 */
export function PaginaPanelProvisional() {
  const { empleado, rol, sucursales, sucursalActivaId, sucursalActiva, cambiarSucursalActiva, cerrarSesion } = useSesionActiva();

  return (
    <main className="mx-auto max-w-3xl space-y-6 p-4 sm:p-6">
      <div className="flex items-center justify-between gap-4">
        <LogotipoDonDavid />
        <Boton variante="secundario" iconoInicio="logout" onClick={() => cerrarSesion()}>
          Cerrar sesión
        </Boton>
      </div>

      <Tarjeta titulo={empleado.nombre_completo} subtitulo={empleado.correo} icono="account_circle">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tono="primario">{ETIQUETAS_ROL[rol]}</Badge>
          <Badge tono="neutro">{sucursalActiva?.nombre ?? (sucursalActivaId ? sucursalActivaId : 'Todas las sucursales')}</Badge>
        </div>
        {tieneAccesoGlobal(rol) && (
          <Selector
            className="mt-4"
            etiqueta="Sucursal activa"
            valor={sucursalActivaId ?? TODAS}
            onCambio={(v) => cambiarSucursalActiva(!v || v === TODAS ? null : v)}
            opciones={[{ valor: TODAS, etiqueta: 'Todas las sucursales' }, ...sucursales.map((s) => ({ valor: s.id, etiqueta: s.nombre }))]}
          />
        )}
      </Tarjeta>

      <Tarjeta titulo="Módulos habilitados para tu rol" subtitulo="Vista provisional hasta integrar el panel principal.">
        <ul className="grid gap-2 sm:grid-cols-2">
          {modulosVisibles(rol).map((m) => (
            <li key={m.clave} className="rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700">
              {m.etiqueta}
            </li>
          ))}
        </ul>
        <FiltroPermiso permiso="empleados.gestionar" roles={['DUENO']}>
          <Link to={RUTAS_AUTENTICACION.registroPersonal} className="mt-4 inline-block text-sm font-semibold text-brand-primary-700 hover:underline">
            Registrar personal →
          </Link>
        </FiltroPermiso>
        <SoloConCostos alternativa={<p className="mt-4 text-xs text-slate-500">Los costos de compra no están disponibles para tu rol.</p>}>
          <p className="mt-4 text-xs text-slate-500">Tu rol puede consultar costos de adquisición y márgenes.</p>
        </SoloConCostos>
      </Tarjeta>
    </main>
  );
}
