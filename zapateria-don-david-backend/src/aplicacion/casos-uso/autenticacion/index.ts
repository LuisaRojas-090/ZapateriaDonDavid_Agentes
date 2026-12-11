/** Casos de uso de autenticación y seguridad (agente 04). */
import { CerrarSesion } from './cerrar_sesion.js';
import { ConsultarPerfil } from './consultar_perfil.js';
import type { DependenciasAutenticacion } from './dependencias.js';
import { IniciarSesion } from './iniciar_sesion.js';
import { RestablecerContrasena, SolicitarRecuperacion } from './recuperar_contrasena.js';
import { RegistrarEmpleado } from './registrar_empleado.js';
import { VerificarSesion } from './verificar_sesion.js';

export * from './dependencias.js';
export * from './iniciar_sesion.js';
export * from './verificar_sesion.js';
export * from './cerrar_sesion.js';
export * from './consultar_perfil.js';
export * from './registrar_empleado.js';
export * from './recuperar_contrasena.js';

export interface CasosUsoAutenticacion {
  iniciarSesion: IniciarSesion;
  verificarSesion: VerificarSesion;
  cerrarSesion: CerrarSesion;
  consultarPerfil: ConsultarPerfil;
  registrarEmpleado: RegistrarEmpleado;
  solicitarRecuperacion: SolicitarRecuperacion;
  restablecerContrasena: RestablecerContrasena;
}

/** Fábrica para el contenedor (agente 02, al cerrar la Fase 3). */
export function crearCasosUsoAutenticacion(deps: DependenciasAutenticacion): CasosUsoAutenticacion {
  return {
    iniciarSesion: new IniciarSesion(deps),
    verificarSesion: new VerificarSesion(deps),
    cerrarSesion: new CerrarSesion(deps),
    consultarPerfil: new ConsultarPerfil(deps),
    registrarEmpleado: new RegistrarEmpleado(deps),
    solicitarRecuperacion: new SolicitarRecuperacion(deps),
    restablecerContrasena: new RestablecerContrasena(deps),
  };
}
