/**
 * Constructores de reglas de campo con mensajes en español uniformes.
 * Cada mensaje se puede sobrescribir cuando el formulario necesita un texto específico.
 */
import { tieneMaximoDosDecimales } from '../comunes/dinero.js';
import type { EsquemaFormulario, MensajesRegla, ReglaCampo } from './motor_validacion.js';

interface OpcionesBase {
  etiqueta: string;
  obligatorio?: boolean;
  mensajes?: Partial<MensajesRegla>;
}

const obligatorioPorDefecto = (etiqueta: string): string => `El campo «${etiqueta}» es obligatorio.`;

export function texto(
  identificador: string,
  opciones: OpcionesBase & { minimo?: number; maximo?: number; formato?: RegExp | ((v: unknown) => boolean) },
): ReglaCampo {
  const { etiqueta, minimo, maximo, formato } = opciones;
  const regla: ReglaCampo = {
    identificador,
    etiqueta,
    tipo: 'string',
    obligatorio: opciones.obligatorio ?? true,
    mensajes: {
      obligatorio: obligatorioPorDefecto(etiqueta),
      tipo: `El campo «${etiqueta}» debe ser texto.`,
      ...(minimo !== undefined && { minimo: `El campo «${etiqueta}» debe tener al menos ${minimo} caracteres.` }),
      ...(maximo !== undefined && { maximo: `El campo «${etiqueta}» no debe exceder ${maximo} caracteres.` }),
      ...(formato !== undefined && { formato: `El campo «${etiqueta}» no tiene un formato válido.` }),
      ...opciones.mensajes,
    },
  };
  if (minimo !== undefined) regla.minimo = minimo;
  if (maximo !== undefined) regla.maximo = maximo;
  if (formato !== undefined) regla.formato = formato;
  return regla;
}

export function numero(
  identificador: string,
  opciones: OpcionesBase & {
    minimo?: number;
    maximo?: number;
    entero?: boolean;
    formato?: (v: unknown) => boolean;
  },
): ReglaCampo {
  const { etiqueta, minimo, maximo, entero, formato } = opciones;
  const regla: ReglaCampo = {
    identificador,
    etiqueta,
    tipo: 'number',
    obligatorio: opciones.obligatorio ?? true,
    mensajes: {
      obligatorio: obligatorioPorDefecto(etiqueta),
      tipo: entero
        ? `El campo «${etiqueta}» debe ser un número entero.`
        : `El campo «${etiqueta}» debe ser un número.`,
      ...(minimo !== undefined && { minimo: `El campo «${etiqueta}» debe ser mayor o igual a ${minimo}.` }),
      ...(maximo !== undefined && { maximo: `El campo «${etiqueta}» debe ser menor o igual a ${maximo}.` }),
      ...(formato !== undefined && { formato: `El campo «${etiqueta}» no tiene un formato válido.` }),
      ...opciones.mensajes,
    },
  };
  if (entero) regla.entero = true;
  if (minimo !== undefined) regla.minimo = minimo;
  if (maximo !== undefined) regla.maximo = maximo;
  if (formato !== undefined) regla.formato = formato;
  return regla;
}

/** Monto en pesos con máximo 2 decimales. Exige > 0 salvo que `permitirCero` sea `true`. */
export function monto(
  identificador: string,
  opciones: OpcionesBase & { permitirCero?: boolean; maximo?: number },
): ReglaCampo {
  const { etiqueta } = opciones;
  const maximo = opciones.maximo ?? 999_999.99;
  return numero(identificador, {
    etiqueta,
    obligatorio: opciones.obligatorio ?? true,
    minimo: 0,
    maximo,
    formato: (valor) =>
      typeof valor === 'number' && tieneMaximoDosDecimales(valor) && (opciones.permitirCero === true || valor > 0),
    mensajes: {
      minimo: `El campo «${etiqueta}» no puede ser negativo.`,
      maximo: `El campo «${etiqueta}» no debe exceder $${maximo.toLocaleString('es-MX')}.`,
      formato: opciones.permitirCero
        ? `El campo «${etiqueta}» debe tener como máximo 2 decimales.`
        : `El campo «${etiqueta}» debe ser mayor a 0 y tener como máximo 2 decimales.`,
      ...opciones.mensajes,
    },
  });
}

export function booleano(identificador: string, opciones: OpcionesBase): ReglaCampo {
  const { etiqueta } = opciones;
  return {
    identificador,
    etiqueta,
    tipo: 'boolean',
    obligatorio: opciones.obligatorio ?? true,
    mensajes: {
      obligatorio: obligatorioPorDefecto(etiqueta),
      tipo: `El campo «${etiqueta}» debe ser verdadero o falso.`,
      ...opciones.mensajes,
    },
  };
}

export function opcion<T extends string>(
  identificador: string,
  valores: readonly T[],
  opciones: OpcionesBase,
): ReglaCampo {
  return texto(identificador, {
    ...opciones,
    formato: (valor) => typeof valor === 'string' && (valores as readonly string[]).includes(valor),
    mensajes: {
      formato: `El campo «${opciones.etiqueta}» debe ser uno de: ${valores.join(', ')}.`,
      ...opciones.mensajes,
    },
  });
}

export function arreglo(
  identificador: string,
  opciones: OpcionesBase & { minimo?: number; maximo?: number; elementos?: EsquemaFormulario },
): ReglaCampo {
  const { etiqueta, minimo, maximo, elementos } = opciones;
  const regla: ReglaCampo = {
    identificador,
    etiqueta,
    tipo: 'array',
    obligatorio: opciones.obligatorio ?? true,
    mensajes: {
      obligatorio: obligatorioPorDefecto(etiqueta),
      tipo: `El campo «${etiqueta}» debe ser una lista.`,
      ...(minimo !== undefined && { minimo: `El campo «${etiqueta}» debe tener al menos ${minimo} elemento(s).` }),
      ...(maximo !== undefined && { maximo: `El campo «${etiqueta}» no debe tener más de ${maximo} elementos.` }),
      ...opciones.mensajes,
    },
  };
  if (minimo !== undefined) regla.minimo = minimo;
  if (maximo !== undefined) regla.maximo = maximo;
  if (elementos !== undefined) regla.elementos = elementos;
  return regla;
}

export function objeto(identificador: string, opciones: OpcionesBase): ReglaCampo {
  const { etiqueta } = opciones;
  return {
    identificador,
    etiqueta,
    tipo: 'object',
    obligatorio: opciones.obligatorio ?? true,
    mensajes: {
      obligatorio: obligatorioPorDefecto(etiqueta),
      tipo: `El campo «${etiqueta}» debe ser un objeto.`,
      ...opciones.mensajes,
    },
  };
}
