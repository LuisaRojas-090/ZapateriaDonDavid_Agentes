/**
 * Campos dirigidos por reglas: enlaza los esquemas de validación del dominio
 * (`src/dominio/validacion/esquemas`) con los controles visuales. La etiqueta, el asterisco,
 * los límites, el placeholder, la ayuda y el mensaje de error salen de la regla, nunca de la pantalla.
 */
import { useCallback, useMemo, useState } from 'react';
import {
  esObligatorio,
  validarCampo,
  validarFormulario,
  type EsquemaFormulario,
  type ReglaCampo,
  type Valores,
} from '@/dominio';

type Nombre<V> = keyof V & string;

export interface OpcionesFormularioReglas<V extends Valores, C> {
  esquema: EsquemaFormulario<V, C>;
  valoresIniciales: V;
  contexto: C;
  /** Validar en cada cambio una vez que el campo fue tocado (por defecto `true`). */
  validarAlCambiar?: boolean;
}

/** Atributos del `<input>`/`<textarea>` derivados del tipo de control de la regla. */
function atributosControl<V extends Valores, C>(regla: ReglaCampo<V, C>) {
  const texto = regla.tipo === 'string';
  const base = {
    placeholder: regla.placeholder,
    readOnly: regla.calculado || undefined,
    minLength: texto ? regla.minimo : undefined,
    maxLength: texto ? regla.maximo : undefined,
  };
  switch (regla.control) {
    case 'correo':
      return { ...base, type: 'email', inputMode: 'email' as const, autoComplete: 'email' };
    case 'telefono':
      return { ...base, type: 'tel', inputMode: 'numeric' as const, autoComplete: 'tel' };
    case 'contrasena':
      return { ...base, type: 'password', autoComplete: 'current-password' };
    case 'numero':
      return {
        ...base,
        type: 'number',
        inputMode: regla.entero ? ('numeric' as const) : ('decimal' as const),
        min: regla.minimo,
        max: regla.maximo,
        step: regla.paso ?? (regla.entero ? 1 : 'any'),
      };
    case 'moneda':
      return { ...base, type: 'text', inputMode: 'decimal' as const, prefijo: '$', sufijo: 'MXN' };
    case 'fecha':
      return { ...base, type: 'date' };
    case 'url':
      return { ...base, type: 'url', inputMode: 'url' as const };
    case 'buscador':
      return { ...base, type: 'search', icono: 'search' };
    default:
      return { ...base, type: 'text' };
  }
}

/**
 * Estado de formulario validado con el esquema del dominio.
 * - `campo(nombre)` → props listas para `<CampoTexto {...campo('nombre')} />`
 * - `casilla(nombre)` → props para `<CasillaVerificacion />`
 * - `selector(nombre)` → props para `<Selector opciones={...} />`
 * - `enviar(fn)` valida todo y solo llama a `fn` si no hay errores.
 */
