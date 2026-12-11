/**
 * Controladores HTTP del corte de caja y los informes tabulares (agente 08).
 * Sin SQL ni reglas de negocio. Los errores los traduce el manejador global (agente 09).
 */
import type { Request, RequestHandler } from 'express';
import type { CasosUsoReportes, ConsultaInforme } from '../../aplicacion/casos-uso/reportes/index.js';
import { ErrorRecursoNoEncontrado, ErrorValidacion } from '../../dominio/index.js';
import {
  contextoDe,
  idDe,
  paginacionDe,
  responder,
  responderListado,
  sinIndefinidos,
  textoConsulta,
  todasLasPaginas,
  uuidConsulta,
} from './consulta.js';

function consultaInforme(req: Request): ConsultaInforme {
  return sinIndefinidos({
    sucursal_id: uuidConsulta(req, 'sucursal_id'),
    desde: textoConsulta(req, 'desde'),
    hasta: textoConsulta(req, 'hasta'),
  });
}

export class CajaControlador {
  constructor(private readonly casos: CasosUsoReportes['caja']) {}

  /** GET /api/caja/corte?fecha=AAAA-MM-DD&sucursal_id= → vista previa (sucursal o consolidado). */
  consultar: RequestHandler = async (req, res) => {
    const consulta = sinIndefinidos({
      fecha: textoConsulta(req, 'fecha'),
      sucursal_id: uuidConsulta(req, 'sucursal_id'),
    });
    responder(res, 200, await this.casos.consultar(contextoDe(req), consulta));
  };

  /** POST /api/caja/corte/cerrar { fecha?, sucursal_id? } → 201 con la instantánea guardada. */
  cerrar: RequestHandler = async (req, res) => {
    responder(res, 201, await this.casos.cerrar(contextoDe(req), req.body));
  };
}

export class InformesControlador {
  constructor(private readonly casos: CasosUsoReportes['informes']) {}

  /** GET /api/informes/ventas-periodo?desde=&hasta=&sucursal_id=&pagina=&por_pagina= */
  ventasPeriodo: RequestHandler = async (req, res) => {
    responderListado(res, await this.casos.ventasPorPeriodo(contextoDe(req), consultaInforme(req), paginacionDe(req)));
  };

  /** GET /api/informes/ventas-vendedor?desde=&hasta=&sucursal_id=&pagina=&por_pagina= */
  ventasVendedor: RequestHandler = async (req, res) => {
    responderListado(res, await this.casos.ventasPorVendedor(contextoDe(req), consultaInforme(req), paginacionDe(req)));
  };

  /** GET /api/informes/ventas-producto?desde=&hasta=&sucursal_id=&pagina=&por_pagina= */
  ventasProducto: RequestHandler = async (req, res) => {
    responderListado(res, await this.casos.ventasPorProducto(contextoDe(req), consultaInforme(req), paginacionDe(req)));
  };

  /** GET /api/informes/rotacion-inventario?clasificacion=MAYOR|MENOR&desde=&hasta=&sucursal_id= */
  rotacionInventario: RequestHandler = async (req, res) => {
    const consulta = sinIndefinidos({
      ...consultaInforme(req),
      clasificacion: textoConsulta(req, 'clasificacion')?.toUpperCase(),
    });
    responderListado(res, await this.casos.rotacionInventario(contextoDe(req), consulta, paginacionDe(req)));
  };
}

// ════════════════════════════════════════════════════════════════════════════════════════
// Endpoints con la forma que consume el frontend (`CorteCaja` e `InformeTabular`).
// ════════════════════════════════════════════════════════════════════════════════════════

type CorteSucursal = Awaited<ReturnType<CasosUsoReportes['caja']['consultar']>>['sucursales'][number];

/**
 * Corte cerrado → entidad `CorteCaja` del frontend. El backend no guarda el efectivo contado
 * ni observaciones: solo se devuelven en la respuesta del cierre (eco de lo capturado); en las
 * consultas posteriores llegan como `null`.
 */
