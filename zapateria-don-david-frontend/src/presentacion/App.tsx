import { BrowserRouter } from 'react-router-dom';
import { ProveedorToast } from './componentes/ui';
import { ProveedorAutenticacion } from './contexto/ContextoAutenticacion';
import { AppRouter } from './rutas/AppRouter';

/**
 * Raíz de la presentación. `ProveedorAutenticacion` va dentro de `BrowserRouter` (usa `useNavigate`)
 * y el árbol de rutas, layouts y guardianes vive en `rutas/AppRouter.tsx` (agente 10-navegacion).
 */
export function App() {
  return (
    <ProveedorToast>
      <BrowserRouter>
        <ProveedorAutenticacion>
          <AppRouter />
        </ProveedorAutenticacion>
      </BrowserRouter>
    </ProveedorToast>
  );
}