export function useFormularioReglas<V extends Valores, C>({
  esquema,
  valoresIniciales,
  contexto,
  validarAlCambiar = true,
}: OpcionesFormularioReglas<V, C>) {
  const [valores, setValores] = useState<V>(valoresIniciales);
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [tocados, setTocados] = useState<Record<string, boolean>>({});
  const [enviando, setEnviando] = useState(false);

  const reglas = useMemo(() => new Map(esquema.campos.map((r) => [r.identificador, r])), [esquema]);

  const validarUno = useCallback(
    (nombre: Nombre<V>, nuevos: V) => {
      const regla = reglas.get(nombre);
      if (!regla) return;
      const mensaje = validarCampo(regla, nuevos, contexto);
      setErrores((prev) => {
        if (!mensaje && !prev[nombre]) return prev;
        const copia = { ...prev };
        if (mensaje) copia[nombre] = mensaje;
        else delete copia[nombre];
        return copia;
      });
    },
    [reglas, contexto],
  );

  const asignar = useCallback(
    (nombre: Nombre<V>, valor: unknown, validarYa = false) => {
      const nuevos = { ...valores, [nombre]: valor } as V;
      setValores(nuevos);
      if (validarYa) setTocados((prev) => (prev[nombre] ? prev : { ...prev, [nombre]: true }));
      if (validarYa || (validarAlCambiar && tocados[nombre])) validarUno(nombre, nuevos);
    },
    [valores, tocados, validarAlCambiar, validarUno],
  );

  const tocar = useCallback(
    (nombre: Nombre<V>) => {
      setTocados((prev) => (prev[nombre] ? prev : { ...prev, [nombre]: true }));
      validarUno(nombre, valores);
    },
    [validarUno, valores],
  );

  const validarTodo = useCallback(() => {
    const resultado = validarFormulario(esquema, valores, contexto);
    setErrores(resultado.errores);
    setTocados(Object.fromEntries(esquema.campos.map((r) => [r.identificador, true])));
    return resultado;
  }, [esquema, valores, contexto]);

  function reglaObligatoria(nombre: Nombre<V>): ReglaCampo<V, C> {
    const regla = reglas.get(nombre);
    if (!regla) throw new Error(`El formulario ${esquema.id} no tiene el campo «${nombre}».`);
    return regla;
  }

  function comunes(nombre: Nombre<V>) {
    const regla = reglaObligatoria(nombre);
    return {
      id: `${esquema.id}-${nombre}`,
      name: nombre,
      etiqueta: regla.etiqueta,
      obligatorio: esObligatorio(regla, valores, contexto),
      ayuda: regla.ayuda,
      error: errores[nombre] ?? null,
    };
  }

  /** Props para `CampoTexto` (texto, correo, teléfono, contraseña, área, número, moneda, fecha, url). */
  function campo(nombre: Nombre<V>) {
    const regla = reglaObligatoria(nombre);
    const valor = valores[nombre];
    return {
      ...comunes(nombre),
      ...atributosControl(regla),
      multilinea: regla.control === 'area' ? (true as const) : undefined,
      value: valor === undefined || valor === null ? '' : String(valor),
      onChange: (e: { target: { value: string } }) => asignar(nombre, e.target.value),
      onBlur: () => tocar(nombre),
    };
  }

  /** Props para `CasillaVerificacion` (control `interruptor`). */
  function casilla(nombre: Nombre<V>) {
    const { obligatorio: _o, ayuda, ...resto } = comunes(nombre);
    void _o;
    return {
      ...resto,
      descripcion: ayuda,
      estilo: 'interruptor' as const,
      checked: Boolean(valores[nombre]),
      onCambio: (marcado: boolean) => asignar(nombre, marcado, true),
    };
  }

  /** Props para `Selector`. Las opciones se construyen con `regla.opciones` o se pasan desde la pantalla. */
  function selector(nombre: Nombre<V>) {
    const regla = reglaObligatoria(nombre);
    const valor = valores[nombre];
    return {
      ...comunes(nombre),
      placeholder: regla.placeholder,
      valor: valor === undefined || valor === null || valor === '' ? null : String(valor),
      onCambio: (nuevo: string | null) => asignar(nombre, nuevo ?? '', true),
      onBlur: () => tocar(nombre),
    };
  }

  /** Valida todo; si es válido ejecuta `accion` mostrando estado de envío. */
  function enviar(accion: (valores: V) => unknown) {
    return async (evento?: { preventDefault: () => void }) => {
      evento?.preventDefault();
      if (enviando) return;
      if (!validarTodo().esValido) return;
      setEnviando(true);
      try {
        await accion(valores);
      } finally {
        setEnviando(false);
      }
    };
  }

  function reiniciar(nuevos: V = valoresIniciales) {
    setValores(nuevos);
    setErrores({});
    setTocados({});
  }

  return {
    valores,
    errores,
    tocados,
    enviando,
    esValido: Object.keys(errores).length === 0,
    asignar,
    tocar,
    validarTodo,
    /** Asigna errores devueltos por el servidor (409, 422) a los campos. */
    asignarErrores: setErrores,
    reiniciar,
    campo,
    casilla,
    selector,
    enviar,
  };
}

/** Opciones de selector a partir de `regla.opciones` con etiquetas legibles opcionales. */
export function opcionesDesdeRegla(
  regla: Pick<ReglaCampo, 'opciones'>,
  etiquetas: Record<string, string> = {},
): { valor: string; etiqueta: string }[] {
  return (regla.opciones ?? []).map((valor) => ({ valor, etiqueta: etiquetas[valor] ?? valor }));
}
