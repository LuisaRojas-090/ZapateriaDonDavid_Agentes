/**
 * `interceptorSanitizacionCostos`: red de seguridad sobre `res.json`. Si quien recibe la
 * respuesta NO puede ver costos (VENDEDOR, ALMACENISTA o visitante sin sesión), elimina en
 * profundidad —objetos anidados y arreglos incluidos— todo campo de costo o margen antes de
 * serializar. DUENO y GERENTE reciben la respuesta intacta.
 *
 * Es defensa en profundidad: los casos de uso ya aplican `sanitizarCalzadoPorRol`, pero
 * este interceptor garantiza que un olvido en cualquier controlador no filtre el costo.
 *
 * El rol se lee en el momento de responder, así que puede montarse de forma global
 * (`app.use(interceptorSanitizacionCostos)`) antes de los routers. `res.send(objeto)` también
 * pasa por aquí porque Express lo delega en `res.json`.
 */
import type { RequestHandler } from 'express';
import { puedeVerCostos } from '../../dominio/index.js';

/** Campos prohibidos para roles sin `costos.ver`. */
export const CAMPOS_COSTO_PROHIBIDOS: ReadonlySet<string> = new Set(['costo_adquisicion', 'margen_utilidad']);
/** Familias derivadas (p. ej. `costo_total`, `margen_utilidad_pct`, `utilidad_bruta`). */
const PATRON_CAMPO_COSTO = /^(costo|margen|utilidad)(_|$)/i;

export function esCampoCosto(clave: string): boolean {
  return CAMPOS_COSTO_PROHIBIDOS.has(clave) || PATRON_CAMPO_COSTO.test(clave);
}

/** Copia profunda sin campos de costo. No modifica el objeto original. */
export function eliminarCamposCosto(valor: unknown, ancestros: WeakSet<object> = new WeakSet()): unknown {
  if (valor === null || typeof valor !== 'object') return valor;

  const conToJson = valor as { toJSON?: unknown };
  if (typeof conToJson.toJSON === 'function' && !Array.isArray(valor)) {
    // Date y objetos con serialización propia: se limpia lo que realmente se enviaría.
    const serializado: unknown = (conToJson.toJSON as () => unknown).call(valor);
    return serializado === valor ? serializado : eliminarCamposCosto(serializado, ancestros);
  }

  if (ancestros.has(valor)) throw new TypeError('La respuesta contiene una referencia circular.');
  ancestros.add(valor);
  try {
    if (Array.isArray(valor)) return valor.map((elemento) => eliminarCamposCosto(elemento, ancestros));
    const limpio: Record<string, unknown> = {};
    for (const [clave, contenido] of Object.entries(valor)) {
      if (!esCampoCosto(clave)) limpio[clave] = eliminarCamposCosto(contenido, ancestros);
    }
    return limpio;
  } finally {
    ancestros.delete(valor);
  }
}

export const interceptorSanitizacionCostos: RequestHandler = (req, res, next) => {
  const jsonOriginal = res.json.bind(res);
  res.json = ((cuerpo?: unknown) => {
    const rol = req.usuario?.rol;
    const puedeVer = rol !== undefined && puedeVerCostos(rol);
    return jsonOriginal(puedeVer ? cuerpo : eliminarCamposCosto(cuerpo));
  }) as typeof res.json;
  next();
};
