/** Códigos canónicos de rol: el mismo valor en BD, JWT y JSON (encargo §3). */
export const ROLES_USUARIO = ['DUENO', 'GERENTE', 'VENDEDOR', 'ALMACENISTA'] as const;

export type RolUsuario = (typeof ROLES_USUARIO)[number];

export const ETIQUETAS_ROL: Readonly<Record<RolUsuario, string>> = {
  DUENO: 'Dueño',
  GERENTE: 'Gerente de sucursal',
  VENDEDOR: 'Vendedor',
  ALMACENISTA: 'Almacenista',
};

export function esRolUsuario(valor: unknown): valor is RolUsuario {
  return typeof valor === 'string' && (ROLES_USUARIO as readonly string[]).includes(valor);
}

/**
 * Normaliza un rol aceptando el código canónico o su etiqueta visible
 * ("Dueño", "Gerente de sucursal"…). Lanza `TypeError` si no se reconoce.
 */
export function normalizarRolUsuario(valor: unknown): RolUsuario {
  if (typeof valor === 'string') {
    const texto = valor.trim();
    const codigo = texto.toUpperCase();
    if (esRolUsuario(codigo)) return codigo;
    const porEtiqueta = ROLES_USUARIO.find(
      (rol) => ETIQUETAS_ROL[rol].toLowerCase() === texto.toLowerCase(),
    );
    if (porEtiqueta) return porEtiqueta;
  }
  throw new TypeError(`Rol de usuario desconocido: ${String(valor)}.`);
}
