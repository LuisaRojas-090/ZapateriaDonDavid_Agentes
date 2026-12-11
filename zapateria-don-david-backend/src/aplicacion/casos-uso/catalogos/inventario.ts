/**
 * Casos de uso del catálogo maestro de calzado, existencias y precios (agente 05).
 *
 *   GET   /api/inventario                         todos los roles (costos solo DUENO/GERENTE)
 *   GET   /api/inventario/:id                     todos los roles (costos solo DUENO/GERENTE)
 *   POST  /api/inventario                         DUENO · GERENTE · ALMACENISTA (201)
 *   PUT   /api/inventario/:id                     DUENO · GERENTE · ALMACENISTA (sin precios)
 *   PATCH /api/inventario/:id/estado              DUENO · GERENTE
 *   PATCH /api/inventario/:id/visibilidad         DUENO · GERENTE · ALMACENISTA
 *   PATCH /api/inventario/:id/precios             DUENO · GERENTE (con bitácora obligatoria)
 *   GET   /api/inventario/:id/historial-precios   DUENO · GERENTE
 *
 * Toda salida de calzado pasa por `calzadoParaRol`: VENDEDOR y ALMACENISTA nunca reciben
 * `costo_adquisicion` ni `margen_utilidad`.
 */
import {
  ErrorConflictoNegocio,
  ErrorPermisos,
  ErrorValidacion,
  asegurarPermiso,
  asegurarValido,
  pesosACentavos,
  tieneAlcanceGlobal,
  tienePermiso,
  validarAltaCalzado,
  validarCambioPrecios,
  validarEdicionCalzado,
  validarEstadoCalzado,
  validarVisibilidadCalzado,
  type Calzado,
  type ErroresPorCampo,
  type HistorialPrecio,
} from '../../../dominio/index.js';
import type {
  CalzadoConExistencias,
  CambiosDescriptivosCalzado,
  CambiosPreciosCalzado,
  ExistenciaConApartados,
  FiltrosExistencias,
  FiltrosInventario,
  HistorialPrecioDetallado,
  Paginacion,
} from '../../puertos/index.js';
import {
  booleanoOpcional,
  existeOFalla,
  paginado,
  texto,
  textoOpcional,
  type ContextoOperacion,
  type DependenciasCatalogos,
  type ListadoPaginado,
} from './dependencias.js';
import { calzadoParaRol, historialADto, type CalzadoDto } from './dtos.js';

export interface ConsultaInventario {
  sucursal_id?: string;
  con_stock?: boolean;
  marca?: string;
  modelo?: string;
  color?: string;
  talla?: number;
  activo?: boolean;
  visible_catalogo?: boolean;
  busqueda?: string;
}

type Datos = Record<string, unknown>;

function leerDescriptivos(datos: Datos, visibleActual: boolean): CambiosDescriptivosCalzado {
  return {
    marca: texto(datos['marca']),
    modelo: texto(datos['modelo']),
    color: texto(datos['color']),
    talla: datos['talla'] as number,
    descripcion: textoOpcional(datos['descripcion']),
    imagen_url: textoOpcional(datos['imagen_url']),
    visible_catalogo: booleanoOpcional(datos['visible_catalogo']) ?? visibleActual,
  };
}

function leerPrecios(datos: Datos, enOfertaActual: boolean): CambiosPreciosCalzado {
  return {
    costo_adquisicion: pesosACentavos(datos['costo_adquisicion'] as number),
    precio_publico: pesosACentavos(datos['precio_publico'] as number),
    precio_minimo: pesosACentavos(datos['precio_minimo'] as number),
    precio_fijo: datos['precio_fijo'] as boolean,
    en_oferta: booleanoOpcional(datos['en_oferta']) ?? enOfertaActual,
  };
}

const CAMPOS_PRECIO = ['costo_adquisicion', 'precio_publico', 'precio_minimo', 'precio_fijo', 'en_oferta'] as const;

export class GestionInventario {
  constructor(private readonly deps: DependenciasCatalogos) {}

