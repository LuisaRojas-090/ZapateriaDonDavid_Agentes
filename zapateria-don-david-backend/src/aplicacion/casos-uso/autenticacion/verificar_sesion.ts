/**
 * Verificación de sesión por petición (lo usa el middleware `verificarAutenticacion`).
 *
 * - Firma y forma del JWT (`ServicioToken.verificar`).
 * - La sesión `jti` existe, pertenece al mismo empleado, no fue revocada y no expiró por
 *   inactividad (`asegurarSesionVigente`): de lo contrario, 401 inmediato.
 * - El empleado sigue activo y conserva el rol y la sucursal con los que inició sesión; si
 *   cambiaron, la sesión se revoca y se pide iniciar sesión de nuevo.
 * - Renueva la ventana deslizante de 15 minutos.
 */
import {
  ErrorAutenticacion,
  asegurarSesionVigente,
  renovarSesion,
  type ActorAutenticado,
} from '../../../dominio/index.js';
import type { DependenciasAutenticacion } from './dependencias.js';

export interface SesionVerificada extends ActorAutenticado {
  expira_en: Date;
}

export class VerificarSesion {
  constructor(private readonly deps: DependenciasAutenticacion) {}

  async ejecutar(tokenPortador: string): Promise<SesionVerificada> {
    const { token, repositorioAuth, reloj } = this.deps;
    const carga = await token.verificar(tokenPortador);

    const sesion = await repositorioAuth.buscarSesion(carga.jti);
    if (!sesion || sesion.empleado_id !== carga.sub || sesion.rol !== carga.rol) {
      throw new ErrorAutenticacion();
    }

    const ahora = reloj.ahora();
    asegurarSesionVigente(sesion, ahora);

    const empleado = await repositorioAuth.buscarEmpleadoPorId(sesion.empleado_id);
    if (!empleado || !empleado.activo) {
      await repositorioAuth.revocarSesion(sesion.jti);
      throw new ErrorAutenticacion('Tu cuenta está desactivada. Acude con el Dueño o con tu Gerente.');
    }
    if (empleado.rol !== sesion.rol || empleado.sucursal_id !== sesion.sucursal_id) {
      await repositorioAuth.revocarSesion(sesion.jti);
      throw new ErrorAutenticacion('Tu rol o tu sucursal cambiaron. Inicia sesión de nuevo.');
    }

    const renovada = renovarSesion(ahora);
    await repositorioAuth.renovarSesion(sesion.jti, renovada.ultimo_acceso, renovada.expira_en);

    return {
      empleado_id: empleado.id,
      rol: empleado.rol,
      sucursal_id: empleado.sucursal_id,
      jti: sesion.jti,
      expira_en: renovada.expira_en,
    };
  }
}
