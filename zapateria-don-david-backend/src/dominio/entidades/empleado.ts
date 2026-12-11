import {
  comoRegistro,
  leerBooleano,
  leerFecha,
  leerTexto,
  leerTextoOpcional,
} from '../comunes/normalizacion.js';
import { type RolUsuario, normalizarRolUsuario } from './rol_usuario.js';

/**
 * Empleado interno. Nunca incluye `password_hash`: las credenciales solo existen en el
 * tipo `EmpleadoConCredenciales` del puerto `RepositorioAuth`.
 */
export interface Empleado {
  id: string;
  nombre_completo: string;
  correo: string;
  telefono: string | null;
  rol: RolUsuario;
  /** Sucursal asignada. Es `null` solo para el Dueño, cuyo alcance es global. */
  sucursal_id: string | null;
  activo: boolean;
  creado_en: Date;
}

export function normalizarEmpleado(valor: unknown): Empleado {
  const r = comoRegistro(valor, 'Empleado');
  return {
    id: leerTexto(r, 'id', 'Empleado'),
    nombre_completo: leerTexto(r, 'nombre_completo', 'Empleado'),
    correo: leerTexto(r, 'correo', 'Empleado').toLowerCase(),
    telefono: leerTextoOpcional(r, 'telefono', 'Empleado'),
    rol: normalizarRolUsuario(r['rol']),
    sucursal_id: leerTextoOpcional(r, 'sucursal_id', 'Empleado'),
    activo: leerBooleano(r, 'activo', 'Empleado'),
    creado_en: leerFecha(r, 'creado_en', 'Empleado'),
  };
}
