import type { Dinamico, EsquemaFormulario, MensajesCampo, ReglaCampo, ResultadoValidacion, Valores } from './tipos';

export function esVacio(valor: unknown): boolean {
  return (
    valor === undefined ||
    valor === null ||
    (typeof valor === 'string' && valor.trim() === '') ||
    (typeof valor === 'number' && Number.isNaN(valor)) ||
    (Array.isArray(valor) && valor.length === 0)
  );
}

function resolver<T, V, C>(dinamico: Dinamico<T, V, C>, valores: V, contexto: C): T {
  return typeof dinamico === 'function' ? (dinamico as (v: V, c: C) => T)(valores, contexto) : dinamico;
}

/** ¿El campo es obligatorio con los valores y contexto actuales? (útil para el asterisco de la etiqueta). */
export function esObligatorio<V extends Valores, C>(regla: ReglaCampo<V, C>, valores: V, contexto: C): boolean {
  return resolver(regla.obligatorio, valores, contexto);
}

/** Convierte el valor capturado al tipo de la regla. Devuelve `undefined` si no es convertible. */
export function convertirValor(regla: Pick<ReglaCampo, 'tipo' | 'recortar'>, valor: unknown): unknown {
  switch (regla.tipo) {
    case 'string':
      if (typeof valor === 'number') return String(valor);
      if (typeof valor !== 'string') return undefined;
      return regla.recortar === false ? valor : valor.trim();
    case 'number': {
      const n = typeof valor === 'number' ? valor : typeof valor === 'string' ? Number(valor.trim().replace(',', '.')) : NaN;
      return Number.isFinite(n) ? n : undefined;
    }
    case 'boolean':
      if (typeof valor === 'boolean') return valor;
      if (valor === 'true') return true;
      if (valor === 'false') return false;
      return undefined;
    case 'array':
      return Array.isArray(valor) ? valor : undefined;
  }
}

function medida(valor: unknown): number {
  if (typeof valor === 'string' || Array.isArray(valor)) return valor.length;
  return valor as number;
}

/**
 * Valida un campo en el orden definido por el arquitecto:
 * 1) obligatorio y vacío → 2) tipo → 3) mínimo/máximo → 4) formato → 5) reglas cruzadas.
 * Devuelve el primer mensaje de error o `null`.
 */
export function validarCampo<V extends Valores, C>(regla: ReglaCampo<V, C>, valores: V, contexto: C): string | null {
  if (regla.calculado) return null;
  const crudo = valores[regla.identificador];

  // 1. Obligatorio
  if (esVacio(crudo)) return resolver(regla.obligatorio, valores, contexto) ? regla.mensajes.obligatorio : null;

  // 2. Tipo
  const valor = convertirValor(regla, crudo);
  if (valor === undefined) return regla.mensajes.tipo;
  if (regla.tipo === 'number' && regla.entero && !Number.isInteger(valor)) return regla.mensajes.tipo;

  // 3. Mínimo / máximo
  const m = medida(valor);
  if (regla.tipo !== 'boolean') {
    if (regla.minimo !== undefined && m < regla.minimo) return regla.mensajes.minimo ?? regla.mensajes.tipo;
    if (regla.maximo !== undefined && m > regla.maximo) return regla.mensajes.maximo ?? regla.mensajes.tipo;
  }

  // 4. Formato (paso numérico, opciones y expresión o función)
  const mensajeFormato = regla.mensajes.formato ?? regla.mensajes.tipo;
  if (regla.tipo === 'number' && regla.paso) {
    const pasos = (valor as number) / regla.paso;
    if (Math.abs(pasos - Math.round(pasos)) > 1e-9) return mensajeFormato;
  }
  if (regla.opciones && !regla.opciones.includes(String(valor))) return mensajeFormato;
  if (regla.formato) {
    const valido =
      regla.formato instanceof RegExp ? regla.formato.test(String(valor)) : regla.formato(valor, valores, contexto);
    if (!valido) return mensajeFormato;
  }

  // 5. Reglas cruzadas
  for (const cruzada of regla.reglasCruzadas ?? []) {
    const mensaje = cruzada(valor, valores, contexto);
    if (mensaje) return mensaje;
  }
  return null;
}