  /** Consulta filtrable con existencias desglosadas por tienda. */
  async listar(
    { actor, sucursalActiva }: ContextoOperacion,
    consulta: ConsultaInventario,
    paginacion: Paginacion,
  ): Promise<ListadoPaginado<CalzadoDto<CalzadoConExistencias>>> {
    asegurarPermiso(actor, 'inventario.leer');
    // El middleware de alcance ya rechazó `sucursal_id` ajenas; el Dueño puede elegir cualquiera.
    const alcance = tieneAlcanceGlobal(actor.rol) ? (consulta.sucursal_id ?? sucursalActiva) : sucursalActiva;

    const filtros: FiltrosInventario = { alcance };
    for (const campo of ['marca', 'modelo', 'color', 'busqueda'] as const) {
      const valor = consulta[campo]?.trim();
      if (valor) filtros[campo] = valor;
    }
    if (consulta.talla !== undefined) filtros.talla = consulta.talla;
    if (consulta.con_stock !== undefined) filtros.con_stock = consulta.con_stock;
    if (consulta.visible_catalogo !== undefined) filtros.visible_catalogo = consulta.visible_catalogo;
    // Quien no administra el catálogo solo ve calzado activo.
    if (tienePermisoBaja(actor.rol)) {
      if (consulta.activo !== undefined) filtros.activo = consulta.activo;
    } else {
      filtros.activo = true;
    }

    const resultado = await this.deps.catalogos.listarInventario(filtros, paginacion);
    return paginado(resultado, paginacion, (calzado) => calzadoParaRol(calzado, actor.rol));
  }

  async obtener(
    { actor, sucursalActiva }: ContextoOperacion,
    calzadoId: string,
  ): Promise<CalzadoDto<CalzadoConExistencias>> {
    asegurarPermiso(actor, 'inventario.leer');
    const calzado = existeOFalla(
      await this.deps.catalogos.buscarCalzadoPorId(calzadoId, sucursalActiva),
      'El calzado no existe.',
    );
    if (!calzado.activo && !tienePermisoBaja(actor.rol)) throw new ErrorPermisos('Este calzado está dado de baja.');
    return calzadoParaRol(calzado, actor.rol);
  }

  /**
   * Existencias por sucursal (`GET /api/existencias`). El stock por tienda ya es visible para
   * todos los roles en el desglose de `GET /api/inventario`, así que aquí no se limita a la
   * sucursal propia: se filtra por la `sucursal_id` pedida o se devuelven todas.
   */
  async listarExistencias(
    { actor }: ContextoOperacion,
    consulta: { sucursal_id?: string; calzado_id?: string },
  ): Promise<ExistenciaConApartados[]> {
    asegurarPermiso(actor, 'inventario.leer');
    const filtros: FiltrosExistencias = { alcance: consulta.sucursal_id ?? null };
    if (consulta.calzado_id) filtros.calzado_id = consulta.calzado_id;
    if (!tienePermisoBaja(actor.rol)) filtros.solo_calzado_activo = true;
    return this.deps.catalogos.listarExistencias(filtros);
  }

  async obtenerExistencia(contexto: ContextoOperacion, sucursalId: string, calzadoId: string): Promise<ExistenciaConApartados> {
    const [existencia] = await this.listarExistencias(contexto, { sucursal_id: sucursalId, calzado_id: calzadoId });
    return existeOFalla(existencia ?? null, 'No hay existencia registrada de ese calzado en la sucursal.');
  }

  /** Búsqueda exacta (sin distinguir mayúsculas) por la clave marca + modelo + color + talla. */
  async buscarPorClave(
    contexto: ContextoOperacion,
    clave: { marca: string; modelo: string; color: string; talla: number },
  ): Promise<CalzadoDto<CalzadoConExistencias>> {
    const { actor, sucursalActiva } = contexto;
    asegurarPermiso(actor, 'inventario.leer');
    const filtros: FiltrosInventario = {
      alcance: sucursalActiva,
      marca: clave.marca,
      modelo: clave.modelo,
      color: clave.color,
      talla: clave.talla,
    };
    if (!tienePermisoBaja(actor.rol)) filtros.activo = true;
    const { elementos } = await this.deps.catalogos.listarInventario(filtros, { pagina: 1, por_pagina: 100 });
    const igual = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
    const calzado = elementos.find(
      (c) => igual(c.marca, clave.marca) && igual(c.modelo, clave.modelo) && igual(c.color, clave.color) && c.talla === clave.talla,
    );
    return calzadoParaRol(existeOFalla(calzado ?? null, 'No existe un calzado con esa marca, modelo, color y talla.'), actor.rol);
  }

