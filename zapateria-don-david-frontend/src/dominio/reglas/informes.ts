import { aCentavos } from '../comun/dinero';
import { aFechaCorta, estaEnRango } from '../comun/fechas';
import type { Calzado } from '../entidades/Calzado';
import { describirCalzado } from '../entidades/Calzado';
import type { Empleado } from '../entidades/Empleado';
import type { ExistenciaSucursal } from '../entidades/ExistenciaSucursal';
import type { ColumnaInforme, FilaInforme, FiltrosInforme, InformeTabular } from '../entidades/Informe';
import { ETIQUETAS_INFORME } from '../entidades/Informe';
import type { Sucursal } from '../entidades/Sucursal';
import type { Venta } from '../entidades/Venta';

export interface DatosInforme {
  ventas: Venta[];
  sucursales: Sucursal[];
  empleados: Empleado[];
  calzados: Calzado[];
  existencias: ExistenciaSucursal[];
}

interface Acumulado {
  numero_ventas: number;
  pares: number;
  subtotal: number; // centavos
  descuento: number; // centavos
  total: number; // centavos
}

const nuevoAcumulado = (): Acumulado => ({ numero_ventas: 0, pares: 0, subtotal: 0, descuento: 0, total: 0 });

/** Pares netos de un renglón (vendidos − devueltos). */
const paresNetos = (d: Venta['detalles'][number]) => d.cantidad - d.cantidad_devuelta;

const COLUMNAS_IMPORTE: ColumnaInforme[] = [
  { clave: 'numero_ventas', etiqueta: 'Ventas', tipo: 'entero' },
  { clave: 'pares', etiqueta: 'Pares', tipo: 'entero' },
  { clave: 'subtotal', etiqueta: 'Subtotal', tipo: 'moneda' },
  { clave: 'descuento', etiqueta: 'Descuentos', tipo: 'moneda' },
  { clave: 'total', etiqueta: 'Total', tipo: 'moneda' },
];

function filaImporte(a: Acumulado): FilaInforme {
  return {
    numero_ventas: a.numero_ventas,
    pares: a.pares,
    subtotal: a.subtotal / 100,
    descuento: a.descuento / 100,
    total: a.total / 100,
  };
}

function agruparVentas(ventas: Venta[], clave: (v: Venta) => string): Map<string, Acumulado> {
  const grupos = new Map<string, Acumulado>();
  for (const v of ventas) {
    const k = clave(v);
    const a = grupos.get(k) ?? nuevoAcumulado();
    a.numero_ventas += 1;
    a.pares += v.detalles.reduce((s, d) => s + d.cantidad, 0);
    a.subtotal += aCentavos(v.subtotal);
    a.descuento += aCentavos(v.descuento);
    a.total += aCentavos(v.total);
    grupos.set(k, a);
  }
  return grupos;
}

function totalesImporte(filas: FilaInforme[], etiqueta: string, claveEtiqueta: string): FilaInforme {
  const sumar = (k: string) => filas.reduce((s, f) => s + aCentavos(Number(f[k] ?? 0)), 0) / 100;
  return {
    [claveEtiqueta]: etiqueta,
    numero_ventas: filas.reduce((s, f) => s + Number(f.numero_ventas ?? 0), 0),
    pares: filas.reduce((s, f) => s + Number(f.pares ?? 0), 0),
    subtotal: sumar('subtotal'),
    descuento: sumar('descuento'),
    total: sumar('total'),
  };
}

/** Clasificación de rotación según pares vendidos en el periodo. */
export function clasificarRotacion(paresVendidos: number, maximo: number): string {
  if (paresVendidos === 0) return 'Sin movimiento';
  if (maximo === 0) return 'Baja';
  const proporcion = paresVendidos / maximo;
  if (proporcion >= 0.6) return 'Alta';
  if (proporcion >= 0.25) return 'Media';
  return 'Baja';
}

