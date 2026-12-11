/**
 * Motor de validación acumulativa por campo (encargo §4 y §5.3).
 *
 * Orden por campo (el mismo que el arquitecto del frontend):
 *   1. obligatorio → 2. tipo → 3. longitud o rango → 4. formato → 5. reglas cruzadas.
 * Los pasos 1–4 los aplica `validarFormulario` a partir de un esquema; el paso 5 lo
 * agregan los validadores de formulario con `agregarError`. Se acumulan TODOS los errores.
 */
import { ErrorValidacion, type ErroresPorCampo } from '../errores/errores.js';

export type TipoCampo = 'string' | 'number' | 'boolean' | 'array' | 'object';

export interface MensajesRegla {
  obligatorio: string;
  tipo: string;
  minimo?: string;
  maximo?: string;
  formato?: string;
}

export interface ReglaCampo {
  /** Nombre del campo en el payload JSON (snake_case). */
  identificador: string;
  /** Etiqueta visible en español (la misma del formulario del frontend). */
  etiqueta: string;
  tipo: TipoCampo;
  obligatorio: boolean;
  /** Solo para `number`: exige un entero. */
  entero?: boolean;
  /** Longitud mínima (string), valor mínimo (number) o número mínimo de elementos (array). */
  minimo?: number;
  /** Longitud máxima (string), valor máximo (number) o número máximo de elementos (array). */
  maximo?: number;
  /** Expresión regular (string) o predicado sobre el valor ya validado en tipo y rango. */
  formato?: RegExp | ((valor: unknown) => boolean);
  /** Solo para `array`: esquema de cada elemento (los errores se reportan como `campo[i].sub`). */
  elementos?: EsquemaFormulario;
  mensajes: MensajesRegla;
}

export type EsquemaFormulario = readonly ReglaCampo[];

export interface ResultadoValidacion {
  esValido: boolean;
  erroresPorCampo: ErroresPorCampo;
}

export function esValorVacio(valor: unknown): boolean {
  return valor === undefined || valor === null || (typeof valor === 'string' && valor.trim() === '');
}

function esObjetoPlano(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}

function cumpleTipo(regla: ReglaCampo, valor: unknown): boolean {
  switch (regla.tipo) {
    case 'string':
      return typeof valor === 'string';
    case 'number':
      return typeof valor === 'number' && Number.isFinite(valor) && (!regla.entero || Number.isInteger(valor));
    case 'boolean':
      return typeof valor === 'boolean';
    case 'array':
      return Array.isArray(valor);
    case 'object':
      return esObjetoPlano(valor);
  }
}

function medida(regla: ReglaCampo, valor: unknown): number | null {
  if (regla.tipo === 'string' && typeof valor === 'string') return valor.trim().length;
  if (regla.tipo === 'number' && typeof valor === 'number') return valor;
  if (regla.tipo === 'array' && Array.isArray(valor)) return valor.length;
  return null;
}

function cumpleFormato(regla: ReglaCampo, valor: unknown): boolean {
  if (!regla.formato) return true;
  if (regla.formato instanceof RegExp) {
    return typeof valor === 'string' ? regla.formato.test(valor.trim()) : regla.formato.test(String(valor));
  }
  return regla.formato(valor);
}

export function agregarError(errores: ErroresPorCampo, campo: string, mensaje: string): void {
  const lista = errores[campo];
  if (lista) {
    if (!lista.includes(mensaje)) lista.push(mensaje);
  } else {
    errores[campo] = [mensaje];
  }
}

export function tieneErrores(errores: ErroresPorCampo, campo: string): boolean {
  return (errores[campo]?.length ?? 0) > 0;
}

/** Valida un campo (pasos 1–4). Devuelve `true` si quedó válido y puede usarse en reglas cruzadas. */
function validarCampo(regla: ReglaCampo, valor: unknown, ruta: string, errores: ErroresPorCampo): boolean {
  // 1. Obligatorio
  if (esValorVacio(valor)) {
    if (regla.obligatorio) agregarError(errores, ruta, regla.mensajes.obligatorio);
    return !regla.obligatorio;
  }
  // 2. Tipo
  if (!cumpleTipo(regla, valor)) {
    agregarError(errores, ruta, regla.mensajes.tipo);
    return false;
  }
  // 3. Longitud o rango
  let valido = true;
  const tamano = medida(regla, valor);
  if (tamano !== null) {
    if (regla.minimo !== undefined && tamano < regla.minimo && regla.mensajes.minimo) {
      agregarError(errores, ruta, regla.mensajes.minimo);
      valido = false;
    }
    if (regla.maximo !== undefined && tamano > regla.maximo && regla.mensajes.maximo) {
      agregarError(errores, ruta, regla.mensajes.maximo);
      valido = false;
    }
  }
  // 4. Formato
  if (valido && !cumpleFormato(regla, valor)) {
    agregarError(errores, ruta, regla.mensajes.formato ?? regla.mensajes.tipo);
    valido = false;
  }
  // Elementos de un arreglo
  if (regla.tipo === 'array' && regla.elementos && Array.isArray(valor)) {
    valor.forEach((elemento, indice) => {
      const prefijo = `${ruta}[${indice}]`;
      if (!esObjetoPlano(elemento)) {
        agregarError(errores, prefijo, `Cada elemento de «${regla.etiqueta}» debe ser un objeto.`);
        valido = false;
        return;
      }
      const resultado = validarFormulario(regla.elementos ?? [], elemento, prefijo);
      if (!resultado.esValido) valido = false;
      for (const [campo, mensajes] of Object.entries(resultado.erroresPorCampo)) {
        for (const mensaje of mensajes) agregarError(errores, campo, mensaje);
      }
    });
  }
  return valido;
}

/**
 * Valida todos los campos de un esquema sobre `datos` y acumula los errores.
 * Si `datos` no es un objeto se trata como `{}` (cada campo obligatorio reporta su error).
 */
export function validarFormulario(
  esquema: EsquemaFormulario,
  datos: unknown,
  prefijo = '',
): ResultadoValidacion {
  const registro = esObjetoPlano(datos) ? datos : {};
  const erroresPorCampo: ErroresPorCampo = {};
  for (const regla of esquema) {
    const ruta = prefijo ? `${prefijo}.${regla.identificador}` : regla.identificador;
    validarCampo(regla, registro[regla.identificador], ruta, erroresPorCampo);
  }
  return { esValido: Object.keys(erroresPorCampo).length === 0, erroresPorCampo };
}

/** Combina varios resultados en uno solo. */
export function combinarResultados(...resultados: readonly ResultadoValidacion[]): ResultadoValidacion {
  const erroresPorCampo: ErroresPorCampo = {};
  for (const resultado of resultados) {
    for (const [campo, mensajes] of Object.entries(resultado.erroresPorCampo)) {
      for (const mensaje of mensajes) agregarError(erroresPorCampo, campo, mensaje);
    }
  }
  return { esValido: Object.keys(erroresPorCampo).length === 0, erroresPorCampo };
}

export function resultadoDesdeErrores(erroresPorCampo: ErroresPorCampo): ResultadoValidacion {
  return { esValido: Object.keys(erroresPorCampo).length === 0, erroresPorCampo };
}

/** Lanza `ErrorValidacion` (400) con los errores por campo si el resultado no es válido. */
export function asegurarValido(
  resultado: ResultadoValidacion,
  mensaje = 'Revisa los campos marcados.',
): void {
  if (!resultado.esValido) throw new ErrorValidacion(mensaje, resultado.erroresPorCampo);
}
