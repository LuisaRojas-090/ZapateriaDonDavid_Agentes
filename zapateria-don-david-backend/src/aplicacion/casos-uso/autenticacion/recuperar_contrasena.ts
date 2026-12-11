/**
 * Recuperación de contraseña SIN correo (hallazgo 7.9). Flujo definido por el agente 04:
 *
 * POST /api/auth/recuperar  { correo }
 *   - Sin sesión (o con un rol sin el permiso `recuperacion.generar_codigo`): respuesta
 *     SIEMPRE neutral, exista o no el correo. No se envía nada.
 *   - Con sesión de DUENO o GERENTE: genera un código temporal de 8 caracteres para ese
 *     empleado, válido 30 minutos, y lo devuelve UNA sola vez para entregarlo en persona.
 *     En la BD solo queda su hash bcrypt. Los códigos vigentes anteriores se invalidan.
 *     El GERENTE solo genera códigos para empleados de su sucursal y nunca para un DUENO.
 *
 * POST /api/auth/restablecer  { correo, codigo, contrasena_nueva, confirmacion_contrasena }
 *   - Valida el código vigente y no usado, guarda el nuevo `password_hash`, marca el código
 *     como usado y revoca todas las sesiones del empleado, todo en una transacción.
 *   - Cualquier fallo (correo inexistente, código incorrecto o expirado) responde con el
 *     mismo mensaje para no revelar información.
 */
import { randomInt } from 'node:crypto';
import {
  ErrorConflictoNegocio,
  ErrorPermisos,
  ErrorRecursoNoEncontrado,
  ErrorValidacion,
  asegurarAccesoSucursal,
  asegurarValido,
  sumarMinutos,
  tienePermiso,
  tieneAlcanceGlobal,
  validarRecuperarContrasena,
  validarRestablecerContrasena,
  type ActorAutenticado,
} from '../../../dominio/index.js';
import type { TokenRecuperacion } from '../../puertos/index.js';
import { HashSenuelo, normalizarCorreo, type DependenciasAutenticacion } from './dependencias.js';

export const MINUTOS_VIGENCIA_CODIGO = 30;
export const LONGITUD_CODIGO = 8;
/** Sin I, O, 0 ni 1 para evitar confusiones al dictarlo. Cumple `FORMATOS.codigoRecuperacion`. */
const ALFABETO_CODIGO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export const MENSAJE_RECUPERACION_NEUTRAL =
  'Si el correo pertenece a un empleado activo, solicita al Dueño o a tu Gerente el código de verificación para restablecer tu contraseña.';

const MENSAJE_CODIGO_INVALIDO = 'El código de verificación no es válido o ya expiró.';

export interface CodigoRecuperacionGenerado {
  mensaje: string;
  /** Se muestra una sola vez; no se puede volver a consultar. */
  codigo: string;
  expira_en: Date;
  empleado: { id: string; nombre_completo: string; correo: string };
}

export type ResultadoSolicitudRecuperacion = { mensaje: string } | CodigoRecuperacionGenerado;

export function generarCodigoRecuperacion(): string {
  let codigo = '';
  for (let i = 0; i < LONGITUD_CODIGO; i += 1) {
    codigo += ALFABETO_CODIGO[randomInt(ALFABETO_CODIGO.length)];
  }
  return codigo;
}

export class SolicitarRecuperacion {
  constructor(private readonly deps: DependenciasAutenticacion) {}

