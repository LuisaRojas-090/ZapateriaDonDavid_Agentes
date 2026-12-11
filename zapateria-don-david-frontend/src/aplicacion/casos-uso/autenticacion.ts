import {
  ESQUEMA_INICIO_SESION,
  ESQUEMA_NUEVA_CONTRASENA,
  ESQUEMA_SOLICITAR_CODIGO,
  type Repositorios,
  type Sesion,
  type ValoresInicioSesion,
  type ValoresNuevaContrasena,
  type ValoresSolicitarCodigo,
} from '@/dominio';
import { exigirValido } from '../comun';

type Deps = Pick<Repositorios, 'autenticacion'>;

/** Mensaje único del paso 1 de F03: no revela si el correo existe. */
export const MENSAJE_CODIGO_ENVIADO =
  'Si el correo está registrado, recibirás un código de 6 dígitos para restablecer tu contraseña.';

/** F01 · Iniciar sesión. */
export class IniciarSesion {
  constructor(private readonly repos: Deps) {}

  async ejecutar(valores: ValoresInicioSesion): Promise<Sesion> {
    exigirValido(ESQUEMA_INICIO_SESION, valores, undefined);
    return this.repos.autenticacion.iniciarSesion({
      usuario_o_correo: valores.usuario_o_correo.trim().toLowerCase(),
      contrasena: valores.contrasena,
    });
  }
}

export class CerrarSesion {
  constructor(private readonly repos: Deps) {}

  ejecutar(): Promise<void> {
    return this.repos.autenticacion.cerrarSesion();
  }
}

export class ObtenerSesionActual {
  constructor(private readonly repos: Deps) {}

  ejecutar(): Promise<Sesion | null> {
    return this.repos.autenticacion.obtenerSesionActual();
  }
}

/** F03 paso 1 · Solicitar código de recuperación. */
export class SolicitarRecuperacionContrasena {
  constructor(private readonly repos: Deps) {}

  async ejecutar(valores: ValoresSolicitarCodigo): Promise<string> {
    exigirValido(ESQUEMA_SOLICITAR_CODIGO, valores, undefined);
    await this.repos.autenticacion.solicitarCodigoRecuperacion(valores.correo.trim().toLowerCase());
    return MENSAJE_CODIGO_ENVIADO;
  }
}

/** F03 paso 2 · Restablecer contraseña con el código. */
export class RestablecerContrasena {
  constructor(private readonly repos: Deps) {}

  async ejecutar(correo: string, valores: ValoresNuevaContrasena): Promise<void> {
    exigirValido(ESQUEMA_NUEVA_CONTRASENA, valores, undefined);
    await this.repos.autenticacion.restablecerContrasena({
      correo: correo.trim().toLowerCase(),
      codigo_verificacion: valores.codigo_verificacion.trim(),
      nueva_contrasena: valores.nueva_contrasena,
    });
  }
}
