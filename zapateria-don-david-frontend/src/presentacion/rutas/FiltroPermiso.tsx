import type { ReactNode } from 'react';
import type { Permiso, RolUsuario } from '@/dominio';
import { useAuth } from '@/presentacion/contexto/ContextoAutenticacion';
import { rolAutorizado } from './RutaPrivada';

export interface FiltroPermisoProps {
  children: ReactNode;
  roles?: readonly RolUsuario[];
  permiso?: Permiso;
  /** Qué mostrar si no hay permiso (por defecto nada: el contenido no llega al DOM). */
  alternativa?: ReactNode;
}

/**
 * Muestra botones, columnas o secciones solo si el rol en sesión está autorizado.
 * Sin permiso el contenido **no se renderiza** (no basta con ocultarlo con CSS).
 *
 * ```tsx
 * <FiltroPermiso permiso="traspasos.resolver"><Boton>Autorizar</Boton></FiltroPermiso>
 * ```
 */
export function FiltroPermiso({ children, roles, permiso, alternativa = null }: FiltroPermisoProps) {
  const { rol, empleado } = useAuth();
  if (!rol || !empleado?.activo || !rolAutorizado(rol, roles, permiso)) return <>{alternativa}</>;
  return <>{children}</>;
}

/** Atajo para datos financieros: solo Dueño y Gerente ven `costo_adquisicion` y márgenes. */
export function SoloConCostos({ children, alternativa = null }: { children: ReactNode; alternativa?: ReactNode }) {
  return (
    <FiltroPermiso permiso="inventario.ver_costos" alternativa={alternativa}>
      {children}
    </FiltroPermiso>
  );
}
