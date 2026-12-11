/**
 * Casos de uso públicos de solo lectura (agente 09): catálogo por sucursal, detalle de un
 * calzado con su matriz de tallas, consulta de apartado por folio + teléfono, directorio
 * de sucursales y estado del servicio.
 *
 * Seguridad: todo calzado sale por `sanitizarCalzadoPublico` (lista blanca del dominio), así
 * que `costo_adquisicion`, `precio_minimo`, `margen_utilidad`, `activo`, `visible_catalogo`
 * y la auditoría nunca llegan al visitante. La consulta de apartado no devuelve ningún dato
 * del cliente y responde 404 neutral si folio y teléfono no coinciden a la vez.
 *
 * Montos: en el dominio viven en centavos; aquí se convierten a pesos (`centavosAPesos`).
 */
import {
  ErrorRecursoNoEncontrado,
  ErrorValidacion,
  FORMATOS,
  centavosAPesos,
  sanitizarCalzadoPublico,
  type CalzadoPublico,
  type ErroresPorCampo,
} from '../../../dominio/index.js';
import type {
  ApartadoPublico,
  CalzadoCatalogo,
  DisponibilidadSucursal,
  FiltrosCatalogoPublico,
  Paginacion,
  Reloj,
  RepositorioPublico,
  SucursalPublica,
} from '../../puertos/index.js';
import type { ListadoPaginado } from '../catalogos/dependencias.js';

export interface DependenciasPublico {
  publico: RepositorioPublico;
  reloj: Reloj;
  /** WhatsApp general de la tienda (`WHATSAPP_TIENDA`); si falta, se usa el de una sucursal. */
  whatsappTienda: string | null;
}

// ─────────────────────────────── DTO de salida ───────────────────────────────

export type CalzadoPublicoDto = CalzadoPublico;

export interface ProductoCatalogoDto extends CalzadoPublicoDto {
  disponibilidad: DisponibilidadSucursal[];
  /** Suma de existencias en todas las sucursales activas. */
  total_disponible: number;
}

export interface TallaCatalogoDto {
  id: string;
  talla: number;
  precio_publico: number;
  precio_fijo: boolean;
  en_oferta: boolean;
  disponibilidad: DisponibilidadSucursal[];
  total_disponible: number;
}

export interface DetalleProductoCatalogoDto extends ProductoCatalogoDto {
  /** Matriz de tallas del mismo marca + modelo + color, con existencias por sucursal. */
  tallas: TallaCatalogoDto[];
  /** Número para enlaces wa.me (formato internacional sin "+"), o `null` si no hay ninguno. */
  whatsapp_tienda: string | null;
}

export type ApartadoPublicoDto = Omit<ApartadoPublico, 'abonos'> & {
  abonos: { monto: number; fecha: Date }[];
};

export interface EstadoSalud {
  estado: 'ok' | 'degradado';
  base_datos: 'conectada' | 'sin_conexion';
  instante: Date;
}

/** Filtros tal como llegan del query string (ya tipados por el controlador). */
export interface FiltrosCatalogoEntrada {
  sucursal_id?: string | undefined;
  busqueda?: string | undefined;
  marca?: string | undefined;
  talla?: number | undefined;
  color?: string | undefined;
  solo_ofertas?: boolean | undefined;
}

const LONGITUD_MAXIMA_FILTRO = 80;

function calzadoADto(calzado: CalzadoPublico): CalzadoPublicoDto {
  return { ...calzado, precio_publico: centavosAPesos(calzado.precio_publico) };
}

function totalDisponible(disponibilidad: readonly DisponibilidadSucursal[]): number {
  return disponibilidad.reduce((suma, sucursal) => suma + sucursal.existencias, 0);
}

function productoADto({ calzado, disponibilidad }: CalzadoCatalogo): ProductoCatalogoDto {
  return {
    ...calzadoADto(sanitizarCalzadoPublico(calzado)),
    disponibilidad,
    total_disponible: totalDisponible(disponibilidad),
  };
}

function tallaADto({ calzado, disponibilidad }: CalzadoCatalogo): TallaCatalogoDto {
  return {
    id: calzado.id,
    talla: calzado.talla,
    precio_publico: centavosAPesos(calzado.precio_publico),
    precio_fijo: calzado.precio_fijo,
    en_oferta: calzado.en_oferta,
    disponibilidad,
    total_disponible: totalDisponible(disponibilidad),
  };
}

function textoFiltro(valor: string | undefined, campo: string, errores: ErroresPorCampo): string | undefined {
  if (valor === undefined) return undefined;
  const limpio = valor.trim();
  if (limpio === '') return undefined;
  if (limpio.length > LONGITUD_MAXIMA_FILTRO) {
    errores[campo] = [`Máximo ${LONGITUD_MAXIMA_FILTRO} caracteres.`];
    return undefined;
  }
  return limpio;
}

