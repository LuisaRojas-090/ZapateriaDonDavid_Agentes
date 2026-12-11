/** Implementación del puerto `Reloj` con el reloj del sistema (instantes UTC). */
import type { Reloj } from '../../aplicacion/puertos/index.js';

export class RelojSistema implements Reloj {
  ahora(): Date {
    return new Date();
  }
}

/** Fábrica para `FabricasInfraestructura.servicios.reloj`. */
export function crearRelojSistema(): Reloj {
  return new RelojSistema();
}