/** Construye cualquiera de los 5 informes tabulares a partir de datos ya cargados. */
export function construirInforme(filtros: FiltrosInforme, datos: DatosInforme, generadoEn = new Date().toISOString()): InformeTabular {
  const ventas = datos.ventas.filter(
    (v) =>
      estaEnRango(v.fecha, filtros.fecha_inicio, filtros.fecha_fin) &&
      (!filtros.sucursal_id || v.sucursal_id === filtros.sucursal_id) &&
      (!filtros.vendedor_id || v.vendedor_id === filtros.vendedor_id),
  );
  const nombreSucursal = (id: string) => datos.sucursales.find((s) => s.id === id)?.nombre ?? 'Sucursal desconocida';
  const nombreEmpleado = (id: string) => datos.empleados.find((e) => e.id === id)?.nombre_completo ?? 'Empleado desconocido';

  let columnas: ColumnaInforme[];
  let filas: FilaInforme[];
  let totales: FilaInforme | null;

  switch (filtros.tipo_informe) {
    case 'VENTAS_PERIODO': {
      const grupos = agruparVentas(ventas, (v) => aFechaCorta(v.fecha));
      columnas = [{ clave: 'fecha', etiqueta: 'Fecha', tipo: 'fecha' }, ...COLUMNAS_IMPORTE];
      filas = [...grupos.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([fecha, a]) => ({ fecha, ...filaImporte(a) }));
      totales = totalesImporte(filas, 'Total del periodo', 'fecha');
      break;
    }
    case 'VENTAS_SUCURSAL': {
      const grupos = agruparVentas(ventas, (v) => v.sucursal_id);
      columnas = [{ clave: 'sucursal', etiqueta: 'Sucursal', tipo: 'texto' }, ...COLUMNAS_IMPORTE];
      filas = [...grupos.entries()]
        .map(([id, a]): FilaInforme => ({ sucursal: nombreSucursal(id), ...filaImporte(a) }))
        .sort((a, b) => Number(b.total) - Number(a.total));
      totales = totalesImporte(filas, 'Total', 'sucursal');
      break;
    }
    case 'VENTAS_VENDEDOR': {
      const grupos = agruparVentas(ventas, (v) => v.vendedor_id);
      columnas = [
        { clave: 'vendedor', etiqueta: 'Vendedor', tipo: 'texto' },
        { clave: 'sucursal', etiqueta: 'Sucursal', tipo: 'texto' },
        ...COLUMNAS_IMPORTE,
      ];
      filas = [...grupos.entries()]
        .map(([id, a]): FilaInforme => {
          const sucursalId = datos.empleados.find((e) => e.id === id)?.sucursal_id;
          return { vendedor: nombreEmpleado(id), sucursal: sucursalId ? nombreSucursal(sucursalId) : 'Todas', ...filaImporte(a) };
        })
        .sort((a, b) => Number(b.total) - Number(a.total));
      totales = { ...totalesImporte(filas, 'Total', 'vendedor'), sucursal: '' };
      break;
    }
    case 'VENTAS_PRODUCTO': {
      const porProducto = new Map<string, { descripcion: string; pares: number; devueltos: number; importe: number }>();
      for (const v of ventas) {
        for (const d of v.detalles) {
          const p = porProducto.get(d.calzado_id) ?? { descripcion: d.descripcion, pares: 0, devueltos: 0, importe: 0 };
          p.pares += d.cantidad;
          p.devueltos += d.cantidad_devuelta;
          p.importe += aCentavos(d.importe);
          porProducto.set(d.calzado_id, p);
        }
      }
      columnas = [
        { clave: 'producto', etiqueta: 'Producto', tipo: 'texto' },
        { clave: 'pares', etiqueta: 'Pares vendidos', tipo: 'entero' },
        { clave: 'devueltos', etiqueta: 'Pares devueltos', tipo: 'entero' },
        { clave: 'importe', etiqueta: 'Importe', tipo: 'moneda' },
      ];
      filas = [...porProducto.values()]
        .map((p) => ({ producto: p.descripcion, pares: p.pares, devueltos: p.devueltos, importe: p.importe / 100 }))
        .sort((a, b) => b.pares - a.pares || b.importe - a.importe);
      totales = {
        producto: 'Total',
        pares: filas.reduce((s, f) => s + Number(f.pares), 0),
        devueltos: filas.reduce((s, f) => s + Number(f.devueltos), 0),
        importe: filas.reduce((s, f) => s + aCentavos(Number(f.importe)), 0) / 100,
      };
      break;
    }
    case 'ROTACION': {
      const vendidos = new Map<string, number>();
      for (const v of ventas) for (const d of v.detalles) vendidos.set(d.calzado_id, (vendidos.get(d.calzado_id) ?? 0) + paresNetos(d));
      const existenciaDe = (calzadoId: string) =>
        datos.existencias
          .filter((e) => e.calzado_id === calzadoId && (!filtros.sucursal_id || e.sucursal_id === filtros.sucursal_id))
          .reduce((s, e) => s + e.cantidad + e.cantidad_apartada, 0);
      const maximo = Math.max(0, ...vendidos.values());
      columnas = [
        { clave: 'posicion', etiqueta: '#', tipo: 'entero' },
        { clave: 'producto', etiqueta: 'Producto', tipo: 'texto' },
        { clave: 'pares_vendidos', etiqueta: 'Pares vendidos', tipo: 'entero' },
        { clave: 'existencia_actual', etiqueta: 'Existencia actual', tipo: 'entero' },
        { clave: 'rotacion', etiqueta: 'Rotación', tipo: 'texto' },
      ];
      filas = datos.calzados
        .filter((c) => c.activo)
        .map((c) => {
          const pares = vendidos.get(c.id) ?? 0;
          return {
            posicion: 0,
            producto: describirCalzado(c),
            pares_vendidos: pares,
            existencia_actual: existenciaDe(c.id),
            rotacion: clasificarRotacion(pares, maximo),
          };
        })
        .sort((a, b) => b.pares_vendidos - a.pares_vendidos || a.producto.localeCompare(b.producto))
        .map((f, i) => ({ ...f, posicion: i + 1 }));
      totales = null;
      break;
    }
  }

  return {
    tipo: filtros.tipo_informe,
    titulo: ETIQUETAS_INFORME[filtros.tipo_informe],
    filtros,
    columnas,
    filas,
    totales,
    generado_en: generadoEn,
  };
}