/**
 * Valida todo el formulario: acumula el error de cada campo, luego aplica las reglas
 * globales (sin sobrescribir errores de campo ya detectados) y devuelve `{ esValido, errores }`.
 */
export function validarFormulario<V extends Valores, C>(
  esquema: EsquemaFormulario<V, C>,
  valores: V,
  contexto: C,
): ResultadoValidacion {
  const errores: Record<string, string> = {};
  for (const regla of esquema.campos) {
    const mensaje = validarCampo(regla, valores, contexto);
    if (mensaje) errores[regla.identificador] = mensaje;
  }
  for (const global of esquema.reglasGlobales ?? []) {
    for (const [campo, mensaje] of Object.entries(global(valores, contexto))) {
      if (!errores[campo]) errores[campo] = mensaje;
    }
  }
  return { esValido: Object.keys(errores).length === 0, errores };
}

/** Busca la regla de un campo para que la presentación tome etiqueta, límites, placeholder y ayuda. */
export function reglaDe<V extends Valores, C>(esquema: EsquemaFormulario<V, C>, campo: keyof V & string): ReglaCampo<V, C> {
  const regla = esquema.campos.find((c) => c.identificador === campo);
  if (!regla) throw new Error(`El formulario ${esquema.id} no tiene el campo «${campo}».`);
  return regla;
}

// ---------------------------------------------------------------------------
// Construcción de reglas con mensajes en español
// ---------------------------------------------------------------------------

export type DefinicionCampo<V extends Valores, C> = Omit<ReglaCampo<V, C>, 'mensajes'> & {
  mensajes?: Partial<MensajesCampo>;
};

const formatoNumero = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 2 });

function mensajesPorDefecto<V extends Valores, C>(d: DefinicionCampo<V, C>): MensajesCampo {
  const e = `«${d.etiqueta}»`;
  const esMoneda = d.control === 'moneda';
  const num = (n: number) => (esMoneda ? `$${formatoNumero.format(n)}` : formatoNumero.format(n));
  const unidad = (n: number) => (n === 1 ? 'carácter' : 'caracteres');
  const mensajes: MensajesCampo = {
    obligatorio: `El campo ${e} es obligatorio.`,
    tipo:
      d.tipo === 'number'
        ? `${e} debe ser un número${d.entero ? ' entero' : ''}.`
        : d.tipo === 'boolean'
          ? `${e} debe ser sí o no.`
          : d.tipo === 'array'
            ? `${e} debe ser una lista.`
            : `${e} debe ser texto.`,
  };
  if (d.minimo !== undefined) {
    mensajes.minimo =
      d.tipo === 'string'
        ? `${e} debe tener al menos ${d.minimo} ${unidad(d.minimo)}.`
        : d.tipo === 'array'
          ? `${e} debe tener al menos ${d.minimo} elemento(s).`
          : `${e} debe ser mayor o igual a ${num(d.minimo)}.`;
  }
  if (d.maximo !== undefined) {
    mensajes.maximo =
      d.tipo === 'string'
        ? `${e} admite como máximo ${d.maximo} ${unidad(d.maximo)}.`
        : d.tipo === 'array'
          ? `${e} admite como máximo ${d.maximo} elemento(s).`
          : `${e} debe ser menor o igual a ${num(d.maximo)}.`;
  }
  if (d.opciones) mensajes.formato = `Selecciona una opción válida en ${e}.`;
  if (d.paso) mensajes.formato = `${e} debe ir en incrementos de ${num(d.paso)}.`;
  return mensajes;
}

/** Crea un constructor de reglas tipado para un formulario. Los mensajes por defecto se pueden sobrescribir. */
export function definirCampos<V extends Valores, C = undefined>() {
  return (definicion: DefinicionCampo<V, C>): ReglaCampo<V, C> => ({
    ...definicion,
    mensajes: { ...mensajesPorDefecto(definicion), ...definicion.mensajes },
  });
}
