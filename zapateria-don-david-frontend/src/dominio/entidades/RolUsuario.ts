import { unoDeEstricto } from '../comun/normalizadores';

export const ROLES_USUARIO = ['DUENO', 'GERENTE', 'VENDEDOR', 'ALMACENISTA'] as const;

export type RolUsuario = (typeof ROLES_USUARIO)[number];

export const ETIQUETAS_ROL: Record<RolUsuario, string> = {
  DUENO: 'Dueño',
  GERENTE: 'Gerente de sucursal',
  VENDEDOR: 'Vendedor',
  ALMACENISTA: 'Almacenista',
};

export function normalizarRolUsuario(valor: unknown): RolUsuario {
  return unoDeEstricto(valor, ROLES_USUARIO, 'rol');
}
