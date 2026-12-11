/**
 * Informes operativos TABULARES (agente 08): filas ordenadas y paginadas, sin gráficas.
 *
 *   GET /api/informes/ventas-periodo       ventas por día de negocio y sucursal
 *   GET /api/informes/ventas-vendedor      pares y monto por empleado (sin utilidades)
 *   GET /api/informes/ventas-producto      desglose por marca, modelo, color y talla
 *   GET /api/informes/rotacion-inventario  ?clasificacion=MAYOR|MENOR
 *
 * Filtros comunes: `desde` / `hasta` (AAAA-MM-DD, días de negocio inclusivos; por omisión
 * del primer día del mes en curso a hoy, máximo 366 días), `sucursal_id`, `pagina`,
 * `por_pagina`. Solo DUENO y GERENTE; el Gerente queda limitado a su sucursal.
 */
import { ErrorValidacion, asegurarPermiso } from '../../../dominio/index.js';
import {
  CLASIFICACIONES_ROTACION,
  type FiltrosInforme,
  type Paginacion,
} from '../../puertos/index.js';
import {
  alcanceConsulta,
  diasEntre,
  enumConsulta,
  fechaCalendarioConsulta,
  hoy,
  paginado,
  type ContextoOperacion,
  type DependenciasReportes,
  type ListadoPaginado,
} from './dependencias.js';
import {
  filaVentasPeriodoADto,
  filaVentasProductoADto,
  filaVentasVendedorADto,
  type FilaRotacionInventarioDto,
  type FilaVentasPeriodoDto,
  type FilaVentasProductoDto,
  type FilaVentasVendedorDto,
} from './dtos.js';

/** Periodo máximo de un informe, para acotar el costo de las agregaciones. */
export const DIAS_MAXIMOS_INFORME = 366;

export interface ConsultaInforme {
  sucursal_id?: string;
  desde?: string;
  hasta?: string;
}

export interface ConsultaRotacion extends ConsultaInforme {
  clasificacion?: string;
}

export class GestionInformes {
  constructor(private readonly deps: DependenciasReportes) {}

  #filtros(contexto: ContextoOperacion, consulta: ConsultaInforme): FiltrosInforme {
    asegurarPermiso(contexto.actor, 'informes.consultar');
    const hasta = fechaCalendarioConsulta(consulta.hasta, 'hasta') ?? hoy(this.deps);
    const desde = fechaCalendarioConsulta(consulta.desde, 'desde') ?? `${hasta.slice(0, 8)}01`;
    if (desde > hasta) {
      throw new ErrorValidacion('Revisa los filtros.', { desde: ['La fecha inicial debe ser anterior o igual a la final.'] });
    }
    if (diasEntre(desde, hasta) >= DIAS_MAXIMOS_INFORME) {
      throw new ErrorValidacion('Revisa los filtros.', {
        desde: [`El periodo no puede superar ${DIAS_MAXIMOS_INFORME} días.`],
      });
    }
    return { alcance: alcanceConsulta(contexto, consulta.sucursal_id), desde, hasta };
  }

  async ventasPorPeriodo(
    contexto: ContextoOperacion,
    consulta: ConsultaInforme,
    paginacion: Paginacion,
  ): Promise<ListadoPaginado<FilaVentasPeriodoDto>> {
    const resultado = await this.deps.reportes.ventasPorPeriodo(this.#filtros(contexto, consulta), paginacion);
    return paginado(resultado, paginacion, filaVentasPeriodoADto);
  }

  async ventasPorVendedor(
    contexto: ContextoOperacion,
    consulta: ConsultaInforme,
    paginacion: Paginacion,
  ): Promise<ListadoPaginado<FilaVentasVendedorDto>> {
    const resultado = await this.deps.reportes.ventasPorVendedor(this.#filtros(contexto, consulta), paginacion);
    return paginado(resultado, paginacion, filaVentasVendedorADto);
  }

  async ventasPorProducto(
    contexto: ContextoOperacion,
    consulta: ConsultaInforme,
    paginacion: Paginacion,
  ): Promise<ListadoPaginado<FilaVentasProductoDto>> {
    const resultado = await this.deps.reportes.ventasPorProducto(this.#filtros(contexto, consulta), paginacion);
    return paginado(resultado, paginacion, filaVentasProductoADto);
  }

  async rotacionInventario(
    contexto: ContextoOperacion,
    consulta: ConsultaRotacion,
    paginacion: Paginacion,
  ): Promise<ListadoPaginado<FilaRotacionInventarioDto>> {
    const filtros = this.#filtros(contexto, consulta);
    const clasificacion = enumConsulta(consulta.clasificacion, CLASIFICACIONES_ROTACION, 'clasificacion') ?? 'MAYOR';
    const resultado = await this.deps.reportes.rotacionInventario({ ...filtros, clasificacion }, paginacion);
    return paginado(resultado, paginacion, (fila) => fila);
  }
}
