/** POST /api/auth/logout — revoca la sesión (`jti`) en el servidor: el JWT deja de servir. */
import type { ActorAutenticado } from '../../../dominio/index.js';
import type { DependenciasAutenticacion } from './dependencias.js';

export class CerrarSesion {
  constructor(private readonly deps: DependenciasAutenticacion) {}

  async ejecutar(actor: Pick<ActorAutenticado, 'jti'>): Promise<{ mensaje: string }> {
    await this.deps.repositorioAuth.revocarSesion(actor.jti);
    return { mensaje: 'Sesión cerrada correctamente.' };
  }
}
