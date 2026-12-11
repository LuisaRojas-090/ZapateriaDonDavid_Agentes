/**
 * Reglas de campos: fuente única de verdad para la validación de los casos de uso
 * y para los atributos, ayudas y mensajes de los controles visuales.
 */

export type TipoCampo = 'string' | 'number' | 'boolean' | 'array';

export type ControlCampo =
  | 'texto'
  | 'correo'
  | 'telefono'
  | 'contrasena'
  | 'area'
  | 'numero'
  | 'moneda'
  | 'selector'
  | 'interruptor'
  | 'fecha'
  | 'buscador'
  | 'url'
  | 'calculado';

export type Valores = Record<string, unknown>;

/** Valor fijo o calculado a partir del formulario y su contexto. */
export type Dinamico<T, V, C> = T | ((valores: V, contexto: C) => T);

export interface MensajesCampo {
  obligatorio: string;
  tipo: string;
  minimo?: string;
  maximo?: string;
  formato?: string;
}

/** Regla cruzada: recibe el valor ya convertido a su tipo. Devuelve el mensaje de error o `null`. */
export type ReglaCruzada<V, C> = (valor: unknown, valores: V, contexto: C) => string | null;

export interface ReglaCampo<V extends Valores = Valores, C = unknown> {
  /** Nombre del campo en el modelo (snake_case, igual que el backend). */
  identificador: keyof V & string;
  etiqueta: string;
  tipo: TipoCampo;
  control: ControlCampo;
  obligatorio: Dinamico<boolean, V, C>;
  /** Longitud mínima (texto), valor mínimo (número) o elementos mínimos (lista). */
  minimo?: number;
  maximo?: number;
  /** Incremento permitido para números (ej. 0.5 en tallas). */
  paso?: number;
  entero?: boolean;
  /** Para texto: recortar espacios antes de medir y validar formato. Por defecto `true`. */
  recortar?: boolean;
  /** Opciones válidas para selectores. */
  opciones?: readonly string[];
  formato?: RegExp | ((valor: unknown, valores: V, contexto: C) => boolean);
  /** Campo calculado por el sistema: se muestra pero no se captura ni se valida. */
  calculado?: boolean;
  placeholder?: string;
  ayuda?: string;
  mensajes: MensajesCampo;
  reglasCruzadas?: ReglaCruzada<V, C>[];
}

export type ReglaGlobal<V, C> = (valores: V, contexto: C) => Record<string, string>;

export interface EsquemaFormulario<V extends Valores = Valores, C = unknown> {
  /** Clave del formulario en docs/formularios_validados.md (F01…F18). */
  id: string;
  nombre: string;
  campos: ReglaCampo<V, C>[];
  reglasGlobales?: ReglaGlobal<V, C>[];
}

export interface ResultadoValidacion {
  esValido: boolean;
  errores: Record<string, string>;
}
