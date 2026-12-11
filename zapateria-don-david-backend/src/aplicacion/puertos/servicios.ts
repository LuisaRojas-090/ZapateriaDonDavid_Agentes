/**
 * Puertos de servicios técnicos (encargo §5.5). Las implementaciones viven en
 * infraestructura (bcrypt, jsonwebtoken, crypto.randomUUID, secuencias en PostgreSQL).
 */
import type { RolUsuario, TipoFolio } from '../../dominio/index.js';
import type { ContextoTransaccional } from './transaccion.js';

/** Cifrado de contraseñas (implementación: bcrypt, 10 rondas). */
export interface ServicioHash {
  cifrar(textoPlano: string): Promise<string>;
  comparar(textoPlano: string, hash: string): Promise<boolean>;
}

/** Claims del JWT. La expiración real la controla la sesión del servidor (ventana de 15 min). */
export interface CargaToken {
  /** `empleado_id`. */
  sub: string;
  jti: string;
  rol: RolUsuario;
  sucursal_id: string | null;
}

/** Emisión y verificación de JWT (implementación: jsonwebtoken). */
export interface ServicioToken {
  firmar(carga: CargaToken): Promise<string>;
  /** Lanza `ErrorAutenticacion` si la firma es inválida o el token está mal formado. */
  verificar(token: string): Promise<CargaToken>;
}

/** Fuente de tiempo inyectable (permite pruebas deterministas). */
export interface Reloj {
  ahora(): Date;
}

/**
 * Folios consecutivos por sucursal, tipo y día de negocio. Se ejecuta dentro de la misma
 * transacción que inserta la venta o el apartado para que el consecutivo sea atómico.
 * Formato: V-{CLAVE}-{AAAAMMDD}-{####} / A-{CLAVE}-{AAAAMMDD}-{####} (`formatearFolio`).
 */
export interface GeneradorFolio {
  siguienteFolio(
    contexto: ContextoTransaccional,
    tipo: TipoFolio,
    sucursal: { id: string; clave: string },
    instante: Date,
  ): Promise<string>;
}

/** Identificadores UUID v4 (implementación: `crypto.randomUUID()`). */
export interface GeneradorUuid {
  generar(): string;
}