function corteParaFrontend(
  sucursal: CorteSucursal,
  arqueo: { efectivo_contado: number | null; observaciones: string | null } = { efectivo_contado: null, observaciones: null },
) {
  const cerrado = sucursal.corte_cerrado;
  if (!cerrado) return null;
  const esperado = sucursal.efectivo_esperado_en_caja;
  return {
    id: cerrado.id,
    sucursal_id: cerrado.sucursal_id,
    usuario_id: cerrado.usuario_id,
    fecha_corte: cerrado.fecha_corte,
    numero_ventas: cerrado.numero_ventas,
    total_efectivo: cerrado.total_efectivo,
    total_transferencia: cerrado.total_transferencia,
    total_terminal: cerrado.total_terminal,
    total_abonos: cerrado.total_abonos,
    total_devoluciones: cerrado.total_devoluciones,
    total_neto: cerrado.total_neto,
    efectivo_esperado: esperado,
    efectivo_contado: arqueo.efectivo_contado,
    diferencia: arqueo.efectivo_contado === null ? null : Math.round((arqueo.efectivo_contado - esperado) * 100) / 100,
    observaciones: arqueo.observaciones,
    cerrado_en: cerrado.cerrado_en,
  };
}

const PATRON_FECHA = /^\d{4}-\d{2}-\d{2}$/;
const DIAS_MAXIMOS_LISTADO_CORTES = 92;

