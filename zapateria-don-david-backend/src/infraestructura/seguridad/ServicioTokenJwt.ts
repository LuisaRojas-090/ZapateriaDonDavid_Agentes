/**
 * Implementación del puerto `ServicioToken` con jsonwebtoken (agente 04).
 *
 * - HS256 fijado al firmar y al verificar (se rechaza `alg: none` y cualquier otro algoritmo).
 * - Claims: `sub` (empleado), `jti` (sesión), `rol`, `sucursal_id`, `iss`, `aud`, `iat`, `exp`.
 * - `exp` es solo un tope absoluto (por omisión 12 h). La expiración por inactividad de
 *   15 min la controla la tabla `sesiones` en cada petición.
 *
 * Variables de entorno:
 *   JWT_SECRETO               obligatoria, mínimo 32 caracteres.
 *   JWT_DURACION_MAXIMA_HORAS opcional, entero 1–24 (12 por omisión).
 */
import 'dotenv/config';
import jwt from 'jsonwebtoken';
import { ErrorAutenticacion, esRolUsuario } from '../../dominio/index.js';
import type { CargaToken, ServicioToken } from '../../aplicacion/puertos/index.js';

const ALGORITMO = 'HS256' as const;
const EMISOR = 'zapateria-don-david-backend';
const AUDIENCIA = 'zapateria-don-david-panel';
const LONGITUD_MINIMA_SECRETO = 32;

export interface OpcionesServicioToken {
  secreto: string;
  duracionMaximaHoras: number;
}

export function opcionesTokenDesdeEntorno(): OpcionesServicioToken {
  const secreto = process.env['JWT_SECRETO'] ?? '';
  if (secreto.length < LONGITUD_MINIMA_SECRETO) {
    throw new Error(`Falta JWT_SECRETO o tiene menos de ${LONGITUD_MINIMA_SECRETO} caracteres.`);
  }
  const textoHoras = process.env['JWT_DURACION_MAXIMA_HORAS'];
  const horas = textoHoras === undefined || textoHoras.trim() === '' ? 12 : Number(textoHoras);
  if (!Number.isInteger(horas) || horas < 1 || horas > 24) {
    throw new Error('JWT_DURACION_MAXIMA_HORAS debe ser un entero entre 1 y 24.');
  }
  return { secreto, duracionMaximaHoras: horas };
}

function cargaDesde(decodificado: string | jwt.JwtPayload): CargaToken {
  if (typeof decodificado === 'string') throw new ErrorAutenticacion();
  const { sub, jti, rol, sucursal_id: sucursalId } = decodificado as jwt.JwtPayload & {
    rol?: unknown;
    sucursal_id?: unknown;
  };
  const sucursalValida = sucursalId === null || typeof sucursalId === 'string';
  if (typeof sub !== 'string' || typeof jti !== 'string' || !esRolUsuario(rol) || !sucursalValida) {
    throw new ErrorAutenticacion();
  }
  return { sub, jti, rol, sucursal_id: sucursalId };
}

export class ServicioTokenJwt implements ServicioToken {
  readonly #opciones: OpcionesServicioToken;

  constructor(opciones: OpcionesServicioToken = opcionesTokenDesdeEntorno()) {
    this.#opciones = opciones;
  }

  firmar(carga: CargaToken): Promise<string> {
    return new Promise((resolver, rechazar) => {
      jwt.sign(
        { rol: carga.rol, sucursal_id: carga.sucursal_id },
        this.#opciones.secreto,
        {
          algorithm: ALGORITMO,
          subject: carga.sub,
          jwtid: carga.jti,
          issuer: EMISOR,
          audience: AUDIENCIA,
          expiresIn: this.#opciones.duracionMaximaHoras * 3600,
        },
        (error, token) => (error || !token ? rechazar(error ?? new Error('No se pudo firmar el JWT.')) : resolver(token)),
      );
    });
  }

  verificar(token: string): Promise<CargaToken> {
    return new Promise((resolver, rechazar) => {
      jwt.verify(
        token,
        this.#opciones.secreto,
        { algorithms: [ALGORITMO], issuer: EMISOR, audience: AUDIENCIA },
        (error, decodificado) => {
          if (error instanceof jwt.TokenExpiredError) {
            rechazar(new ErrorAutenticacion('Tu sesión expiró. Inicia sesión de nuevo.'));
            return;
          }
          if (error || decodificado === undefined) {
            rechazar(new ErrorAutenticacion());
            return;
          }
          try {
            resolver(cargaDesde(decodificado));
          } catch (errorCarga) {
            rechazar(errorCarga);
          }
        },
      );
    });
  }
}

export function crearServicioTokenJwt(): ServicioToken {
  return new ServicioTokenJwt();
}
