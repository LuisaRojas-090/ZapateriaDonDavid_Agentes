/** Puerto del territorio del agente 04: autenticación, sesiones y recuperación. */
import type { Empleado, SesionActiva } from '../../dominio/index.js';
import type { ContextoTransaccional } from './transaccion.js';

/** Único tipo que transporta el hash; nunca sale de la capa de aplicación. */
export interface EmpleadoConCredenciales extends Empleado {
  password_hash: string;
}

/** Código temporal generado por un Dueño o Gerente y entregado en persona (hallazgo 7.9). */
export interface TokenRecuperacion {
  id: string;
  empleado_id: string;
  token_hash: string;
  generado_por: string;
  expira_en: Date;
  usado: boolean;
}

export interface RepositorioAuth {
  buscarCredencialesPorCorreo(correo: string): Promise<EmpleadoConCredenciales | null>;
  buscarEmpleadoPorId(empleadoId: string): Promise<Empleado | null>;
  existeCorreo(correo: string): Promise<boolean>;
  /** Alta de personal (solo DUENO). El correo duplicado se traduce a `ErrorConflictoNegocio`. */
  registrarEmpleado(contexto: ContextoTransaccional, empleado: EmpleadoConCredenciales): Promise<Empleado>;
  actualizarPasswordHash(contexto: ContextoTransaccional, empleadoId: string, passwordHash: string): Promise<void>;

  crearSesion(contexto: ContextoTransaccional, sesion: SesionActiva): Promise<void>;
  buscarSesion(jti: string): Promise<SesionActiva | null>;
  /** Ventana deslizante: actualiza `ultimo_acceso` y `expira_en`. */
  renovarSesion(jti: string, ultimoAcceso: Date, expiraEn: Date): Promise<void>;
  revocarSesion(jti: string): Promise<void>;
  /** Al suspender a un empleado o cambiar su contraseña. */
  revocarSesionesDeEmpleado(contexto: ContextoTransaccional, empleadoId: string): Promise<void>;

  guardarTokenRecuperacion(contexto: ContextoTransaccional, token: TokenRecuperacion): Promise<void>;
  buscarTokensRecuperacionVigentes(empleadoId: string, ahora: Date): Promise<TokenRecuperacion[]>;
  marcarTokenRecuperacionUsado(contexto: ContextoTransaccional, tokenId: string): Promise<void>;
}
