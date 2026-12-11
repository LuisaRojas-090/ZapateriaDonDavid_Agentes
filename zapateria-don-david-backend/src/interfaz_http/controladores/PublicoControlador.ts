/**
 * Controladores HTTP públicos (agente 09): `/api/publico/*` y `/api/salud`. Sin token JWT.
 *
 * Sin SQL ni reglas: leen el query string, llaman al caso de uso y envuelven el resultado
 * en `{ exito: true, datos }`. Los errores siguen hasta el manejador global.
 *
 * Caché HTTP: catálogo y sucursales admiten una caché pública corta (60 s); la consulta de
 * apartado y la salud nunca se guardan (`no-store`).
 */
import type { RequestHandler } from 'express';
import type { RespuestaError } from '../../dominio/index.js';
import type { ConsultasPublicas } from '../../aplicacion/casos-uso/publico/index.js';
import {
  booleanoConsulta,
  idDe,
  numeroConsulta,
  paginacionDe,
  responder,
  responderListado,
  textoConsulta,
  todasLasPaginas,
} from './consulta.js';

const CACHE_PUBLICA = 'public, max-age=60';

export class PublicoControlador {
  constructor(private readonly consultas: ConsultasPublicas) {}

  /** GET /api/publico/catalogo?sucursal_id=&marca=&talla=&color=&solo_ofertas=&busqueda=&pagina=&por_pagina= */
  catalogo: RequestHandler = async (req, res) => {
    const listado = await this.consultas.listarCatalogo(
      {
        sucursal_id: textoConsulta(req, 'sucursal_id'),
        busqueda: textoConsulta(req, 'busqueda'),
        marca: textoConsulta(req, 'marca'),
        talla: numeroConsulta(req, 'talla'),
        color: textoConsulta(req, 'color'),
        solo_ofertas: booleanoConsulta(req, 'solo_ofertas'),
      },
      paginacionDe(req),
    );
    res.setHeader('Cache-Control', CACHE_PUBLICA);
    responderListado(res, listado);
  };

  /** GET /api/publico/catalogo/opciones → `{ marcas, colores, tallas }` del catálogo visible. */
  opciones: RequestHandler = async (_req, res) => {
    const productos = await todasLasPaginas((paginacion) => this.consultas.listarCatalogo({}, paginacion));
    const ordenar = (a: string, b: string) => a.localeCompare(b, 'es-MX');
    res.setHeader('Cache-Control', CACHE_PUBLICA);
    responder(res, 200, {
      marcas: [...new Set(productos.map((p) => p.marca))].sort(ordenar),
      colores: [...new Set(productos.map((p) => p.color))].sort(ordenar),
      tallas: [...new Set(productos.map((p) => p.talla))].sort((a, b) => a - b),
    });
  };

  /** GET /api/publico/catalogo/:id */
  producto: RequestHandler = async (req, res) => {
    const producto = await this.consultas.obtenerProducto(idDe(req));
    res.setHeader('Cache-Control', CACHE_PUBLICA);
    responder(res, 200, producto);
  };

  /** GET /api/publico/apartados/consulta?folio=&telefono= */
  consultarApartado: RequestHandler = async (req, res) => {
    const apartado = await this.consultas.consultarApartado(textoConsulta(req, 'folio'), textoConsulta(req, 'telefono'));
    res.setHeader('Cache-Control', 'no-store');
    responder(res, 200, apartado);
  };

  /** GET /api/publico/sucursales */
  sucursales: RequestHandler = async (_req, res) => {
    const sucursales = await this.consultas.listarSucursales();
    res.setHeader('Cache-Control', CACHE_PUBLICA);
    responder(res, 200, sucursales);
  };

  /** GET /api/salud → 200 si PostgreSQL responde, 503 si no. */
  salud: RequestHandler = async (_req, res) => {
    const estado = await this.consultas.salud();
    res.setHeader('Cache-Control', 'no-store');
    if (estado.base_datos === 'conectada') {
      responder(res, 200, estado);
      return;
    }
    const cuerpo: RespuestaError = {
      exito: false,
      codigo: 'ERROR_INTERNO',
      mensaje: 'El servicio no puede conectarse a la base de datos.',
    };
    res.status(503).json(cuerpo);
  };
}
