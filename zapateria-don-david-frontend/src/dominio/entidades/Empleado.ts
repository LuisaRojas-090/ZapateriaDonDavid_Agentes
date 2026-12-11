import { booleano, comoObjeto, fechaISO, soloDigitos, texto, textoONulo } from '../comun/normalizadores';
import type { FechaISO, Id } from '../comun/tipos';
import { normalizarRolUsuario, type RolUsuario } from './RolUsuario';

/** Empleado del sistema. Nunca contiene la contraseña ni su hash. */
export interface Empleado {
  id: Id;
  nombre_completo: string;
  correo: string;
  telefono: string;
  rol: RolUsuario;
  /** `null` solo para el Dueño (acceso a todas las sucursales). */
  sucursal_id: Id | null;
  activo: boolean;
  creado_en: FechaISO;
}

export type DatosEmpleado = Omit<Empleado, 'id' | 'creado_en'>;

/** Alta: la contraseña viaja solo hacia el repositorio, nunca se devuelve. */
export type NuevoEmpleado = DatosEmpleado & { contrasena: string };

export type CambiosEmpleado = Partial<DatosEmpleado> & { contrasena?: string };

export function normalizarEmpleado(crudo: unknown): Empleado {
  const o = comoObjeto(crudo, 'empleado');
  const rol = normalizarRolUsuario(o.rol);
  return {
    id: texto(o.id),
    nombre_completo: texto(o.nombre_completo),
    correo: texto(o.correo).toLowerCase(),
    telefono: soloDigitos(o.telefono),
    rol,
    sucursal_id: rol === 'DUENO' ? textoONulo(o.sucursal_id) : texto(o.sucursal_id),
    activo: booleano(o.activo, true),
    creado_en: fechaISO(o.creado_en),
  };
}

/** El "usuario" para iniciar sesión es la parte local del correo (`maria.lopez@...` → `maria.lopez`). */
export function usuarioDeCorreo(correo: string): string {
  return correo.split('@')[0]?.toLowerCase() ?? '';
}