  /**
   * Alta de un SKU en el catálogo maestro. Se inicializan existencias en 0 para TODAS las
   * sucursales; `existencias_iniciales` (opcional) fija cantidades distintas de 0.
   * GERENTE y ALMACENISTA solo pueden cargar unidades en su propia sucursal.
   */
  async crear({ actor }: ContextoOperacion, entrada: unknown): Promise<CalzadoDto<CalzadoConExistencias>> {
    asegurarPermiso(actor, 'inventario.editar');
    asegurarValido(validarAltaCalzado(entrada));
    const datos = entrada as Datos;
    const { catalogos, uuid, reloj, transacciones } = this.deps;

    const descriptivos = leerDescriptivos(datos, false);
    if (await catalogos.existeCombinacionCalzado(descriptivos)) {
      throw new ErrorConflictoNegocio('Ya existe un calzado con esa marca, modelo, color y talla.', {
        talla: ['Esta talla ya está registrada para ese modelo y color.'],
      });
    }

    const sucursales = await catalogos.listarSucursales({});
    const idsSucursales = new Set(sucursales.map((sucursal) => sucursal.id));
    const cantidades = new Map<string, number>();
    const errores: ErroresPorCampo = {};
    const iniciales = Array.isArray(datos['existencias_iniciales']) ? (datos['existencias_iniciales'] as Datos[]) : [];
    iniciales.forEach((existencia, indice) => {
      const sucursalId = texto(existencia['sucursal_id']);
      const cantidad = existencia['cantidad'] as number;
      if (!idsSucursales.has(sucursalId)) {
        errores[`existencias_iniciales[${indice}].sucursal_id`] = ['La sucursal seleccionada no existe.'];
        return;
      }
      if (cantidad > 0 && !tieneAlcanceGlobal(actor.rol) && sucursalId !== actor.sucursal_id) {
        throw new ErrorPermisos('Solo puedes cargar existencias iniciales en tu sucursal.');
      }
      cantidades.set(sucursalId, cantidad);
    });
    if (Object.keys(errores).length > 0) throw new ErrorValidacion('Revisa los campos marcados.', errores);

    const ahora = reloj.ahora();
    const calzado: Calzado = {
      id: uuid.generar(),
      ...descriptivos,
      ...leerPrecios(datos, false),
      activo: true,
      creado_en: ahora,
      actualizado_en: ahora,
    };
    const existencias = sucursales.map((sucursal) => ({
      id: uuid.generar(),
      sucursal_id: sucursal.id,
      cantidad: cantidades.get(sucursal.id) ?? 0,
    }));

    const creado = await transacciones.ejecutar((contexto) => catalogos.crearCalzado(contexto, calzado, existencias));
    return calzadoParaRol(creado, actor.rol);
  }

  /** Datos descriptivos. Marca, modelo, color y talla no cambian si el SKU tiene stock. */
  async actualizar(contexto: ContextoOperacion, calzadoId: string, entrada: unknown) {
    const { actor } = contexto;
    asegurarPermiso(actor, 'inventario.editar');
    const { catalogos, transacciones } = this.deps;
    const actual = existeOFalla(await catalogos.buscarCalzadoPorId(calzadoId), 'El calzado no existe.');
    asegurarValido(validarEdicionCalzado(entrada));
    const cambios = leerDescriptivos(entrada as Datos, actual.visible_catalogo);

    const cambiaIdentidad =
      cambios.marca.toLowerCase() !== actual.marca.toLowerCase() ||
      cambios.modelo.toLowerCase() !== actual.modelo.toLowerCase() ||
      cambios.color.toLowerCase() !== actual.color.toLowerCase() ||
      cambios.talla !== actual.talla;
    if (cambiaIdentidad) {
      if (actual.existencia_total > 0) {
        throw new ErrorConflictoNegocio(
          'No se puede cambiar marca, modelo, color o talla de un calzado con existencias: registra un cambio de talla o un movimiento de almacén.',
        );
      }
      if (await catalogos.existeCombinacionCalzado(cambios, calzadoId)) {
        throw new ErrorConflictoNegocio('Ya existe un calzado con esa marca, modelo, color y talla.', {
          talla: ['Esta talla ya está registrada para ese modelo y color.'],
        });
      }
    }

    await transacciones.ejecutar((tx) => catalogos.actualizarDatosCalzado(tx, calzadoId, cambios));
    return this.#releer(contexto, calzadoId);
  }

