/**
 * POST /api/auth/login — inicio de sesión con correo y contraseña.
 *
 * 1. Valida el formulario con las reglas del dominio (400 con errores por campo).
 * 2. Compara la contraseña con `ServicioHash.comparar` (bcrypt). Si el correo no existe se
 *    compara contra un hash señuelo para no revelar qué cuentas existen.
 * 3. Rechaza cuentas con `activo = false`.
 * 4. Crea la sesión en el servidor (`sesiones`, ventana deslizante de 15 min) y firma el JWT
 *    con su `jti`: el logout y la expiración por inactividad se verifican en cada petición.
 */
import {
  ErrorAutenticacion,
  asegurarValido,
  renovarSesion,
  validarLogin,
  type SesionActiva,
} from '../../../dominio/index.js';
import {
  HashSenuelo,
  construirPerfil,
  normalizarCorreo,
  sinCredenciales,
  type DependenciasAutenticacion,
  type PerfilSesion,
} from './dependencias.js';

export interface ResultadoInicioSesion extends PerfilSesion {
  token: string;
  tipo_token: 'Bearer';
}

const MENSAJE_CREDENCIALES = 'Correo o contraseña incorrectos.';

export class IniciarSesion {
  readonly #senuelo: HashSenuelo;

  constructor(private readonly deps: DependenciasAutenticacion) {
    this.#senuelo = new HashSenuelo(deps.hash);
  }

  async ejecutar(entrada: unknown): Promise<ResultadoInicioSesion> {
    asegurarValido(validarLogin(entrada));
    const datos = entrada as { correo: string; contrasena: string };

    const { repositorioAuth, hash, reloj, uuid, transacciones, token, sucursales } = this.deps;
    const credenciales = await repositorioAuth.buscarCredencialesPorCorreo(normalizarCorreo(datos.correo));
    const hashAComparar = credenciales?.password_hash ?? (await this.#senuelo.obtener());
    const coincide = await hash.comparar(datos.contrasena, hashAComparar);

    if (!credenciales || !coincide) throw new ErrorAutenticacion(MENSAJE_CREDENCIALES);
    if (!credenciales.activo) {
      throw new ErrorAutenticacion('Tu cuenta está desactivada. Acude con el Dueño o con tu Gerente.');
    }

    const empleado = sinCredenciales(credenciales);
    const sesion: SesionActiva = {
      jti: uuid.generar(),
      empleado_id: empleado.id,
      rol: empleado.rol,
      sucursal_id: empleado.sucursal_id,
      ...renovarSesion(reloj.ahora()),
      revocada: false,
    };
    await transacciones.ejecutar((contexto) => repositorioAuth.crearSesion(contexto, sesion));

    const jwt = await token.firmar({
      sub: empleado.id,
      jti: sesion.jti,
      rol: empleado.rol,
      sucursal_id: empleado.sucursal_id,
    });

    return {
      token: jwt,
      tipo_token: 'Bearer',
      ...(await construirPerfil(sucursales, empleado, sesion.expira_en)),
    };
  }
}
