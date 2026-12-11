/**
 * Implementación del puerto `ServicioHash` con bcrypt (agente 04).
 *
 * - 10 rondas de sal (requisito del agente 04 y formato que exige `ck_empleados_hash`).
 * - bcrypt solo usa los primeros 72 bytes: se rechazan contraseñas más largas en lugar de
 *   truncarlas en silencio (el dominio ya limita a 72 caracteres, pero un carácter
 *   acentuado ocupa 2 bytes en UTF-8).
 * - `comparar` nunca lanza por un hash mal formado: devuelve `false`.
 */
import bcrypt from 'bcrypt';
import { ErrorValidacion } from '../../dominio/index.js';
import type { ServicioHash } from '../../aplicacion/puertos/index.js';

export const RONDAS_BCRYPT = 10;
const BYTES_MAXIMOS_BCRYPT = 72;

export class ServicioHashBcrypt implements ServicioHash {
  constructor(private readonly rondas: number = RONDAS_BCRYPT) {}

  async cifrar(textoPlano: string): Promise<string> {
    if (Buffer.byteLength(textoPlano, 'utf8') > BYTES_MAXIMOS_BCRYPT) {
      throw new ErrorValidacion('La contraseña es demasiado larga.', {
        contrasena: ['La contraseña es demasiado larga: usa menos caracteres acentuados o especiales.'],
      });
    }
    return bcrypt.hash(textoPlano, this.rondas);
  }

  async comparar(textoPlano: string, hash: string): Promise<boolean> {
    try {
      return await bcrypt.compare(textoPlano, hash);
    } catch {
      return false;
    }
  }
}

export function crearServicioHashBcrypt(): ServicioHash {
  return new ServicioHashBcrypt();
}
