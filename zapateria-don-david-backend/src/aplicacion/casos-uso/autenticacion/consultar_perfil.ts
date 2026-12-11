/** GET /api/auth/perfil — datos de la sesión vigente para que el frontend valide su estado. */
import { ErrorAutenticacion, type ActorAutenticado } from '../../../dominio/index.js';
import { construirPerfil, type DependenciasAutenticacion, type PerfilSesion } from './dependencias.js';

export class ConsultarPerfil {
  constructor(private readonly deps: DependenciasAutenticacion) {}

  async ejecutar(actor: ActorAutenticado & { expira_en: Date }): Promise<PerfilSesion> {
    const empleado = await this.deps.repositorioAuth.buscarEmpleadoPorId(actor.empleado_id);
    if (!empleado || !empleado.activo) throw new ErrorAutenticacion();
    return construirPerfil(this.deps.sucursales, empleado, actor.expira_en);
  }
}