/** Valida y normaliza los filtros del catálogo (400 con los campos marcados). */
export function normalizarFiltrosCatalogo(entrada: FiltrosCatalogoEntrada): FiltrosCatalogoPublico {
  const errores: ErroresPorCampo = {};
  const filtros: FiltrosCatalogoPublico = {};

  if (entrada.sucursal_id !== undefined) {
    if (FORMATOS.uuid.test(entrada.sucursal_id)) filtros.sucursal_id = entrada.sucursal_id;
    else errores['sucursal_id'] = ['Identificador inválido.'];
  }
  if (entrada.talla !== undefined) {
    const talla = entrada.talla;
    if (talla >= 10 && talla <= 35 && Number.isInteger(talla * 2)) filtros.talla = talla;
    else errores['talla'] = ['La talla debe estar entre 10 y 35, en múltiplos de 0.5.'];
  }
  const marca = textoFiltro(entrada.marca, 'marca', errores);
  const color = textoFiltro(entrada.color, 'color', errores);
  const busqueda = textoFiltro(entrada.busqueda, 'busqueda', errores);
  if (marca !== undefined) filtros.marca = marca;
  if (color !== undefined) filtros.color = color;
  if (busqueda !== undefined) filtros.busqueda = busqueda;
  if (entrada.solo_ofertas !== undefined) filtros.solo_ofertas = entrada.solo_ofertas;

  if (Object.keys(errores).length > 0) throw new ErrorValidacion('Revisa los filtros.', errores);
  return filtros;
}

export class ConsultasPublicas {
  constructor(private readonly deps: DependenciasPublico) {}

  /** GET /api/publico/catalogo */
  async listarCatalogo(
    entrada: FiltrosCatalogoEntrada,
    paginacion: Paginacion,
  ): Promise<ListadoPaginado<ProductoCatalogoDto>> {
    const resultado = await this.deps.publico.listarCatalogo(normalizarFiltrosCatalogo(entrada), paginacion);
    return {
      elementos: resultado.elementos.map(productoADto),
      total: resultado.total,
      pagina: paginacion.pagina,
      por_pagina: paginacion.por_pagina,
    };
  }

  /** GET /api/publico/catalogo/:id */
  async obtenerProducto(calzadoId: string): Promise<DetalleProductoCatalogoDto> {
    const detalle = await this.deps.publico.buscarCalzadoCatalogo(calzadoId);
    if (!detalle) throw new ErrorRecursoNoEncontrado('El calzado no existe o no está disponible en el catálogo.');

    const conExistencia = detalle.disponibilidad.find((sucursal) => sucursal.disponible && sucursal.whatsapp);
    const cualquiera = detalle.disponibilidad.find((sucursal) => sucursal.whatsapp);
    return {
      ...productoADto(detalle),
      tallas: detalle.tallas.map(tallaADto),
      whatsapp_tienda: this.deps.whatsappTienda ?? conExistencia?.whatsapp ?? cualquiera?.whatsapp ?? null,
    };
  }

  /** GET /api/publico/sucursales */
  listarSucursales(): Promise<SucursalPublica[]> {
    return this.deps.publico.listarSucursalesActivas();
  }

  /** GET /api/publico/apartados/consulta?folio=&telefono= (ambos obligatorios). */
  async consultarApartado(folioEntrada: string | undefined, telefonoEntrada: string | undefined): Promise<ApartadoPublicoDto> {
    const errores: ErroresPorCampo = {};
    const folio = (folioEntrada ?? '').trim().toUpperCase();
    const telefono = (telefonoEntrada ?? '').replace(/[\s\-().]/g, '');
    if (folio === '') errores['folio'] = ['El folio es obligatorio.'];
    else if (!FORMATOS.folio.test(folio) || !folio.startsWith('A-')) {
      errores['folio'] = ['El folio de apartado tiene el formato A-CLAVE-AAAAMMDD-0000.'];
    }
    if (telefono === '') errores['telefono'] = ['El teléfono es obligatorio.'];
    else if (!FORMATOS.telefono.test(telefono)) errores['telefono'] = ['El teléfono debe tener 10 dígitos.'];
    if (Object.keys(errores).length > 0) throw new ErrorValidacion('Revisa los datos de la consulta.', errores);

    const apartado = await this.deps.publico.consultarApartado(folio, telefono);
    // Mensaje neutral: no revela si el folio existe con otro teléfono.
    if (!apartado) throw new ErrorRecursoNoEncontrado('No encontramos un apartado con ese folio y teléfono.');

    return {
      ...apartado,
      precio_total: centavosAPesos(apartado.precio_total),
      total_abonado: centavosAPesos(apartado.total_abonado),
      saldo_restante: centavosAPesos(apartado.saldo_restante),
      calzado: calzadoADto(apartado.calzado),
      abonos: apartado.abonos.map((abono) => ({ monto: centavosAPesos(abono.monto), fecha: abono.fecha })),
    };
  }

  /** GET /api/salud */
  async salud(): Promise<EstadoSalud> {
    const conectada = await this.deps.publico.verificarConexion();
    return {
      estado: conectada ? 'ok' : 'degradado',
      base_datos: conectada ? 'conectada' : 'sin_conexion',
      instante: this.deps.reloj.ahora(),
    };
  }
}

export interface CasosUsoPublico {
  consultas: ConsultasPublicas;
}

/** Fábrica para el contenedor. */
export function crearCasosUsoPublico(deps: DependenciasPublico): CasosUsoPublico {
  return { consultas: new ConsultasPublicas(deps) };
}