  /** Baja lógica o reactivación. */
  async cambiarEstado(contexto: ContextoOperacion, calzadoId: string, entrada: unknown) {
    asegurarPermiso(contexto.actor, 'inventario.baja');
    asegurarValido(validarEstadoCalzado(entrada));
    const activo = (entrada as { activo: boolean }).activo;
    const { catalogos, transacciones } = this.deps;
    await transacciones.ejecutar((tx) => catalogos.cambiarEstadoCalzado(tx, calzadoId, activo));
    return this.#releer(contexto, calzadoId);
  }

  async cambiarVisibilidad(contexto: ContextoOperacion, calzadoId: string, entrada: unknown) {
    asegurarPermiso(contexto.actor, 'inventario.visibilidad');
    asegurarValido(validarVisibilidadCalzado(entrada));
    const visible = (entrada as { visible_catalogo: boolean }).visible_catalogo;
    const { catalogos, transacciones } = this.deps;
    await transacciones.ejecutar((tx) => catalogos.cambiarVisibilidadCalzado(tx, calzadoId, visible));
    return this.#releer(contexto, calzadoId);
  }

  /**
   * Cambio de precios auditado. En UNA transacción: bloquea la fila (`FOR UPDATE`), lee los
   * precios vigentes, actualiza y registra el historial con usuario, sucursal, fecha y motivo.
   * Si la bitácora no se puede escribir, el cambio de precio se revierte.
   */
  async actualizarPrecios(contexto: ContextoOperacion, calzadoId: string, entrada: unknown) {
    const { actor, sucursalActiva } = contexto;
    asegurarPermiso(actor, 'precios.gestionar');
    asegurarValido(validarCambioPrecios(entrada));
    const datos = entrada as Datos;
    const motivo = texto(datos['motivo']);
    const { catalogos, transacciones, uuid, reloj } = this.deps;

    await transacciones.ejecutar(async (tx) => {
      const actual = existeOFalla(await catalogos.bloquearCalzado(tx, calzadoId), 'El calzado no existe.');
      const precios = leerPrecios(datos, actual.en_oferta);
      if (CAMPOS_PRECIO.every((campo) => precios[campo] === actual[campo])) {
        throw new ErrorValidacion('Los precios indicados son iguales a los vigentes: no hay cambios que registrar.');
      }
      const historial: HistorialPrecio = {
        id: uuid.generar(),
        calzado_id: calzadoId,
        usuario_id: actor.empleado_id,
        sucursal_id: sucursalActiva,
        precio_anterior: actual.precio_publico,
        precio_nuevo: precios.precio_publico,
        precio_minimo_anterior: actual.precio_minimo,
        precio_minimo_nuevo: precios.precio_minimo,
        motivo,
        fecha: reloj.ahora(),
      };
      return catalogos.actualizarPreciosCalzado(tx, calzadoId, precios, historial);
    });
    return this.#releer(contexto, calzadoId);
  }

  async historialPrecios(
    { actor }: ContextoOperacion,
    calzadoId: string,
    paginacion: Paginacion,
  ): Promise<ListadoPaginado<HistorialPrecioDetallado>> {
    asegurarPermiso(actor, 'precios.gestionar');
    const { catalogos } = this.deps;
    existeOFalla(await catalogos.buscarCalzadoPorId(calzadoId), 'El calzado no existe.');
    const resultado = await catalogos.listarHistorialPrecios(calzadoId, paginacion);
    return paginado(resultado, paginacion, historialADto);
  }

  async #releer({ actor, sucursalActiva }: ContextoOperacion, calzadoId: string) {
    const calzado = existeOFalla(
      await this.deps.catalogos.buscarCalzadoPorId(calzadoId, sucursalActiva),
      'El calzado no existe.',
    );
    return calzadoParaRol(calzado, actor.rol);
  }
}

/** DUENO y GERENTE administran altas y bajas: ven también el calzado inactivo. */
function tienePermisoBaja(rol: ContextoOperacion['actor']['rol']): boolean {
  return tienePermiso(rol, 'inventario.baja');
}
