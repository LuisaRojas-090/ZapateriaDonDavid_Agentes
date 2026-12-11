import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { ProveedorToast } from './componentes/ui';
import { ProveedorAutenticacion } from './contexto/ContextoAutenticacion';
import { PaginaInicioProvisional } from './paginas/PaginaInicioProvisional';
import { PaginaDirectorioClientes } from './paginas/internas/PaginaDirectorioClientes';
import { PaginaGestionEmpleados } from './paginas/internas/PaginaGestionEmpleados';
import { PaginaGestionSucursales } from './paginas/internas/PaginaGestionSucursales';
import { PaginaInventarioPrecios } from './paginas/internas/PaginaInventarioPrecios';
import { PaginaPanelPrincipal } from './paginas/internas/PaginaPanelPrincipal';
import { PaginaRegistroPersonal } from './paginas/internas/PaginaRegistroPersonal';
import { PaginaIniciarSesion } from './paginas/publicas/PaginaIniciarSesion';
import { PaginaRecuperarContrasena } from './paginas/publicas/PaginaRecuperarContrasena';
import { RutaPorRol, RutaPrivada, RutaSoloInvitados } from './rutas/RutaPrivada';
import { RUTAS_AUTENTICACION } from './rutas/rutasAutenticacion';

/**
 * Raíz provisional de la presentación. El agente 10-navegacion la reemplaza por
 * `rutas/AppRouter.tsx` con `PublicLayout` y `AdminLayout`, conservando
 * `ProveedorAutenticacion` dentro de `BrowserRouter` y los guardianes de ruta.
 */
export function App() {
  return (
    <ProveedorToast>
      <BrowserRouter>
        <ProveedorAutenticacion>
          <Routes>
            <Route path={RUTAS_AUTENTICACION.iniciarSesion} element={<PaginaIniciarSesion />} />
            <Route
              path={RUTAS_AUTENTICACION.recuperarContrasena}
              element={
                <RutaSoloInvitados>
                  <PaginaRecuperarContrasena />
                </RutaSoloInvitados>
              }
            />
            <Route element={<RutaPrivada />}>
              <Route path={RUTAS_AUTENTICACION.panelPrincipal} element={<PaginaPanelPrincipal />} />
              <Route
                path={RUTAS_AUTENTICACION.registroPersonal}
                element={
                  <RutaPorRol roles={['DUENO']} permiso="empleados.gestionar" mensaje="Solo el Dueño puede registrar personal.">
                    <PaginaRegistroPersonal />
                  </RutaPorRol>
                }
              />
              {/* Módulos maestros (agente 06-crud) */}
              <Route
                path="/gestion-sucursales"
                element={
                  <RutaPorRol roles={['DUENO', 'GERENTE']} permiso="sucursales.ver" mensaje="Solo el Dueño y los Gerentes consultan sucursales.">
                    <PaginaGestionSucursales />
                  </RutaPorRol>
                }
              />
              <Route
                path="/gestion-empleados"
                element={
                  <RutaPorRol permiso="empleados.gestionar" mensaje="Solo el Dueño administra al personal.">
                    <PaginaGestionEmpleados />
                  </RutaPorRol>
                }
              />
              <Route
                path="/directorio-clientes"
                element={
                  <RutaPorRol permiso="clientes.ver" mensaje="Tu rol no tiene acceso al directorio de clientes.">
                    <PaginaDirectorioClientes />
                  </RutaPorRol>
                }
              />
              <Route
                path="/inventario-precios"
                element={
                  <RutaPorRol permiso="inventario.ver">
                    <PaginaInventarioPrecios />
                  </RutaPorRol>
                }
              />
            </Route>
            <Route path="*" element={<PaginaInicioProvisional />} />
          </Routes>
        </ProveedorAutenticacion>
      </BrowserRouter>
    </ProveedorToast>
  );
}
