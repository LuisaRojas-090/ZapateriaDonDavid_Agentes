/**
 * Errores de negocio del dominio. Todas las capas lanzan y capturan estos tipos;
 * la presentación decide cómo mostrarlos y la infraestructura traduce los códigos HTTP a ellos.
 */

export type DiccionarioErrores = Record<string, string>;

export class ErrorNegocio extends Error {
  readonly codigo: string;

  constructor(mensaje: string, codigo = 'ERROR_NEGOCIO') {
    super(mensaje);
    this.name = 'ErrorNegocio';
    this.codigo = codigo;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** Datos inválidos. `errores` tiene un mensaje por campo; la clave `_general` se usa para reglas globales. */
export class ErrorValidacion extends ErrorNegocio {
  readonly errores: DiccionarioErrores;

  constructor(mensaje = 'Revisa los datos marcados antes de continuar.', errores: DiccionarioErrores = {}) {
    super(mensaje, 'ERROR_VALIDACION');
    this.name = 'ErrorValidacion';
    this.errores = errores;
  }
}

/** Credenciales incorrectas, sesión caducada o cuenta suspendida (HTTP 401). */
export class ErrorAutenticacion extends ErrorNegocio {
  constructor(mensaje = 'Usuario o contraseña incorrectos.') {
    super(mensaje, 'ERROR_AUTENTICACION');
    this.name = 'ErrorAutenticacion';
  }
}

/** El rol o la sucursal del usuario no permiten la acción (HTTP 403). */
export class ErrorPermisos extends ErrorNegocio {
  constructor(mensaje = 'No tienes permiso para realizar esta acción.') {
    super(mensaje, 'ERROR_PERMISOS');
    this.name = 'ErrorPermisos';
  }
}

/** El recurso solicitado no existe (HTTP 404). */
export class ErrorRecursoNoEncontrado extends ErrorNegocio {
  readonly recurso: string;

  constructor(recurso: string, mensaje?: string) {
    super(mensaje ?? `No se encontró ${recurso}.`, 'ERROR_NO_ENCONTRADO');
    this.name = 'ErrorRecursoNoEncontrado';
    this.recurso = recurso;
  }
}

/** No hay conexión con el servidor central (caída de red o HTTP 5xx). Las operaciones elegibles se encolan. */
export class ErrorSinConexion extends ErrorNegocio {
  constructor(mensaje = 'No hay conexión con el servidor. La operación se guardará para sincronizarla después.') {
    super(mensaje, 'ERROR_SIN_CONEXION');
    this.name = 'ErrorSinConexion';
  }
}

export function esErrorNegocio(error: unknown): error is ErrorNegocio {
  return error instanceof ErrorNegocio;
}
