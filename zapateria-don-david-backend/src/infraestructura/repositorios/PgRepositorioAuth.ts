/**
 * Repositorio PostgreSQL del territorio de autenticación (agente 04).
 *
 * - SQL explícito y parametrizado ($1, $2…): nunca se concatenan datos del usuario.
 * - Las lecturas de `Empleado` NO seleccionan `password_hash`; solo
 *   `buscarCredencialesPorCorreo` lo hace y devuelve `EmpleadoConCredenciales`.
 * - Los métodos con `ContextoTransaccional` usan el cliente de esa transacción.
 * - Las violaciones de restricciones se traducen a errores de negocio (sin texto de PG).
 */
import type { Pool } from 'pg';
import {
  ErrorConflictoNegocio,
  ErrorRecursoNoEncontrado,
  ErrorValidacion,
  comoRegistro,
  leerBooleano,
  leerFecha,
  leerTexto,
  normalizarEmpleado,
  normalizarSesionActiva,
  type Empleado,
  type SesionActiva,
} from '../../dominio/index.js';
import type {
  ContextoTransaccional,
  EmpleadoConCredenciales,
  RepositorioAuth,
  TokenRecuperacion,
} from '../../aplicacion/puertos/index.js';
import { obtenerPool, type Consultor } from '../bd/conexion.js';
import { clienteDeContexto } from '../bd/transaccion.js';

const COLUMNAS_EMPLEADO = 'id, nombre_completo, correo, telefono, rol, sucursal_id, activo, creado_en';
const COLUMNAS_SESION = 'jti, empleado_id, rol, sucursal_id, ultimo_acceso, expira_en, revocada';
const COLUMNAS_TOKEN = 'id, empleado_id, token_hash, generado_por, expira_en, usado';

function normalizarCredenciales(fila: unknown): EmpleadoConCredenciales {
  const registro = comoRegistro(fila, 'EmpleadoConCredenciales');
  return { ...normalizarEmpleado(registro), password_hash: leerTexto(registro, 'password_hash', 'Empleado') };
}

function normalizarTokenRecuperacion(fila: unknown): TokenRecuperacion {
  const r = comoRegistro(fila, 'TokenRecuperacion');
  return {
    id: leerTexto(r, 'id', 'TokenRecuperacion'),
    empleado_id: leerTexto(r, 'empleado_id', 'TokenRecuperacion'),
    token_hash: leerTexto(r, 'token_hash', 'TokenRecuperacion'),
    generado_por: leerTexto(r, 'generado_por', 'TokenRecuperacion'),
    expira_en: leerFecha(r, 'expira_en', 'TokenRecuperacion'),
    usado: leerBooleano(r, 'usado', 'TokenRecuperacion'),
  };
}

interface ErrorPg {
  code: string;
  constraint?: string;
}

function esErrorPg(error: unknown): error is ErrorPg {
  return typeof error === 'object' && error !== null && typeof (error as { code?: unknown }).code === 'string';
}

/** Traduce violaciones de restricciones del alta de empleados a errores de negocio. */
function traducirErrorAlta(error: unknown): never {
  if (esErrorPg(error)) {
    if (error.code === '23505' && error.constraint === 'uq_empleados_correo') {
      throw new ErrorConflictoNegocio('Ya existe un empleado con ese correo.', {
        correo: ['Este correo ya está registrado.'],
      });
    }
    if (error.code === '23503') {
      throw new ErrorValidacion('Revisa los campos marcados.', {
        sucursal_id: ['La sucursal seleccionada no existe.'],
      });
    }
    if (error.code === '23514') {
      throw new ErrorValidacion('Los datos del empleado no cumplen las reglas del sistema.');
    }
  }
  throw error;
}

export class PgRepositorioAuth implements RepositorioAuth {
  readonly #consultor: Consultor | null;

  /** `consultor` opcional para pruebas; por omisión, el pool compartido (perezoso). */
  constructor(consultor?: Consultor | Pool) {
    this.#consultor = consultor ?? null;
  }

