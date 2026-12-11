import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { ProveedorToast } from './componentes/ui';
import { PaginaInicioProvisional } from './paginas/PaginaInicioProvisional';

/**
 * Raíz provisional de la presentación. El agente 10-navegacion la reemplaza por
 * `rutas/AppRouter.tsx` con `PublicLayout` y `AdminLayout`.
 */
export function App() {
  return (
    <ProveedorToast>
      <BrowserRouter>
        <Routes>
          <Route path="*" element={<PaginaInicioProvisional />} />
        </Routes>
      </BrowserRouter>
    </ProveedorToast>
  );
}
