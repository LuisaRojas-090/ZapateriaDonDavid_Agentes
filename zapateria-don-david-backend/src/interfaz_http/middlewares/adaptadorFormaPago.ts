/**
 * `adaptadorFormaPago`: traduce el vocabulario de pagos del frontend al del backend y viceversa.
 *
 *   frontend `forma_pago`: EFECTIVO | TRANSFERENCIA | TARJETA_TERMINAL
 *   backend  `metodo_pago`: EFECTIVO | TRANSFERENCIA | TERMINAL_EXTERNA
 *
 * - Petición: en cualquier objeto del cuerpo con `forma_pago` y sin `metodo_pago` se agrega
 *   `metodo_pago` con el valor equivalente (incluye las operaciones del lote offline).
 * - Respuesta: en cualquier objeto con `metodo_pago` se agrega `forma_pago` equivalente, para
 *   que los normalizadores estrictos del frontend acepten ventas, apartados y abonos.
 */
import type { RequestHandler } from 'express';

const A_BACKEND: Readonly<Record<string, string>> = { TARJETA_TERMINAL: 'TERMINAL_EXTERNA' };
const A_FRONTEND: Readonly<Record<string, string>> = { TERMINAL_EXTERNA: 'TARJETA_TERMINAL' };

function esObjetoPlano(valor: unknown): valor is Record<string, unknown> {
  if (valor === null || typeof valor !== 'object' || Array.isArray(valor)) return false;
  const prototipo = Object.getPrototypeOf(valor) as unknown;
  return prototipo === Object.prototype || prototipo === null;
}

function traducir(valor: unknown, tabla: Readonly<Record<string, string>>): unknown {
  return typeof valor === 'string' ? (tabla[valor.trim().toUpperCase()] ?? valor.trim().toUpperCase()) : valor;
}

/** Modifica el cuerpo de la petición en el lugar (ya es una copia recién parseada). */
function adaptarPeticion(valor: unknown, profundidad = 0): void {
  if (profundidad > 8) return;
  if (Array.isArray(valor)) {
    for (const elemento of valor) adaptarPeticion(elemento, profundidad + 1);
    return;
  }
  if (!esObjetoPlano(valor)) return;
  if ('forma_pago' in valor && !('metodo_pago' in valor)) {
    valor['metodo_pago'] = traducir(valor['forma_pago'], A_BACKEND);
  }
  for (const contenido of Object.values(valor)) adaptarPeticion(contenido, profundidad + 1);
}

/** Copia de la respuesta con `forma_pago` junto a cada `metodo_pago`. */
function adaptarRespuesta(valor: unknown, profundidad = 0): unknown {
  if (profundidad > 12) return valor;
  if (Array.isArray(valor)) return valor.map((elemento) => adaptarRespuesta(elemento, profundidad + 1));
  if (!esObjetoPlano(valor)) return valor;
  const copia: Record<string, unknown> = {};
  for (const [clave, contenido] of Object.entries(valor)) copia[clave] = adaptarRespuesta(contenido, profundidad + 1);
  if ('metodo_pago' in valor && !('forma_pago' in valor)) {
    copia['forma_pago'] = traducir(valor['metodo_pago'], A_FRONTEND);
  }
  return copia;
}

export const adaptadorFormaPago: RequestHandler = (req, res, next) => {
  if (req.body !== undefined) adaptarPeticion(req.body);
  const jsonOriginal = res.json.bind(res);
  res.json = ((cuerpo?: unknown) => jsonOriginal(adaptarRespuesta(cuerpo))) as typeof res.json;
  next();
};