  #lector(): Consultor {
    return this.#consultor ?? obtenerPool();
  }

  // ─────────────── Empleados y credenciales ───────────────

  async buscarCredencialesPorCorreo(correo: string): Promise<EmpleadoConCredenciales | null> {
    const { rows } = await this.#lector().query(
      `SELECT ${COLUMNAS_EMPLEADO}, password_hash FROM empleados WHERE correo = lower(btrim($1))`,
      [correo],
    );
    return rows[0] ? normalizarCredenciales(rows[0]) : null;
  }

  async buscarEmpleadoPorId(empleadoId: string): Promise<Empleado | null> {
    const { rows } = await this.#lector().query(`SELECT ${COLUMNAS_EMPLEADO} FROM empleados WHERE id = $1`, [
      empleadoId,
    ]);
    return rows[0] ? normalizarEmpleado(rows[0]) : null;
  }

  async existeCorreo(correo: string): Promise<boolean> {
    const { rows } = await this.#lector().query(
      'SELECT EXISTS (SELECT 1 FROM empleados WHERE correo = lower(btrim($1))) AS existe',
      [correo],
    );
    return rows[0]?.['existe'] === true;
  }

  async registrarEmpleado(contexto: ContextoTransaccional, empleado: EmpleadoConCredenciales): Promise<Empleado> {
    try {
      const { rows } = await clienteDeContexto(contexto).query(
        `INSERT INTO empleados (id, nombre_completo, correo, password_hash, telefono, rol, sucursal_id, activo, creado_en)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING ${COLUMNAS_EMPLEADO}`,
        [
          empleado.id,
          empleado.nombre_completo,
          empleado.correo,
          empleado.password_hash,
          empleado.telefono,
          empleado.rol,
          empleado.sucursal_id,
          empleado.activo,
          empleado.creado_en,
        ],
      );
      return normalizarEmpleado(rows[0]);
    } catch (error) {
      return traducirErrorAlta(error);
    }
  }

  async actualizarPasswordHash(
    contexto: ContextoTransaccional,
    empleadoId: string,
    passwordHash: string,
  ): Promise<void> {
    const { rowCount } = await clienteDeContexto(contexto).query(
      'UPDATE empleados SET password_hash = $2 WHERE id = $1',
      [empleadoId, passwordHash],
    );
    if (!rowCount) throw new ErrorRecursoNoEncontrado('El empleado no existe.');
  }

  // ─────────────── Sesiones (ventana deslizante) ───────────────

  async crearSesion(contexto: ContextoTransaccional, sesion: SesionActiva): Promise<void> {
    await clienteDeContexto(contexto).query(
      `INSERT INTO sesiones (${COLUMNAS_SESION}) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        sesion.jti,
        sesion.empleado_id,
        sesion.rol,
        sesion.sucursal_id,
        sesion.ultimo_acceso,
        sesion.expira_en,
        sesion.revocada,
      ],
    );
  }

  async buscarSesion(jti: string): Promise<SesionActiva | null> {
    const { rows } = await this.#lector().query(`SELECT ${COLUMNAS_SESION} FROM sesiones WHERE jti = $1`, [jti]);
    return rows[0] ? normalizarSesionActiva(rows[0]) : null;
  }

  /** Solo renueva sesiones aún vigentes: una sesión expirada o revocada no "revive". */
  async renovarSesion(jti: string, ultimoAcceso: Date, expiraEn: Date): Promise<void> {
    await this.#lector().query(
      `UPDATE sesiones SET ultimo_acceso = $2, expira_en = $3
        WHERE jti = $1 AND NOT revocada AND expira_en > $2`,
      [jti, ultimoAcceso, expiraEn],
    );
  }

  async revocarSesion(jti: string): Promise<void> {
    await this.#lector().query('UPDATE sesiones SET revocada = TRUE WHERE jti = $1 AND NOT revocada', [jti]);
  }

  async revocarSesionesDeEmpleado(contexto: ContextoTransaccional, empleadoId: string): Promise<void> {
    await clienteDeContexto(contexto).query(
      'UPDATE sesiones SET revocada = TRUE WHERE empleado_id = $1 AND NOT revocada',
      [empleadoId],
    );
  }

  /** Mantenimiento opcional (fuera del puerto): borra sesiones vencidas hace más de `dias`. */
  async purgarSesionesVencidas(dias = 7): Promise<number> {
    const { rowCount } = await this.#lector().query(
      `DELETE FROM sesiones WHERE expira_en < now() - make_interval(days => $1::int)`,
      [dias],
    );
    return rowCount ?? 0;
  }

  // ─────────────── Códigos de recuperación (hallazgo 7.9) ───────────────

  async guardarTokenRecuperacion(contexto: ContextoTransaccional, token: TokenRecuperacion): Promise<void> {
    await clienteDeContexto(contexto).query(
      `INSERT INTO tokens_recuperacion (${COLUMNAS_TOKEN}) VALUES ($1, $2, $3, $4, $5, $6)`,
      [token.id, token.empleado_id, token.token_hash, token.generado_por, token.expira_en, token.usado],
    );
  }

  async buscarTokensRecuperacionVigentes(empleadoId: string, ahora: Date): Promise<TokenRecuperacion[]> {
    const { rows } = await this.#lector().query(
      `SELECT ${COLUMNAS_TOKEN} FROM tokens_recuperacion
        WHERE empleado_id = $1 AND NOT usado AND expira_en > $2
        ORDER BY creado_en DESC`,
      [empleadoId, ahora],
    );
    return rows.map(normalizarTokenRecuperacion);
  }

  async marcarTokenRecuperacionUsado(contexto: ContextoTransaccional, tokenId: string): Promise<void> {
    await clienteDeContexto(contexto).query('UPDATE tokens_recuperacion SET usado = TRUE WHERE id = $1', [tokenId]);
  }
}

/** Fábrica para `FabricasInfraestructura.repositorios.auth`. */
export function crearPgRepositorioAuth(consultor?: Consultor | Pool): RepositorioAuth {
  return new PgRepositorioAuth(consultor);
}
