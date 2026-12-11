/**
 * Sanitización de datos sensibles en la UI (agente 04-autenticacion).
 * La regla vive en el dominio (`puedeVerCostos`); aquí se aplica a columnas y objetos de pantalla
 * para que `costo_adquisicion` y márgenes nunca lleguen al DOM de Vendedor o Almacenista.
 */
import { puedeVerCostos, type RolUsuario } from '@/dominio';

export { puedeVerCostos };

/** Campos que solo Dueño y Gerente pueden ver. */
export const CAMPOS_FINANCIEROS = ['costo_adquisicion', 'margen', 'margen_ganancia', 'utilidad'] as const;

const esFinanciero = (clave: string) => (CAMPOS_FINANCIEROS as readonly string[]).includes(clave);

/**
 * Quita de una definición de columnas las que muestran datos financieros.
 * Úsese con cualquier columna que tenga `clave` (o `financiera: true` para columnas calculadas).
 */
export function columnasSegunRol<T extends { clave: string; financiera?: boolean }>(columnas: readonly T[], rol: RolUsuario | null): T[] {
  if (rol && puedeVerCostos(rol)) return [...columnas];
  return columnas.filter((c) => !c.financiera && !esFinanciero(c.clave));
}

/** Copia de un objeto sin los campos financieros cuando el rol no puede verlos. */
export function sinDatosFinancieros<T extends object>(objeto: T, rol: RolUsuario | null): T {
  if (rol && puedeVerCostos(rol)) return objeto;
  const copia = { ...objeto } as Record<string, unknown>;
  for (const campo of CAMPOS_FINANCIEROS) delete copia[campo];
  return copia as T;
}
