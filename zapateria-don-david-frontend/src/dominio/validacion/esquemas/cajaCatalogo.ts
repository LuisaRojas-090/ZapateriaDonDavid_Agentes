import { diasEntre } from '../../comun/fechas';
import type { FechaCorta } from '../../comun/tipos';
import { TIPOS_INFORME } from '../../entidades/Informe';
import { calcularDiferenciaCaja } from '../../reglas/caja';
import { REGLAS_NEGOCIO } from '../../reglas/constantes';
import { LIMITES_MONTO, LIMITES_TALLA, MENSAJE_MONTO, MENSAJE_TALLA, esFechaValida, esMontoValido } from '../formatos';
import { convertirValor, definirCampos } from '../motor';
import type { EsquemaFormulario } from '../tipos';

type Num = number | string | null;
const MENSAJE_FECHA = 'Escribe una fecha válida.';
const noFutura = (valor: unknown, hoy: FechaCorta) => (String(valor) > hoy ? 'La fecha no puede ser futura.' : null);

// ---------------------------------------------------------------------------
// F16 · Corte de caja
// ---------------------------------------------------------------------------

export type ValoresCorteCaja = {
  sucursal_id: string;
  fecha_corte: string;
  efectivo_contado: Num;
  observaciones?: string | null;
};

export type ContextoCorteCaja = {
  hoy: FechaCorta;
  efectivo_esperado: number;
  /** ¿Ya existe un corte cerrado para esa sucursal y fecha? */
  corte_existente: boolean;
};

const f16 = definirCampos<ValoresCorteCaja, ContextoCorteCaja>();

const hayDiferencia = (v: ValoresCorteCaja, c: ContextoCorteCaja) => {
  const contado = convertirValor({ tipo: 'number' }, v.efectivo_contado);
  return typeof contado === 'number' && calcularDiferenciaCaja(contado, c.efectivo_esperado) !== 0;
};

export const ESQUEMA_CORTE_CAJA: EsquemaFormulario<ValoresCorteCaja, ContextoCorteCaja> = {
  id: 'F16',
  nombre: 'Corte de caja',
  campos: [
    f16({
      identificador: 'sucursal_id',
      etiqueta: 'Sucursal',
      tipo: 'string',
      control: 'selector',
      obligatorio: true,
      placeholder: 'Selecciona una sucursal',
      ayuda: 'Corte de una sola sucursal.',
    }),
    f16({
      identificador: 'fecha_corte',
      etiqueta: 'Fecha del corte',
      tipo: 'string',
      control: 'fecha',
      obligatorio: true,
      formato: esFechaValida,
      placeholder: 'dd/mm/aaaa',
      ayuda: 'Por defecto, la fecha de hoy.',
      mensajes: { formato: MENSAJE_FECHA },
      reglasCruzadas: [
        (valor, _v, c) => noFutura(valor, c.hoy),
        (_valor, _v, c) => (c.corte_existente ? 'Ya existe un corte cerrado para esta sucursal en esa fecha.' : null),
      ],
    }),
    f16({
      identificador: 'efectivo_contado',
      etiqueta: 'Efectivo contado en caja',
      tipo: 'number',
      control: 'moneda',
      obligatorio: true,
      minimo: 0,
      maximo: LIMITES_MONTO.maximo,
      formato: esMontoValido,
      placeholder: '0.00',
      ayuda: 'Cuenta el efectivo físico antes de cerrar.',
      mensajes: { formato: MENSAJE_MONTO },
    }),
    f16({
      identificador: 'observaciones',
      etiqueta: 'Observaciones',
      tipo: 'string',
      control: 'area',
      obligatorio: hayDiferencia,
      minimo: 0,
      maximo: 300,
      placeholder: 'Ej. Faltante por cambio mal entregado',
      ayuda: 'Explica cualquier diferencia.',
      mensajes: { obligatorio: 'Hay diferencia entre el efectivo contado y el esperado: explica el motivo.' },
    }),
  ],
};

// ---------------------------------------------------------------------------
// F17 · Filtros de informes tabulares
// ---------------------------------------------------------------------------

export type ValoresFiltrosInforme = {
  tipo_informe: string;
  fecha_inicio: string;
  fecha_fin: string;
  sucursal_id?: string | null;
  vendedor_id?: string | null;
};

export type ContextoFiltrosInforme = { hoy: FechaCorta };

const f17 = definirCampos<ValoresFiltrosInforme, ContextoFiltrosInforme>();

