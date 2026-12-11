/**
 * Controladores HTTP de Punto de Venta, apartados y sincronización offline (agente 06).
 * Sin SQL ni reglas de negocio. Los errores los traduce el manejador global (agente 09).
 * Las altas responden 201; el reenvío de una operación offline ya registrada, 200.
 */
import type { RequestHandler } from 'express';
import type { CasosUsoPos } from '../../aplicacion/casos-uso/pos/index.js';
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

export class VentasControlador {
  constructor(private readonly casos: CasosUsoPos['ventas']) {}

  /** POST /api/ventas → 201 con `{ venta, ticket }` (ticket interno, no fiscal). */
  registrar: RequestHandler = async (req, res) => {
    const { datos, duplicada } = await this.casos.registrar(contextoDe(req), req.body);
    responder(res, duplicada ? 200 : 201, datos);
  };

  /** GET /api/ventas?folio=&estado=&vendedor_id=&desde=&hasta=&pagina=&por_pagina= */
  listar: RequestHandler = async (req, res) => {
    const consulta = sinIndefinidos({
      folio: textoConsulta(req, 'folio'),
      estado: textoConsulta(req, 'estado')?.toUpperCase(),
      vendedor_id: uuidConsulta(req, 'vendedor_id'),
      desde: fechaConsulta(req, 'desde'),
      hasta: fechaConsulta(req, 'hasta'),
    });
    responderListado(res, await this.casos.listar(contextoDe(req), consulta, paginacionDe(req)));
  };

  /** GET /api/ventas/:id */
  obtener: RequestHandler = async (req, res) => {
    responder(res, 200, await this.casos.obtener(contextoDe(req), idDe(req)));
  };

  /** POST /api/ventas/:id/devoluciones → 201 */
  devolver: RequestHandler = async (req, res) => {
    responder(res, 201, await this.casos.devolver(contextoDe(req), idDe(req), req.body));
  };
}

export class ApartadosControlador {
  constructor(private readonly casos: CasosUsoPos['apartados']) {}

  /** GET /api/apartados?estado=&cliente_id=&folio=&pagina=&por_pagina= */
  listar: RequestHandler = async (req, res) => {
    const consulta = sinIndefinidos({
      folio: textoConsulta(req, 'folio'),
      cliente_id: uuidConsulta(req, 'cliente_id'),
      estado: textoConsulta(req, 'estado')?.toUpperCase(),
    });
    responderListado(res, await this.casos.listar(contextoDe(req), consulta, paginacionDe(req)));
  };

  /** GET /api/apartados/:id */
  obtener: RequestHandler = async (req, res) => {
    responder(res, 200, await this.casos.obtener(contextoDe(req), idDe(req)));
  };

  /** POST /api/apartados → 201 */
  crear: RequestHandler = async (req, res) => {
    const { datos, duplicada } = await this.casos.crear(contextoDe(req), req.body);
    responder(res, duplicada ? 200 : 201, datos);
  };

  /** POST /api/apartados/:id/abonos → 201 */
  abonar: RequestHandler = async (req, res) => {
    const { datos, duplicada } = await this.casos.abonar(contextoDe(req), idDe(req), req.body);
    responder(res, duplicada ? 200 : 201, datos);
  };

  /** PATCH /api/apartados/:id/cancelar */
  cancelar: RequestHandler = async (req, res) => {
    responder(res, 200, await this.casos.cancelar(contextoDe(req), idDe(req), req.body));
  };
}

export class SincronizacionControlador {
  constructor(private readonly casos: CasosUsoPos['sincronizacion']) {}

  /** POST /api/sincronizacion/lote → 200 con el resultado por operación. */
  lote: RequestHandler = async (req, res) => {
    responder(res, 200, await this.casos.ejecutar(contextoDe(req), req.body));
  };
}
