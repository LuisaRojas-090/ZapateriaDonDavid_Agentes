/**
 * Controladores HTTP de Punto de Venta, apartados y sincronización offline (agente 06).
 * Sin SQL ni reglas de negocio. Los errores los traduce el manejador global (agente 09).
 * Las altas responden 201; el reenvío de una operación offline ya registrada, 200.
 */
import type { Request, RequestHandler } from 'express';
import type { CasosUsoPos } from '../../aplicacion/casos-uso/pos/index.js';
import { ErrorConflictoNegocio, ErrorRecursoNoEncontrado, ErrorValidacion, type Venta } from '../../dominio/index.js';
import {
  contextoDe,
  fechaConsulta,
  idDe,
  paginacionDe,
  responder,
  responderListado,
  sinIndefinidos,
  textoConsulta,
  todasLasPaginas,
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

  /** GET /api/ventas/folio/:folio → 404 si no existe en el alcance. */
  obtenerPorFolio: RequestHandler = async (req, res) => {
    const folio = String((req.params as Record<string, unknown>)['folio'] ?? '').trim();
    const { elementos } = await this.casos.listar(contextoDe(req), { folio }, { pagina: 1, por_pagina: 1 });
    const venta = elementos[0];
    if (!folio || !venta) throw new ErrorRecursoNoEncontrado('La venta no existe.');
    responder(res, 200, venta);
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

  /**
   * POST /api/apartados/:id/abonos → 201 con `{ apartado, abono }`: el apartado actualizado y
   * el abono recién registrado (el del `operacion_offline_uuid` enviado o el más reciente).
   */
  abonar: RequestHandler = async (req, res) => {
    const { datos, duplicada } = await this.casos.abonar(contextoDe(req), idDe(req), req.body);
    const uuidOperacion = (req.body as { operacion_offline_uuid?: unknown } | undefined)?.operacion_offline_uuid;
    const indice = uuidOperacion ? datos.abonos.findIndex((abono) => abono.operacion_offline_uuid === uuidOperacion) : -1;
    const posicion = indice >= 0 ? indice : datos.abonos.length - 1;
    const abono = datos.abonos[posicion];
    responder(res, duplicada ? 200 : 201, {
      apartado: datos,
      abono: abono ? { ...abono, sucursal_id: datos.sucursal_id, es_anticipo: posicion === 0 } : null,
    });
  };

  /** GET /api/apartados/folio/:folio → 404 si no existe en el alcance. */
  obtenerPorFolio: RequestHandler = async (req, res) => {
    const folio = String((req.params as Record<string, unknown>)['folio'] ?? '').trim();
    const { elementos } = await this.casos.listar(contextoDe(req), { folio }, { pagina: 1, por_pagina: 1 });
    const apartado = elementos[0];
    if (!folio || !apartado) throw new ErrorRecursoNoEncontrado('El apartado no existe.');
    responder(res, 200, apartado);
  };

  /** GET /api/abonos?apartado_id=&sucursal_id=&desde=&hasta= */
  listarAbonos: RequestHandler = async (req, res) => {
    const consulta = sinIndefinidos({
      apartado_id: uuidConsulta(req, 'apartado_id'),
      sucursal_id: uuidConsulta(req, 'sucursal_id'),
      desde: textoConsulta(req, 'desde'),
      hasta: textoConsulta(req, 'hasta'),
    });
    responder(res, 200, await this.casos.listarAbonos(contextoDe(req), consulta));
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

// ════════════════════════════════════════════════════════════════════════════════════════
// `/api/devoluciones` con la forma de la entidad `Devolucion` del frontend.
//
// En el backend una devolución es TOTAL, se aplica al registrarse (reintegra el stock y
// marca la venta DEVUELTA) y no pasa por autorización (`ventas.devolver`: D, G y V). Por eso:
//   - cada venta DEVUELTA se expone como devolución AUTORIZADA, una por renglón del ticket;
//   - nunca hay devoluciones PENDIENTE ni RECHAZADA;
//   - el alta exige devolver el ticket completo (un solo renglón y todas sus unidades).
// ════════════════════════════════════════════════════════════════════════════════════════

/** `AAAA-MM-DD` → inicio/fin del día del negocio (UTC−6); un instante ISO se respeta. */
function instanteDeConsulta(valor: string | undefined, extremo: 'inicio' | 'fin', campo: string): number | undefined {
  if (!valor) return undefined;
  const fecha = /^\d{4}-\d{2}-\d{2}$/.test(valor)
    ? new Date(`${valor}T${extremo === 'inicio' ? '00:00:00.000' : '23:59:59.999'}-06:00`)
    : new Date(valor);
  if (Number.isNaN(fecha.getTime())) {
    throw new ErrorValidacion('Revisa los filtros.', { [campo]: ['Debe ser una fecha válida (AAAA-MM-DD).'] });
  }
  return fecha.getTime();
}

function devolucionesDeVenta(venta: Venta) {
  return venta.detalles.map((detalle) => ({
    id: detalle.id,
    venta_id: venta.id,
    folio_venta: venta.folio,
    detalle_venta_id: detalle.id,
    calzado_id: detalle.calzado_id,
    sucursal_id: venta.sucursal_id,
    cantidad: detalle.cantidad,
    monto: detalle.importe,
    motivo: venta.motivo_devolucion ?? '',
    capturada_por_id: venta.devuelta_por,
    autorizada_por_id: venta.devuelta_por,
    estado: 'AUTORIZADA' as const,
    motivo_rechazo: null,
    fecha: venta.devuelta_en,
    fecha_resolucion: venta.devuelta_en,
  }));
}

export class DevolucionesControlador {
  constructor(private readonly casos: CasosUsoPos['ventas']) {}

  #devueltas(req: Request): Promise<Venta[]> {
    const contexto = contextoDe(req);
    return todasLasPaginas((paginacion) => this.casos.listar(contexto, { estado: 'DEVUELTA' }, paginacion));
  }

  /** GET /api/devoluciones?sucursal_id=&estado=&desde=&hasta= */
  listar: RequestHandler = async (req, res) => {
    const estado = textoConsulta(req, 'estado')?.toUpperCase();
    if (estado && estado !== 'AUTORIZADA') {
      responder(res, 200, []);
      return;
    }
    const sucursalId = uuidConsulta(req, 'sucursal_id');
    const desde = instanteDeConsulta(textoConsulta(req, 'desde'), 'inicio', 'desde');
    const hasta = instanteDeConsulta(textoConsulta(req, 'hasta'), 'fin', 'hasta');
    const ventas = (await this.#devueltas(req)).filter((venta) => {
      const instante = venta.devuelta_en ? new Date(venta.devuelta_en).getTime() : Number.NaN;
      return (
        (!sucursalId || venta.sucursal_id === sucursalId) &&
        (desde === undefined || instante >= desde) &&
        (hasta === undefined || instante <= hasta)
      );
    });
    responder(res, 200, ventas.flatMap(devolucionesDeVenta));
  };

  /** GET /api/devoluciones/:id (el id es el del renglón de la venta devuelta). */
  obtener: RequestHandler = async (req, res) => {
    const id = idDe(req);
    const devolucion = (await this.#devueltas(req)).flatMap(devolucionesDeVenta).find((d) => d.id === id);
    if (!devolucion) throw new ErrorRecursoNoEncontrado('La devolución no existe.');
    responder(res, 200, devolucion);
  };

  /** POST /api/devoluciones { folio_venta, detalle_venta_id, cantidad, motivo } → 201 */
  registrar: RequestHandler = async (req, res) => {
    const cuerpo = (typeof req.body === 'object' && req.body !== null ? req.body : {}) as Record<string, unknown>;
    const folio = typeof cuerpo['folio_venta'] === 'string' ? cuerpo['folio_venta'].trim() : '';
    const contexto = contextoDe(req);
    const venta = folio
      ? (await this.casos.listar(contexto, { folio }, { pagina: 1, por_pagina: 1 })).elementos[0]
      : undefined;
    if (!venta) {
      throw new ErrorValidacion('Revisa los campos marcados.', { folio_venta: ['No existe una venta con ese folio.'] });
    }
    const detalle = venta.detalles.find((d) => d.id === cuerpo['detalle_venta_id']);
    if (!detalle) {
      throw new ErrorValidacion('Revisa los campos marcados.', { detalle_venta_id: ['El artículo no pertenece a la venta.'] });
    }
    if (venta.detalles.length !== 1 || Number(cuerpo['cantidad']) !== detalle.cantidad) {
      throw new ErrorValidacion('Solo se admite la devolución total del ticket.', {
        cantidad: ['El sistema devuelve la venta completa: todos los artículos y todas sus unidades.'],
      });
    }
    const devuelta = await this.casos.devolver(contexto, venta.id, { motivo: cuerpo['motivo'] });
    responder(res, 201, devolucionesDeVenta(devuelta)[0]);
  };

  /** PATCH /api/devoluciones/:id/resolucion: no existen devoluciones pendientes de autorizar. */
  resolver: RequestHandler = async () => {
    throw new ErrorConflictoNegocio('Las devoluciones se aplican al registrarse; no hay solicitudes pendientes por resolver.');
  };
}
