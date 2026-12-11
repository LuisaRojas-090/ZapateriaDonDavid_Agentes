/** Implementación del puerto `GeneradorUuid` con `crypto.randomUUID()` nativo de Node (UUID v4). */
import { randomUUID } from 'node:crypto';
import type { GeneradorUuid } from '../../aplicacion/puertos/index.js';

export class GeneradorUuidCrypto implements GeneradorUuid {
  generar(): string {
    return randomUUID();
  }
}

/** Fábrica para `FabricasInfraestructura.servicios.uuid`. */
export function crearGeneradorUuidCrypto(): GeneradorUuid {
  return new GeneradorUuidCrypto();
}