/** Hoy en America/Mexico_City (UTC−6, sin horario de verano) como `AAAA-MM-DD`. */
function hoyNegocio(): string {
  return new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function sumarDias(fecha: string, dias: number): string {
  const d = new Date(`${fecha}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

export class CortesCajaControlador {
  constructor(private readonly casos: CasosUsoReportes['caja']) {}

  /** POST /api/cortes-caja { sucursal_id, fecha_corte, efectivo_contado, observaciones } → 201 */
  cerrar: RequestHandler = async (req, res) => {
    const cuerpo = (typeof req.body === 'object' && req.body !== null ? req.body : {}) as Record<string, unknown>;
    const sucursal = await this.casos.cerrar(contextoDe(req), sinIndefinidos({
      fecha: cuerpo['fecha_corte'] ?? cuerpo['fecha'],
      sucursal_id: cuerpo['sucursal_id'],
    }));
    const contado = Number(cuerpo['efectivo_contado']);
    const observaciones = typeof cuerpo['observaciones'] === 'string' && cuerpo['observaciones'].trim() ? cuerpo['observaciones'].trim() : null;
    responder(res, 201, corteParaFrontend(sucursal, { efectivo_contado: Number.isFinite(contado) ? contado : null, observaciones }));
  };

  /** GET /api/cortes-caja/:sucursal_id/:fecha → 404 si ese día no se ha cerrado. */
  obtener: RequestHandler = async (req, res) => {
    const fecha = String((req.params as Record<string, unknown>)['fecha'] ?? '');
    if (!PATRON_FECHA.test(fecha)) throw new ErrorValidacion('Revisa los filtros.', { fecha: ['Debe ser una fecha AAAA-MM-DD.'] });
    const sucursalId = idDe(req, 'sucursal_id');
    const respuesta = await this.casos.consultar(contextoDe(req), { fecha, sucursal_id: sucursalId });
    const corte = respuesta.sucursales.map((s) => corteParaFrontend(s)).find((c) => c !== null);
    if (!corte) throw new ErrorRecursoNoEncontrado('El corte de caja de ese día aún no se ha cerrado.');
    responder(res, 200, corte);
  };

  /** GET /api/cortes-caja?sucursal_id=&desde=&hasta= → cortes cerrados (máx. 92 días; por omisión los últimos 30). */
  listar: RequestHandler = async (req, res) => {
    const hoy = hoyNegocio();
    const hastaPedido = textoConsulta(req, 'hasta');
    const desdePedido = textoConsulta(req, 'desde');
    for (const [campo, valor] of [['desde', desdePedido], ['hasta', hastaPedido]] as const) {
      if (valor !== undefined && !PATRON_FECHA.test(valor)) {
        throw new ErrorValidacion('Revisa los filtros.', { [campo]: ['Debe ser una fecha AAAA-MM-DD.'] });
      }
    }
    const hasta = hastaPedido && hastaPedido < hoy ? hastaPedido : hoy;
    const desde = desdePedido ?? sumarDias(hasta, -29);
    if (desde > hasta) throw new ErrorValidacion('Revisa los filtros.', { desde: ['La fecha inicial debe ser anterior o igual a la final.'] });
    if (desde < sumarDias(hasta, -(DIAS_MAXIMOS_LISTADO_CORTES - 1))) {
      throw new ErrorValidacion('Revisa los filtros.', { desde: [`El periodo no puede superar ${DIAS_MAXIMOS_LISTADO_CORTES} días.`] });
    }
    const contexto = contextoDe(req);
    const sucursalId = uuidConsulta(req, 'sucursal_id');
    const cortes: NonNullable<ReturnType<typeof corteParaFrontend>>[] = [];
    for (let dia = hasta; dia >= desde; dia = sumarDias(dia, -1)) {
      const respuesta = await this.casos.consultar(contexto, sinIndefinidos({ fecha: dia, sucursal_id: sucursalId }));
      for (const sucursal of respuesta.sucursales) {
        const corte = corteParaFrontend(sucursal);
        if (corte) cortes.push(corte);
      }
    }
    responder(res, 200, cortes);
  };
}

type TipoColumna = 'texto' | 'entero' | 'moneda' | 'fecha' | 'porcentaje';
interface Columna {
  clave: string;
  etiqueta: string;
  tipo: TipoColumna;
  /** Se suma en la fila de totales. */
  suma?: boolean;
}
type Fila = Record<string, string | number>;

const COL_SUCURSAL: Columna = { clave: 'nombre_sucursal', etiqueta: 'Sucursal', tipo: 'texto' };
const COL_VENTAS: Columna = { clave: 'numero_ventas', etiqueta: 'Ventas', tipo: 'entero', suma: true };
const COL_PARES: Columna = { clave: 'pares_vendidos', etiqueta: 'Pares', tipo: 'entero', suma: true };
const COL_SUBTOTAL: Columna = { clave: 'subtotal', etiqueta: 'Subtotal', tipo: 'moneda', suma: true };
const COL_DESCUENTO: Columna = { clave: 'descuento', etiqueta: 'Descuento', tipo: 'moneda', suma: true };
const COL_TOTAL: Columna = { clave: 'total', etiqueta: 'Total', tipo: 'moneda', suma: true };
const COLS_PRODUCTO: Columna[] = [
  { clave: 'marca', etiqueta: 'Marca', tipo: 'texto' },
  { clave: 'modelo', etiqueta: 'Modelo', tipo: 'texto' },
  { clave: 'color', etiqueta: 'Color', tipo: 'texto' },
  { clave: 'talla', etiqueta: 'Talla', tipo: 'texto' },
];

function aFila(origen: object, columnas: readonly Columna[]): Fila {
  const registro = origen as Record<string, unknown>;
  return Object.fromEntries(
    columnas.map(({ clave }) => {
      const valor = registro[clave];
      if (typeof valor === 'number' || typeof valor === 'string') return [clave, valor];
      if (valor instanceof Date) return [clave, valor.toISOString()];
      return [clave, valor === null || valor === undefined ? '' : String(valor)];
    }),
  );
}

function totalesDe(filas: readonly Fila[], columnas: readonly Columna[]): Fila | null {
  if (!columnas.some((c) => c.suma) || filas.length === 0) return null;
  const [primera] = columnas;
  const totales: Fila = primera ? { [primera.clave]: 'Total' } : {};
  for (const columna of columnas.filter((c) => c.suma)) {
    const suma = filas.reduce((acumulado, fila) => acumulado + (typeof fila[columna.clave] === 'number' ? (fila[columna.clave] as number) : 0), 0);
    totales[columna.clave] = columna.tipo === 'moneda' ? Math.round(suma * 100) / 100 : suma;
  }
  return totales;
}

const TITULOS_INFORME: Record<string, string> = {
  VENTAS_PERIODO: 'Ventas por día',
  VENTAS_SUCURSAL: 'Ventas por sucursal',
  VENTAS_VENDEDOR: 'Ventas por vendedor',
  VENTAS_PRODUCTO: 'Ventas por producto',
  ROTACION: 'Rotación de inventario',
};

/**
 * GET /api/informes?tipo_informe=&fecha_inicio=&fecha_fin=&sucursal_id=&vendedor_id=
 * → `{ titulo, columnas, filas, totales, generado_en }` a partir de los informes existentes.
 */
export class InformeTabularControlador {
  constructor(private readonly casos: CasosUsoReportes['informes']) {}

  generar: RequestHandler = async (req, res) => {
    const tipo = textoConsulta(req, 'tipo_informe')?.toUpperCase() ?? '';
    const titulo = TITULOS_INFORME[tipo];
    if (!titulo) {
      throw new ErrorValidacion('Revisa los filtros.', { tipo_informe: [`Debe ser uno de: ${Object.keys(TITULOS_INFORME).join(', ')}.`] });
    }
    const contexto = contextoDe(req);
    const consulta = sinIndefinidos({
      sucursal_id: uuidConsulta(req, 'sucursal_id'),
      desde: textoConsulta(req, 'fecha_inicio') ?? textoConsulta(req, 'desde'),
      hasta: textoConsulta(req, 'fecha_fin') ?? textoConsulta(req, 'hasta'),
    });

    let columnas: Columna[];
    let filas: Fila[];
    switch (tipo) {
      case 'VENTAS_PERIODO': {
        columnas = [{ clave: 'fecha', etiqueta: 'Fecha', tipo: 'fecha' }, COL_SUCURSAL, COL_VENTAS, COL_PARES, COL_SUBTOTAL, COL_DESCUENTO, COL_TOTAL];
        const datos = await todasLasPaginas((p) => this.casos.ventasPorPeriodo(contexto, consulta, p));
        filas = datos.map((d) => aFila(d, columnas));
        break;
      }
      case 'VENTAS_SUCURSAL': {
        columnas = [COL_SUCURSAL, COL_VENTAS, COL_PARES, COL_SUBTOTAL, COL_DESCUENTO, COL_TOTAL];
        const datos = await todasLasPaginas((p) => this.casos.ventasPorPeriodo(contexto, consulta, p));
        const porSucursal = new Map<string, Fila>();
        for (const d of datos) {
          const fila = porSucursal.get(d.sucursal_id) ?? { nombre_sucursal: d.nombre_sucursal, numero_ventas: 0, pares_vendidos: 0, subtotal: 0, descuento: 0, total: 0 };
          for (const clave of ['numero_ventas', 'pares_vendidos', 'subtotal', 'descuento', 'total'] as const) {
            fila[clave] = Math.round(((fila[clave] as number) + d[clave]) * 100) / 100;
          }
          porSucursal.set(d.sucursal_id, fila);
        }
        filas = [...porSucursal.values()];
        break;
      }
      case 'VENTAS_VENDEDOR': {
        columnas = [
          { clave: 'nombre_vendedor', etiqueta: 'Vendedor', tipo: 'texto' },
          COL_SUCURSAL,
          COL_VENTAS,
          COL_PARES,
          COL_TOTAL,
          { clave: 'ticket_promedio', etiqueta: 'Ticket promedio', tipo: 'moneda' },
        ];
        const vendedorId = uuidConsulta(req, 'vendedor_id');
        const datos = await todasLasPaginas((p) => this.casos.ventasPorVendedor(contexto, consulta, p));
        filas = datos.filter((d) => !vendedorId || d.vendedor_id === vendedorId).map((d) => aFila(d, columnas));
        break;
      }
      case 'VENTAS_PRODUCTO': {
        columnas = [
          ...COLS_PRODUCTO,
          { clave: 'unidades', etiqueta: 'Unidades', tipo: 'entero', suma: true },
          COL_TOTAL,
          { clave: 'margen_utilidad', etiqueta: 'Margen', tipo: 'moneda', suma: true },
        ];
        const datos = await todasLasPaginas((p) => this.casos.ventasPorProducto(contexto, consulta, p));
        filas = datos.map((d) => aFila(d, columnas));
        break;
      }
      default: {
        columnas = [
          ...COLS_PRODUCTO,
          { clave: 'existencia_actual', etiqueta: 'Existencia', tipo: 'entero', suma: true },
          { clave: 'unidades_vendidas', etiqueta: 'Vendidas', tipo: 'entero', suma: true },
          { clave: 'indice_rotacion', etiqueta: 'Índice de rotación', tipo: 'texto' },
          { clave: 'ultima_venta', etiqueta: 'Última venta', tipo: 'fecha' },
          { clave: 'dias_sin_venta', etiqueta: 'Días sin venta', tipo: 'entero' },
        ];
        const datos = await todasLasPaginas((p) => this.casos.rotacionInventario(contexto, consulta, p));
        filas = datos.map((d) => aFila(d, columnas));
      }
    }

    responder(res, 200, {
      titulo,
      columnas: columnas.map(({ clave, etiqueta, tipo: tipoColumna }) => ({ clave, etiqueta, tipo: tipoColumna })),
      filas,
      totales: totalesDe(filas, columnas),
      generado_en: new Date().toISOString(),
    });
  };
}
