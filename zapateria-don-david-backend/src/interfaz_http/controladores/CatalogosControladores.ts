/**
 * Controladores HTTP de catálogos maestros (agente 05). Sin SQL ni reglas de negocio:
 * traducen la petición al caso de uso y envuelven el resultado en `{ exito, datos, meta? }`.
 * Los errores se propagan (Express 5 reenvía las promesas rechazadas a `next`) y los
 * traduce el manejador global del agente 09. Las rutas están en `../rutas/catalogos.ts`.
 */
import type { Request, RequestHandler } from 'express';
import type { CasosUsoCatalogos } from '../../aplicacion/casos-uso/catalogos/index.js';
import { ErrorRecursoNoEncontrado, ErrorValidacion } from '../../dominio/index.js';
import {
  booleanoConsulta,
  contextoDe,
  fechaConsulta,
  idDe,
  numeroConsulta,
  paginacionDe,
  responder,
  responderListado,
  sinIndefinidos,
  textoConsulta,
  todasLasPaginas,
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

// ════════════════════════════════════════════════════════════════════════════════════════
// Endpoints con la forma que consume el frontend (docs/CONTRATOS.md §8). Reutilizan los
// mismos casos de uso: los permisos, el alcance por sucursal y la sanitización de costos
// (`calzadoParaRol` + `interceptorSanitizacionCostos`) son idénticos a `/api/inventario`.
// Los listados devuelven la lista COMPLETA en `datos` (el frontend no pagina).
// ════════════════════════════════════════════════════════════════════════════════════════

type Cuerpo = Record<string, unknown>;

function cuerpoDe(req: Request): Cuerpo {
  return typeof req.body === 'object' && req.body !== null && !Array.isArray(req.body) ? (req.body as Cuerpo) : {};
}

/** Solo las claves presentes en el cuerpo (PATCH parcial). */
function presentes(cuerpo: Cuerpo, claves: readonly string[]): Cuerpo {
  return Object.fromEntries(claves.filter((clave) => clave in cuerpo).map((clave) => [clave, cuerpo[clave]]));
}

function difiere(cambios: Cuerpo, actual: Cuerpo): boolean {
  return Object.entries(cambios).some(([clave, valor]) => valor !== actual[clave]);
}

const CAMPOS_DESCRIPTIVOS_CALZADO = ['marca', 'modelo', 'color', 'talla', 'descripcion', 'imagen_url', 'visible_catalogo'] as const;
const MOTIVO_EDICION_FICHA = 'Actualización desde la ficha del calzado.';

/** `/api/calzado`: catálogo maestro con la forma de la entidad `Calzado` del frontend. */
export class CalzadoControlador {
  constructor(private readonly casos: CasosUsoCatalogos['inventario']) {}

  /** GET /api/calzado?busqueda=&marca=&color=&talla=&con_existencia_en=&incluir_inactivos= */
  listar: RequestHandler = async (req, res) => {
    const conExistenciaEn = uuidConsulta(req, 'con_existencia_en');
    const consulta = sinIndefinidos({
      busqueda: textoConsulta(req, 'busqueda'),
      marca: textoConsulta(req, 'marca'),
      modelo: textoConsulta(req, 'modelo'),
      color: textoConsulta(req, 'color'),
      talla: numeroConsulta(req, 'talla'),
      sucursal_id: conExistenciaEn,
      con_stock: conExistenciaEn ? true : undefined,
      // Sin `incluir_inactivos` solo el calzado activo (el caso de uso lo fuerza para V y A).
      activo: booleanoConsulta(req, 'incluir_inactivos') ? undefined : true,
    });
    const contexto = contextoDe(req);
    responder(res, 200, await todasLasPaginas((paginacion) => this.casos.listar(contexto, consulta, paginacion)));
  };

  /** GET /api/calzado/clave?marca=&modelo=&color=&talla= → 404 si no existe. */
  porClave: RequestHandler = async (req, res) => {
    const marca = textoConsulta(req, 'marca');
    const modelo = textoConsulta(req, 'modelo');
    const color = textoConsulta(req, 'color');
    const talla = numeroConsulta(req, 'talla');
    if (!marca || !modelo || !color || talla === undefined) {
      throw new ErrorValidacion('Indica marca, modelo, color y talla.');
    }
    responder(res, 200, await this.casos.buscarPorClave(contextoDe(req), { marca, modelo, color, talla }));
  };

  /** GET /api/calzado/:id */
  obtener: RequestHandler = async (req, res) => {
    responder(res, 200, await this.casos.obtener(contextoDe(req), idDe(req)));
  };

  /** POST /api/calzado → 201 */
  crear: RequestHandler = async (req, res) => {
    responder(res, 201, await this.casos.crear(contextoDe(req), req.body));
  };

  /**
   * PATCH /api/calzado/:id con cambios parciales. Se reparte entre los casos de uso que ya
   * existen: datos descriptivos, estado (baja/reactivación) y, si cambian `costo_adquisicion`
   * o `en_oferta`, el cambio de precios auditado (solo DUENO y GERENTE).
   */
  actualizar: RequestHandler = async (req, res) => {
    const contexto = contextoDe(req);
    const id = idDe(req);
    const cuerpo = cuerpoDe(req);
    const actual = (await this.casos.obtener(contexto, id)) as unknown as Cuerpo;

    const descriptivos = presentes(cuerpo, CAMPOS_DESCRIPTIVOS_CALZADO);
    if (difiere(descriptivos, actual)) {
      const base = Object.fromEntries(CAMPOS_DESCRIPTIVOS_CALZADO.map((clave) => [clave, actual[clave]]));
      await this.casos.actualizar(contexto, id, { ...base, ...descriptivos });
    }

    if (typeof cuerpo['activo'] === 'boolean' && cuerpo['activo'] !== actual['activo']) {
      await this.casos.cambiarEstado(contexto, id, { activo: cuerpo['activo'] });
    }

    const precios = presentes(cuerpo, ['costo_adquisicion', 'en_oferta']);
    if (difiere(precios, actual)) {
      await this.casos.actualizarPrecios(contexto, id, {
        costo_adquisicion: actual['costo_adquisicion'],
        precio_publico: actual['precio_publico'],
        precio_minimo: actual['precio_minimo'],
        precio_fijo: actual['precio_fijo'],
        en_oferta: actual['en_oferta'],
        ...precios,
        motivo: typeof cuerpo['motivo'] === 'string' && cuerpo['motivo'].trim() ? cuerpo['motivo'] : MOTIVO_EDICION_FICHA,
      });
    }

    responder(res, 200, await this.casos.obtener(contexto, id));
  };

  /**
   * POST /api/calzado/:id/precios { precio_publico, precio_minimo, precio_fijo, motivo }
   * → `{ calzado, historial }`. Conserva el costo y la oferta vigentes.
   */
  registrarPrecio: RequestHandler = async (req, res) => {
    const contexto = contextoDe(req);
    const id = idDe(req);
    const cuerpo = cuerpoDe(req);
    const actual = (await this.casos.obtener(contexto, id)) as unknown as Cuerpo;
    const calzado = await this.casos.actualizarPrecios(contexto, id, {
      costo_adquisicion: actual['costo_adquisicion'],
      en_oferta: actual['en_oferta'],
      ...presentes(cuerpo, ['precio_publico', 'precio_minimo', 'precio_fijo', 'en_oferta', 'costo_adquisicion', 'motivo']),
    });
    const { elementos } = await this.casos.historialPrecios(contexto, id, { pagina: 1, por_pagina: 1 });
    responder(res, 201, { calzado, historial: elementos[0] ?? null });
  };

  /** GET /api/historial-precios?calzado_id=&desde=&hasta= */
  historial: RequestHandler = async (req, res) => {
    const calzadoId = uuidConsulta(req, 'calzado_id');
    if (!calzadoId) {
      throw new ErrorValidacion('Indica el calzado.', { calzado_id: ['El calzado es obligatorio.'] });
    }
    const desde = fechaConsulta(req, 'desde');
    const hasta = fechaConsulta(req, 'hasta');
    const contexto = contextoDe(req);
    const registros = await todasLasPaginas((paginacion) => this.casos.historialPrecios(contexto, calzadoId, paginacion));
    const finHasta = hasta ? hasta.getTime() + 24 * 60 * 60 * 1000 : undefined;
    responder(
      res,
      200,
      registros.filter((registro) => {
        const instante = new Date(registro.fecha).getTime();
        return (!desde || instante >= desde.getTime()) && (finHasta === undefined || instante < finHasta);
      }),
    );
  };
}

/** `/api/existencias`: stock por sucursal con las unidades apartadas. */
export class ExistenciasControlador {
  constructor(private readonly casos: CasosUsoCatalogos['inventario']) {}

  /** GET /api/existencias?sucursal_id=&calzado_id= */
  listar: RequestHandler = async (req, res) => {
    const consulta = sinIndefinidos({
      sucursal_id: uuidConsulta(req, 'sucursal_id'),
      calzado_id: uuidConsulta(req, 'calzado_id'),
    });
    responder(res, 200, await this.casos.listarExistencias(contextoDe(req), consulta));
  };

  /** GET /api/existencias/:sucursal_id/:calzado_id → 404 si no hay registro. */
  obtener: RequestHandler = async (req, res) => {
    responder(
      res,
      200,
      await this.casos.obtenerExistencia(contextoDe(req), idDe(req, 'sucursal_id'), idDe(req, 'calzado_id')),
    );
  };
}

/** PATCH parciales y búsquedas auxiliares que usa el frontend sobre sucursales, empleados y clientes. */
export class CatalogosParcialesControlador {
  constructor(private readonly casos: CasosUsoCatalogos) {}

  /** PATCH /api/sucursales/:id → PUT con los datos vigentes + los enviados. */
  actualizarSucursal: RequestHandler = async (req, res) => {
    const { actor } = contextoDe(req);
    const id = idDe(req);
    const actual = (await this.casos.sucursales.obtener(actor, id)) as unknown as Cuerpo;
    const base = presentes(actual, ['clave', 'nombre', 'domicilio', 'telefono', 'whatsapp', 'horario', 'activa']);
    responder(res, 200, await this.casos.sucursales.actualizar(actor, id, { ...base, ...cuerpoDe(req) }));
  };

  /** PATCH /api/empleados/:id → datos (PUT) y/o `activo` (PATCH /estado). */
  actualizarEmpleado: RequestHandler = async (req, res) => {
    const { actor } = contextoDe(req);
    const id = idDe(req);
    const cuerpo = cuerpoDe(req);
    const actual = (await this.casos.empleados.obtener(actor, id)) as unknown as Cuerpo;
    const datos = presentes(cuerpo, ['nombre_completo', 'correo', 'telefono', 'rol', 'sucursal_id']);
    let empleado: unknown = actual;
    if (difiere(datos, actual)) {
      const base = presentes(actual, ['nombre_completo', 'correo', 'telefono', 'rol', 'sucursal_id']);
      empleado = await this.casos.empleados.actualizar(actor, id, { ...base, ...datos });
    }
    if (typeof cuerpo['activo'] === 'boolean' && cuerpo['activo'] !== actual['activo']) {
      empleado = await this.casos.empleados.cambiarEstado(actor, id, { activo: cuerpo['activo'] });
    }
    responder(res, 200, empleado);
  };

  /** GET /api/empleados/existe-correo?correo=&excluir_id= → `{ existe }`. */
  existeCorreo: RequestHandler = async (req, res) => {
    const correo = textoConsulta(req, 'correo')?.toLowerCase();
    if (!correo) throw new ErrorValidacion('Indica el correo.', { correo: ['El correo es obligatorio.'] });
    const excluirId = uuidConsulta(req, 'excluir_id');
    const { actor } = contextoDe(req);
    const empleados = await todasLasPaginas((paginacion) => this.casos.empleados.listar(actor, { busqueda: correo }, paginacion));
    const existe = empleados.some((empleado) => empleado.correo.toLowerCase() === correo && empleado.id !== excluirId);
    responder(res, 200, { existe });
  };

  /** PATCH /api/clientes/:id → PUT con los datos vigentes + los enviados. */
  actualizarCliente: RequestHandler = async (req, res) => {
    const contexto = contextoDe(req);
    const id = idDe(req);
    const actual = (await this.casos.clientes.obtener(contexto, id)) as unknown as Cuerpo;
    const base = presentes(actual, ['nombre_completo', 'telefono', 'observaciones']);
    responder(res, 200, await this.casos.clientes.actualizar(contexto.actor, id, { ...base, ...cuerpoDe(req) }));
  };

  /** GET /api/clientes/telefono/:telefono → 404 si no hay un cliente con ese teléfono. */
  porTelefono: RequestHandler = async (req, res) => {
    const telefono = String((req.params as Record<string, unknown>)['telefono'] ?? '').replace(/\D/g, '');
    if (!telefono) throw new ErrorValidacion('Indica el teléfono.', { telefono: ['El teléfono es obligatorio.'] });
    const contexto = contextoDe(req);
    const clientes = await todasLasPaginas((paginacion) => this.casos.clientes.listar(contexto, { busqueda: telefono }, paginacion));
    const cliente = clientes.find((c) => (c.telefono ?? '').replace(/\D/g, '') === telefono);
    if (!cliente) throw new ErrorRecursoNoEncontrado('No hay un cliente con ese teléfono.');
    responder(res, 200, cliente);
  };
}
