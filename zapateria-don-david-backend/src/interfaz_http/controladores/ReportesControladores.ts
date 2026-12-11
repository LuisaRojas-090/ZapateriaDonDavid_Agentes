/**
 * Controladores HTTP del corte de caja y los informes tabulares (agente 08).
 * Sin SQL ni reglas de negocio. Los errores los traduce el manejador global (agente 09).
 */
import type { Request, RequestHandler } from 'express';
import type { CasosUsoReportes, ConsultaInforme } from '../../aplicacion/casos-uso/reportes/index.js';
import {
  contextoDe,
  paginacionDe,
  responder,
  responderListado,
  sinIndefinidos,
  textoConsulta,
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