  async ejecutar(
    entrada: unknown,
    actor: Pick<ActorAutenticado, 'empleado_id' | 'rol' | 'sucursal_id'> | null,
  ): Promise<ResultadoSolicitudRecuperacion> {
    asegurarValido(validarRecuperarContrasena(entrada));
    if (!actor || !tienePermiso(actor.rol, 'recuperacion.generar_codigo')) {
      return { mensaje: MENSAJE_RECUPERACION_NEUTRAL };
    }

    const { repositorioAuth, hash, reloj, uuid, transacciones } = this.deps;
    const correo = normalizarCorreo((entrada as { correo: string }).correo);
    const empleado = await repositorioAuth.buscarCredencialesPorCorreo(correo);
    if (!empleado) throw new ErrorRecursoNoEncontrado('No existe un empleado con ese correo.');

    if (!tieneAlcanceGlobal(actor.rol)) {
      if (empleado.rol === 'DUENO') throw new ErrorPermisos('Solo el Dueño puede restablecer su propia cuenta.');
      if (!empleado.sucursal_id) throw new ErrorPermisos('Solo puedes operar sobre tu sucursal.');
      asegurarAccesoSucursal(actor, empleado.sucursal_id);
    }
    if (!empleado.activo) {
      throw new ErrorConflictoNegocio('La cuenta del empleado está desactivada; reactívala antes de generar un código.');
    }

    const ahora = reloj.ahora();
    const codigo = generarCodigoRecuperacion();
    const token: TokenRecuperacion = {
      id: uuid.generar(),
      empleado_id: empleado.id,
      token_hash: await hash.cifrar(codigo),
      generado_por: actor.empleado_id,
      expira_en: sumarMinutos(ahora, MINUTOS_VIGENCIA_CODIGO),
      usado: false,
    };

    const anteriores = await repositorioAuth.buscarTokensRecuperacionVigentes(empleado.id, ahora);
    await transacciones.ejecutar(async (contexto) => {
      for (const anterior of anteriores) {
        await repositorioAuth.marcarTokenRecuperacionUsado(contexto, anterior.id);
      }
      await repositorioAuth.guardarTokenRecuperacion(contexto, token);
    });

    return {
      mensaje: `Entrega este código en persona a ${empleado.nombre_completo}. Vence en ${MINUTOS_VIGENCIA_CODIGO} minutos.`,
      codigo,
      expira_en: token.expira_en,
      empleado: { id: empleado.id, nombre_completo: empleado.nombre_completo, correo: empleado.correo },
    };
  }
}

export class RestablecerContrasena {
  readonly #senuelo: HashSenuelo;

  constructor(private readonly deps: DependenciasAutenticacion) {
    this.#senuelo = new HashSenuelo(deps.hash);
  }

  async ejecutar(entrada: unknown): Promise<{ mensaje: string }> {
    const datosEntrada = normalizarEntradaRestablecer(entrada);
    asegurarValido(validarRestablecerContrasena(datosEntrada));
    const datos = datosEntrada as { correo: string; codigo: string; contrasena_nueva: string };
    const { repositorioAuth, hash, reloj, transacciones } = this.deps;

    const empleado = await repositorioAuth.buscarCredencialesPorCorreo(normalizarCorreo(datos.correo));
    const vigentes =
      empleado && empleado.activo
        ? await repositorioAuth.buscarTokensRecuperacionVigentes(empleado.id, reloj.ahora())
        : [];

    let valido: TokenRecuperacion | undefined;
    for (const token of vigentes) {
      if (await hash.comparar(datos.codigo, token.token_hash)) {
        valido = token;
        break;
      }
    }
    if (vigentes.length === 0) await hash.comparar(datos.codigo, await this.#senuelo.obtener());

    if (!empleado || !valido) {
      throw new ErrorValidacion(MENSAJE_CODIGO_INVALIDO, { codigo: [MENSAJE_CODIGO_INVALIDO] });
    }

    const nuevoHash = await hash.cifrar(datos.contrasena_nueva);
    await transacciones.ejecutar(async (contexto) => {
      await repositorioAuth.actualizarPasswordHash(contexto, empleado.id, nuevoHash);
      for (const token of vigentes) {
        await repositorioAuth.marcarTokenRecuperacionUsado(contexto, token.id);
      }
      await repositorioAuth.revocarSesionesDeEmpleado(contexto, empleado.id);
    });

    return { mensaje: 'Tu contraseña se actualizó. Inicia sesión con la nueva contraseña.' };
  }
}

/** El código se acepta sin importar mayúsculas ni espacios alrededor. */
function normalizarEntradaRestablecer(entrada: unknown): unknown {
  if (typeof entrada !== 'object' || entrada === null || Array.isArray(entrada)) return entrada;
  const datos = entrada as Record<string, unknown>;
  const codigo = datos['codigo'];
  return typeof codigo === 'string' ? { ...datos, codigo: codigo.trim().toUpperCase() } : datos;
}
