import {
  ErrorRecursoNoEncontrado,
  ErrorSinConexion,
  ErrorValidacion,
  generarUuid,
  validarStockDisponible,
  type AbonoApartado,
  type Apartado,
  type Calzado,
  type Cliente,
  type CorteCaja,
  type Devolucion,
  type Empleado,
  type ExistenciaSucursal,
  type HistorialPrecio,
  type Id,
  type MovimientoAlmacen,
  type Sucursal,
  type Traspaso,
  type Venta,
} from '@/dominio';

/**
 * Base de datos simulada en memoria. Se reinicia al recargar la página
 * (las contraseñas de prueba nunca se escriben en almacenamiento local).
 */
export interface BaseDatosMock {
  sucursales: Sucursal[];
  empleados: Empleado[];
  /** empleado_id → contraseña de prueba (solo en memoria). */
  credenciales: Map<Id, string>;
  clientes: Cliente[];
  calzados: Calzado[];
  existencias: ExistenciaSucursal[];
  historialPrecios: HistorialPrecio[];
  ventas: Venta[];
  devoluciones: Devolucion[];
  apartados: Apartado[];
  abonos: AbonoApartado[];
  movimientos: MovimientoAlmacen[];
  traspasos: Traspaso[];
  cortes: CorteCaja[];
  folios: { venta: number; apartado: number; traspaso: number };
  /** correo → código de recuperación vigente. */
  codigosRecuperacion: Map<string, { codigo: string; expira_en: number }>;
}

/** Clave de localStorage para simular la caída de red sin tocar el navegador: `localStorage.setItem(CLAVE, '1')`. */
export const CLAVE_SIMULAR_SIN_CONEXION = 'zdd:mock-sin-conexion';

export function simularLatencia(ms: number): Promise<void> {
  return ms > 0 ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve();
}

/** Las escrituras fallan con ErrorSinConexion si el navegador está offline o se simula la caída. */
export function verificarConexion(): void {
  const sinRed = typeof navigator !== 'undefined' && navigator.onLine === false;
  let simulada = false;
  try {
    simulada = typeof localStorage !== 'undefined' && localStorage.getItem(CLAVE_SIMULAR_SIN_CONEXION) === '1';
  } catch {
    simulada = false;
  }
  if (sinRed || simulada) throw new ErrorSinConexion();
}

/** Copia profunda para que nadie mute la base simulada desde fuera. */
export function clonar<T>(valor: T): T {
  return structuredClone(valor);
}

export const nuevoId = generarUuid;

export function existenciaDe(bd: BaseDatosMock, sucursalId: Id, calzadoId: Id): ExistenciaSucursal {
  let e = bd.existencias.find((x) => x.sucursal_id === sucursalId && x.calzado_id === calzadoId);
  if (!e) {
    e = { id: nuevoId(), sucursal_id: sucursalId, calzado_id: calzadoId, cantidad: 0, cantidad_apartada: 0 };
    bd.existencias.push(e);
  }
  return e;
}

/** Ajusta existencias como lo haría el CHECK (cantidad >= 0) de PostgreSQL. */
export function ajustarExistencia(
  bd: BaseDatosMock,
  sucursalId: Id,
  calzadoId: Id,
  delta: number,
  campo: 'cantidad' | 'cantidad_apartada' = 'cantidad',
): void {
  const e = existenciaDe(bd, sucursalId, calzadoId);
  if (e[campo] + delta < 0) {
    const mensaje = validarStockDisponible(e[campo], -delta) ?? 'Existencia insuficiente.';
    throw new ErrorValidacion(mensaje, { cantidad: mensaje });
  }
  e[campo] += delta;
}

export function buscarOFallar<T extends { id: Id }>(lista: T[], id: Id, recurso: string): T {
  const elemento = lista.find((x) => x.id === id);
  if (!elemento) throw new ErrorRecursoNoEncontrado(recurso);
  return elemento;
}
