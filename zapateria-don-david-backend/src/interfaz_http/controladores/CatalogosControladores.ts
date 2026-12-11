/**
 * Controladores HTTP de catálogos maestros (agente 05). Sin SQL ni reglas de negocio:
 * traducen la petición al caso de uso y envuelven el resultado en `{ exito, datos, meta? }`.
 * Los errores se propagan (Express 5 reenvía las promesas rechazadas a `next`) y los
 * traduce el manejador global del agente 09. Las rutas están en `../rutas/catalogos.ts`.
 */
import type { RequestHandler } from 'express';
import type { CasosUsoCatalogos } from '../../aplicacion/casos-uso/catalogos/index.js';
import {
  booleanoConsulta,
  contextoDe,
  idDe,
  numeroConsulta,
  paginacionDe,
  responder,
  responderListado,
  sinIndefinidos,
  textoConsulta,
  uuidConsulta,
} from './consulta.js';

export class SucursalesControlador {
  constructor(private readonly casos: CasosUsoCatalogos['sucursales']) {}

  /** GET /api/sucursales?solo_activas= */
  listar: RequestHandler = async (req, res) => {
    const { actor } = contextoDe(req);
    const consulta = sinIndefinidos({ solo_activas: booleanoConsulta(req, 'solo_activas') });
    responder(res, 200, await this.casos.listar(actor, consulta));
  };

  /** GET /api/sucursales/:id */
  obtener: RequestHandler = async (req, res) => {
    responder(res, 200, await this.casos.obtener(contextoDe(req).actor, idDe(req)));
  };

  /** POST /api/sucursales → 201 */
  crear: RequestHandler = async (req, res) => {
    responder(res, 201, await this.casos.crear(contextoDe(req).actor, req.body));
  };

  /** PUT /api/sucursales/:id */
  actualizar: RequestHandler = async (req, res) => {
    responder(res, 200, await this.casos.actualizar(contextoDe(req).actor, idDe(req), req.body));
  };

  /** GET /api/sucursales/:id/reglas-comerciales */
  obtenerReglas: RequestHandler = async (req, res) => {
    responder(res, 200, await this.casos.obtenerReglasComerciales(contextoDe(req).actor, idDe(req)));
  };

  /** PUT /api/sucursales/:id/reglas-comerciales */
  actualizarReglas: RequestHandler = async (req, res) => {
    responder(res, 200, await this.casos.actualizarReglasComerciales(contextoDe(req).actor, idDe(req), req.body));
  };
}

export class EmpleadosControlador {
  constructor(private readonly casos: CasosUsoCatalogos['empleados']) {}

  /** GET /api/empleados?rol=&activo=&busqueda=&pagina=&por_pagina= */
  listar: RequestHandler = async (req, res) => {
    const consulta = sinIndefinidos({
      rol: textoConsulta(req, 'rol')?.toUpperCase(),
      activo: booleanoConsulta(req, 'activo'),
      busqueda: textoConsulta(req, 'busqueda'),
    });
    responderListado(res, await this.casos.listar(contextoDe(req).actor, consulta, paginacionDe(req)));
  };

  /** GET /api/empleados/:id */
  obtener: RequestHandler = async (req, res) => {
    responder(res, 200, await this.casos.obtener(contextoDe(req).actor, idDe(req)));
  };

  /** PUT /api/empleados/:id — datos, rol y reasignación de sucursal. */
  actualizar: RequestHandler = async (req, res) => {
    responder(res, 200, await this.casos.actualizar(contextoDe(req).actor, idDe(req), req.body));
  };

  /** PATCH /api/empleados/:id/estado */
  cambiarEstado: RequestHandler = async (req, res) => {
    responder(res, 200, await this.casos.cambiarEstado(contextoDe(req).actor, idDe(req), req.body));
  };
}

export class ClientesControlador {
  constructor(private readonly casos: CasosUsoCatalogos['clientes']) {}

  /** GET /api/clientes?busqueda=&pagina=&por_pagina= */
  listar: RequestHandler = async (req, res) => {
    const consulta = sinIndefinidos({ busqueda: textoConsulta(req, 'busqueda') });
    responderListado(res, await this.casos.listar(contextoDe(req), consulta, paginacionDe(req)));
  };

  /** GET /api/clientes/:id */
  obtener: RequestHandler = async (req, res) => {
    responder(res, 200, await this.casos.obtener(contextoDe(req), idDe(req)));
  };

  /** POST /api/clientes → 201 */
  crear: RequestHandler = async (req, res) => {
    responder(res, 201, await this.casos.crear(contextoDe(req).actor, req.body));
  };

  /** PUT /api/clientes/:id */
  actualizar: RequestHandler = async (req, res) => {
    responder(res, 200, await this.casos.actualizar(contextoDe(req).actor, idDe(req), req.body));
  };
}

export class InventarioControlador {
  constructor(private readonly casos: CasosUsoCatalogos['inventario']) {}

  /** GET /api/inventario?sucursal_id=&con_stock=&marca=&modelo=&color=&talla=&activo=&visible_catalogo=&busqueda= */
  listar: RequestHandler = async (req, res) => {
    const consulta = sinIndefinidos({
      sucursal_id: uuidConsulta(req, 'sucursal_id'),
      con_stock: booleanoConsulta(req, 'con_stock'),
      marca: textoConsulta(req, 'marca'),
      modelo: textoConsulta(req, 'modelo'),
      color: textoConsulta(req, 'color'),
      talla: numeroConsulta(req, 'talla'),
      activo: booleanoConsulta(req, 'activo'),
      visible_catalogo: booleanoConsulta(req, 'visible_catalogo'),
      busqueda: textoConsulta(req, 'busqueda'),
    });
    responderListado(res, await this.casos.listar(contextoDe(req), consulta, paginacionDe(req)));
  };

  /** GET /api/inventario/:id */
  obtener: RequestHandler = async (req, res) => {
    responder(res, 200, await this.casos.obtener(contextoDe(req), idDe(req)));
  };

  /** POST /api/inventario → 201 */
  crear: RequestHandler = async (req, res) => {
    responder(res, 201, await this.casos.crear(contextoDe(req), req.body));
  };

  /** PUT /api/inventario/:id (sin precios) */
  actualizar: RequestHandler = async (req, res) => {
    responder(res, 200, await this.casos.actualizar(contextoDe(req), idDe(req), req.body));
  };

  /** PATCH /api/inventario/:id/estado */
  cambiarEstado: RequestHandler = async (req, res) => {
    responder(res, 200, await this.casos.cambiarEstado(contextoDe(req), idDe(req), req.body));
  };

  /** PATCH /api/inventario/:id/visibilidad */
  cambiarVisibilidad: RequestHandler = async (req, res) => {
    responder(res, 200, await this.casos.cambiarVisibilidad(contextoDe(req), idDe(req), req.body));
  };

  /** PATCH /api/inventario/:id/precios (con bitácora en historial_precios) */
  actualizarPrecios: RequestHandler = async (req, res) => {
    responder(res, 200, await this.casos.actualizarPrecios(contextoDe(req), idDe(req), req.body));
  };

  /** GET /api/inventario/:id/historial-precios?pagina=&por_pagina= */
  historialPrecios: RequestHandler = async (req, res) => {
    responderListado(res, await this.casos.historialPrecios(contextoDe(req), idDe(req), paginacionDe(req)));
  };
}