export const ESQUEMA_FILTROS_INFORME: EsquemaFormulario<ValoresFiltrosInforme, ContextoFiltrosInforme> = {
  id: 'F17',
  nombre: 'Filtros de informes',
  campos: [
    f17({
      identificador: 'tipo_informe',
      etiqueta: 'Tipo de informe',
      tipo: 'string',
      control: 'selector',
      obligatorio: true,
      opciones: TIPOS_INFORME,
      placeholder: 'Selecciona un informe',
      ayuda: 'Todos los informes se muestran en tablas.',
    }),
    f17({
      identificador: 'fecha_inicio',
      etiqueta: 'Desde',
      tipo: 'string',
      control: 'fecha',
      obligatorio: true,
      formato: esFechaValida,
      placeholder: 'dd/mm/aaaa',
      ayuda: 'Inicio del periodo.',
      mensajes: { formato: MENSAJE_FECHA },
      reglasCruzadas: [(valor, _v, c) => noFutura(valor, c.hoy)],
    }),
    f17({
      identificador: 'fecha_fin',
      etiqueta: 'Hasta',
      tipo: 'string',
      control: 'fecha',
      obligatorio: true,
      formato: esFechaValida,
      placeholder: 'dd/mm/aaaa',
      ayuda: 'Fin del periodo.',
      mensajes: { formato: MENSAJE_FECHA },
      reglasCruzadas: [
        (valor, _v, c) => noFutura(valor, c.hoy),
        (valor, v) =>
          esFechaValida(v.fecha_inicio) && String(valor) < v.fecha_inicio
            ? 'La fecha final no puede ser anterior a la inicial.'
            : null,
        (valor, v) =>
          esFechaValida(v.fecha_inicio) && diasEntre(v.fecha_inicio, String(valor)) > REGLAS_NEGOCIO.DIAS_MAX_RANGO_INFORME
            ? `El periodo no puede superar ${REGLAS_NEGOCIO.DIAS_MAX_RANGO_INFORME} días.`
            : null,
      ],
    }),
    f17({
      identificador: 'sucursal_id',
      etiqueta: 'Sucursal',
      tipo: 'string',
      control: 'selector',
      obligatorio: false,
      placeholder: 'Todas las sucursales',
      ayuda: 'Filtra por tienda.',
    }),
    f17({
      identificador: 'vendedor_id',
      etiqueta: 'Vendedor',
      tipo: 'string',
      control: 'selector',
      obligatorio: false,
      placeholder: 'Todos los vendedores',
      ayuda: 'Filtra por vendedor.',
    }),
  ],
};

// ---------------------------------------------------------------------------
// F18 · Filtros del catálogo público
// ---------------------------------------------------------------------------

export type ValoresFiltrosCatalogo = {
  busqueda?: string;
  marca?: string;
  talla?: Num;
  color?: string;
  sucursal_id?: string;
  solo_ofertas?: boolean;
};

const f18 = definirCampos<ValoresFiltrosCatalogo>();

export const ESQUEMA_FILTROS_CATALOGO: EsquemaFormulario<ValoresFiltrosCatalogo, undefined> = {
  id: 'F18',
  nombre: 'Filtros del catálogo',
  campos: [
    f18({
      identificador: 'busqueda',
      etiqueta: 'Buscar',
      tipo: 'string',
      control: 'texto',
      obligatorio: false,
      minimo: 0,
      maximo: 60,
      placeholder: 'Busca por marca o modelo',
    }),
    f18({
      identificador: 'marca',
      etiqueta: 'Marca',
      tipo: 'string',
      control: 'selector',
      obligatorio: false,
      placeholder: 'Todas las marcas',
    }),
    f18({
      identificador: 'talla',
      etiqueta: 'Talla',
      tipo: 'number',
      control: 'selector',
      obligatorio: false,
      ...LIMITES_TALLA,
      placeholder: 'Todas las tallas',
      ayuda: 'Numeración mexicana.',
      mensajes: { minimo: MENSAJE_TALLA, maximo: MENSAJE_TALLA, formato: MENSAJE_TALLA },
    }),
    f18({
      identificador: 'color',
      etiqueta: 'Color',
      tipo: 'string',
      control: 'selector',
      obligatorio: false,
      placeholder: 'Todos los colores',
    }),
    f18({
      identificador: 'sucursal_id',
      etiqueta: 'Sucursal',
      tipo: 'string',
      control: 'selector',
      obligatorio: false,
      placeholder: 'Todas las sucursales',
      ayuda: 'Muestra la disponibilidad real en esa tienda.',
    }),
    f18({
      identificador: 'solo_ofertas',
      etiqueta: 'Solo ofertas',
      tipo: 'boolean',
      control: 'interruptor',
      obligatorio: false,
      ayuda: 'Muestra solo calzado en promoción.',
    }),
  ],
};
