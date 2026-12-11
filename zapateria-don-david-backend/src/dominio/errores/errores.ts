/**
 * Errores de negocio con código HTTP (encargo §5.4).
 *
 * Todo error de negocio hereda de `ErrorAplicacion`. El manejador global de la capa HTTP
 * (agente 09) los traduce a:
 *   { "exito": false, "codigo": "<CODIGO>", "mensaje": "<texto>", "erroresPorCampo"?: {...} }
 * Cualquier otro error (incluido `TypeError` de los normalizadores) se responde como 500
 * sin detalles internos.
 */

/** Diccionario de mensajes por campo. Las líneas de un arreglo usan `detalles[i].campo`. */
export type ErroresPorCampo = Record<string, string[]>;

export type CodigoHttpNegocio = 400 | 401 | 403 | 404 | 409;

export type CodigoErrorNegocio =
  | 'VALIDACION'
  | 'NO_AUTENTICADO'
  | 'SIN_PERMISO'
  | 'NO_ENCONTRADO'
  | 'CONFLICTO';

export abstract class ErrorAplicacion extends Error {
  readonly codigoHttp: CodigoHttpNegocio;
  readonly codigo: CodigoErrorNegocio;
  readonly erroresPorCampo: ErroresPorCampo | undefined;

  protected constructor(
    codigoHttp: CodigoHttpNegocio,
    codigo: CodigoErrorNegocio,
    mensaje: string,
    erroresPorCampo?: ErroresPorCampo,
  ) {
    super(mensaje);
    this.name = new.target.name;
    this.codigoHttp = codigoHttp;
    this.codigo = codigo;
    this.erroresPorCampo =
      erroresPorCampo && Object.keys(erroresPorCampo).length > 0 ? erroresPorCampo : undefined;
  }

  get mensaje(): string {
    return this.message;
  }
}

/** 400 — Datos de entrada inválidos (p. ej. anticipo menor al mínimo). */
export class ErrorValidacion extends ErrorAplicacion {
  constructor(mensaje = 'Hay datos inválidos en la solicitud.', erroresPorCampo?: ErroresPorCampo) {
    super(400, 'VALIDACION', mensaje, erroresPorCampo);
  }
}

/** 401 — Sin sesión, credenciales inválidas o token expirado por inactividad. */
export class ErrorAutenticacion extends ErrorAplicacion {
  constructor(mensaje = 'Tu sesión no es válida o expiró. Inicia sesión de nuevo.') {
    super(401, 'NO_AUTENTICADO', mensaje);
  }
}

/** 403 — El rol o la sucursal del usuario no le permiten la acción. */
export class ErrorPermisos extends ErrorAplicacion {
  constructor(mensaje = 'No tienes permiso para realizar esta acción.') {
    super(403, 'SIN_PERMISO', mensaje);
  }
}

/** 404 — El recurso solicitado no existe (p. ej. folio inexistente). */
export class ErrorRecursoNoEncontrado extends ErrorAplicacion {
  constructor(mensaje = 'El recurso solicitado no existe.') {
    super(404, 'NO_ENCONTRADO', mensaje);
  }
}

/** 409 — Conflicto de negocio: stock insuficiente, folio duplicado, transición de estado inválida. */
export class ErrorConflictoNegocio extends ErrorAplicacion {
  constructor(mensaje = 'La operación entra en conflicto con el estado actual.', erroresPorCampo?: ErroresPorCampo) {
    super(409, 'CONFLICTO', mensaje, erroresPorCampo);
  }
}

export function esErrorAplicacion(error: unknown): error is ErrorAplicacion {
  return error instanceof ErrorAplicacion;
}
