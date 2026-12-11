/**
 * Controladores HTTP de movimientos de almacén y traspasos (agente 07).
 * Sin SQL ni reglas de negocio. Los errores los traduce el manejador global (agente 09).
 */
import type { RequestHandler } from 'express';
import type { CasosUsoLogistica } from '../../aplicacion/casos-uso/logistica/index.js';
import { ErrorValidacion } from '../../dominio/index.js';
import {
  contextoDe,
  fechaConsulta,
  idDe,
  paginacionDe,
  responder,
  responderListado,
  sinIndefinidos,
  textoConsulta,
  uuidConsulta,
} from './consulta.js';

export class MovimientosAlmacenControlador {
  constructor(private readonly casos: CasosUsoLogistica['movimientos']) {}

  /** GET /api/movimientos-almacen?sucursal_id=&tipo=&calzado_id=&desde=&hasta=&pagina=&por_pagina= */
  listar: RequestHandler = async (req, res) => {
    const consulta = sinIndefinidos({
      sucursal_id: uuidConsulta(req, 'sucursal_id'),
      tipo: textoConsulta(req, 'tipo')?.toUpperCase(),
      calzado_id: uuidConsulta(req, 'calzado_id'),
      desde: fechaConsulta(req, 'desde'),
      hasta: fechaConsulta(req, 'hasta'),
    });
    responderListado(res, await this.casos.listar(contextoDe(req), consulta, paginacionDe(req)));
  };

  /** POST /api/movimientos-almacen → 201 (200 si el UUID offline ya estaba registrado). */
  registrar: RequestHandler = async (req, res) => {
    const { datos, duplicada } = await this.casos.registrar(contextoDe(req), req.body);
    responder(res, duplicada ? 200 : 201, datos);
  };
}

export class TraspasosControlador {
  constructor(private readonly casos: CasosUsoLogistica['traspasos']) {}

  /** GET /api/traspasos?estado=&sucursal_id=&pagina=&por_pagina= */
  listar: RequestHandler = async (req, res) => {
    const consulta = sinIndefinidos({
      sucursal_id: uuidConsulta(req, 'sucursal_id'),
      estado: textoConsulta(req, 'estado')?.toUpperCase(),
    });
    responderListado(res, await this.casos.listar(contextoDe(req), consulta, paginacionDe(req)));
  };

  /** POST /api/traspasos → 201 PENDIENTE (no mueve stock). */
  solicitar: RequestHandler = async (req, res) => {
    responder(res, 201, await this.casos.solicitar(contextoDe(req), req.body));
  };

  /** PATCH /api/traspasos/:id/autorizar → 200 AUTORIZADO (stock origen → destino). */
  autorizar: RequestHandler = async (req, res) => {
    responder(res, 200, await this.casos.autorizar(contextoDe(req), idDe(req)));
  };

  /** GET /api/traspasos/:id */
  obtener: RequestHandler = async (req, res) => {
    responder(res, 200, await this.casos.obtener(contextoDe(req), idDe(req)));
  };

  /**
   * PATCH /api/traspasos/:id/resolucion { decision: 'AUTORIZADO' | 'RECHAZADO', motivo_rechazo }
   * → mismo efecto que /autorizar o /rechazar.
   */
  resolver: RequestHandler = async (req, res) => {
    const cuerpo = (typeof req.body === 'object' && req.body !== null ? req.body : {}) as Record<string, unknown>;
    const decision = typeof cuerpo['decision'] === 'string' ? cuerpo['decision'].trim().toUpperCase() : '';
    const contexto = contextoDe(req);
    if (decision === 'AUTORIZADO') {
      responder(res, 200, await this.casos.autorizar(contexto, idDe(req)));
    } else if (decision === 'RECHAZADO') {
      responder(res, 200, await this.casos.rechazar(contexto, idDe(req), { motivo_rechazo: cuerpo['motivo_rechazo'] }));
    } else {
      throw new ErrorValidacion('Revisa los campos marcados.', { decision: ['Debe ser AUTORIZADO o RECHAZADO.'] });
    }
  };

  /** PATCH /api/traspasos/:id/rechazar → 200 RECHAZADO (`motivo_rechazo` obligatorio). */
  rechazar: RequestHandler = async (req, res) => {
    responder(res, 200, await this.casos.rechazar(contextoDe(req), idDe(req), req.body));
  };
}
