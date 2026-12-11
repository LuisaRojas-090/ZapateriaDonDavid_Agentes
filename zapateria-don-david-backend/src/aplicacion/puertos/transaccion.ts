/**
 * Transacciones sin acoplarse a `pg` (encargo §5.5).
 *
 * El agente 03 implementa `EjecutorTransaccional` sobre `ejecutarEnTransaccion` (BEGIN /
 * COMMIT / ROLLBACK). El contexto es OPACO para los casos de uso: la implementación Pg lo
 * extiende con su `PoolClient` y los repositorios Pg lo recuperan con un helper propio.
 *
 * Regla: todo método de repositorio que mueva stock o dinero exige un `ContextoTransaccional`
 * en su firma, de modo que la atomicidad sea visible en el tipo.
 */

export interface ContextoTransaccional {
  /** Marca nominal: solo un `EjecutorTransaccional` puede crear contextos. */
  readonly tipo: 'contexto-transaccional';
}

export interface EjecutorTransaccional {
  /**
   * Ejecuta `trabajo` dentro de una transacción. Si `trabajo` lanza, hace ROLLBACK y
   * propaga el error tal cual (incluidos los `ErrorAplicacion`); si termina, hace COMMIT.
   */
  ejecutar<T>(trabajo: (contexto: ContextoTransaccional) => Promise<T>): Promise<T>;
}

/** Alias con el nombre de patrón "Unidad de trabajo". */
export type UnidadDeTrabajo = EjecutorTransaccional;
