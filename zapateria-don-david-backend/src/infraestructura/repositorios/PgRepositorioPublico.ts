/**
 * Repositorio PostgreSQL de las consultas públicas de solo lectura (agente 09).
 *
 * - Catálogo: solo calzado `activo AND visible_catalogo` (aprovecha `ix_calzado_catalogo`).
 *   Lee el `Calzado` completo con su normalizador; la lista blanca pública
 *   (`sanitizarCalzadoPublico`) la aplica el caso de uso, única fuente de verdad.
 * - Disponibilidad: una fila por sucursal ACTIVA (LEFT JOIN, 0 si no hay registro de
 *   existencias). `existencias_sucursal.cantidad` ya descuenta los apartados vigentes.
 * - Consulta de apartado: coincidencia exacta de folio Y teléfono del cliente; nunca
 *   devuelve nombre, id ni otros datos del cliente.
 *
 * Todas las consultas son de solo lectura y usan parámetros posicionales (sin SQL dinámico
 * con datos del usuario).
 */
import type { Pool } from 'pg';
import {
  ErrorValidacion,
  calcularPorcentajeAvance,
  comoRegistro,
  leerDinero,
  leerEntero,
  leerEnum,
  leerFecha,
  leerFechaOpcional,
  leerTexto,
  leerTextoOpcional,
  normalizarCalzado,
  sanitizarCalzadoPublico,
  ESTADOS_APARTADO,
  type Calzado,
} from '../../dominio/index.js';
import type {
  ApartadoPublico,
  CalzadoCatalogo,
  DetalleCalzadoCatalogo,
  DisponibilidadSucursal,
  FiltrosCatalogoPublico,
  Paginacion,
  RepositorioPublico,
  ResultadoPaginado,
  SucursalPublica,
} from '../../aplicacion/puertos/index.js';
import { obtenerPool, type Consultor } from '../bd/conexion.js';

const COLUMNAS_CALZADO = `c.id, c.marca, c.modelo, c.color, c.talla, c.costo_adquisicion, c.precio_publico,
  c.precio_minimo, c.precio_fijo, c.en_oferta, c.visible_catalogo, c.imagen_url, c.descripcion, c.activo,
  c.creado_en, c.actualizado_en`;

const COLUMNAS_SUCURSAL_PUBLICA = 'id, nombre, domicilio, telefono, whatsapp, horario';

/** Escapa `%`, `_` y `\` para usar el texto dentro de un patrón ILIKE. */
function patronContiene(texto: string): string {
  return `%${texto.replace(/[\\%_]/g, (caracter) => `\\${caracter}`)}%`;
}

function totalDe(filas: readonly Record<string, unknown>[]): number {
  const primera = filas[0];
  return primera ? leerEntero(primera, 'total_filas', 'Paginación') : 0;
}

function sucursalPublicaDesde(fila: unknown, entidad = 'SucursalPublica'): SucursalPublica {
  const r = comoRegistro(fila, entidad);
  return {
    id: leerTexto(r, 'id', entidad),
    nombre: leerTexto(r, 'nombre', entidad),
    domicilio: leerTexto(r, 'domicilio', entidad),
    telefono: leerTexto(r, 'telefono', entidad),
    whatsapp: leerTextoOpcional(r, 'whatsapp', entidad),
    horario: leerTexto(r, 'horario', entidad),
  };
}

function esErrorFormatoPg(error: unknown): boolean {
  const codigo = typeof error === 'object' && error !== null ? (error as { code?: unknown }).code : undefined;
  return codigo === '22P02' || codigo === '22003';
}

export class PgRepositorioPublico implements RepositorioPublico {
  readonly #consultor: Consultor | null;

  /** `consultor` opcional para pruebas; por omisión, el pool compartido (perezoso). */
  constructor(consultor?: Consultor | Pool) {
    this.#consultor = consultor ?? null;
  }

  #lector(): Consultor {
    return this.#consultor ?? obtenerPool();
  }

  async #consultar(texto: string, valores: readonly unknown[]): Promise<Record<string, unknown>[]> {
    try {
      const { rows } = await this.#lector().query(texto, valores as unknown[]);
      return rows as Record<string, unknown>[];
    } catch (error) {
      if (esErrorFormatoPg(error)) throw new ErrorValidacion('Uno de los filtros no tiene un formato válido.');
      throw error;
    }
  }

  /** Disponibilidad por sucursal activa de cada calzado, agrupada por `calzado_id`. */
  async #disponibilidadDe(calzadoIds: readonly string[]): Promise<Map<string, DisponibilidadSucursal[]>> {
    const mapa = new Map<string, DisponibilidadSucursal[]>(calzadoIds.map((id) => [id, []]));
    if (calzadoIds.length === 0) return mapa;
    const filas = await this.#consultar(
      `SELECT ids.calzado_id, s.id AS sucursal_id, s.nombre AS nombre_sucursal, s.whatsapp,
              COALESCE(e.cantidad, 0) AS existencias
         FROM unnest($1::uuid[]) AS ids(calzado_id)
         CROSS JOIN sucursales s
         LEFT JOIN existencias_sucursal e ON e.calzado_id = ids.calzado_id AND e.sucursal_id = s.id
        WHERE s.activa
        ORDER BY s.nombre`,
      [calzadoIds],
    );
    for (const fila of filas) {
      const r = comoRegistro(fila, 'Disponibilidad');
      const existencias = Math.max(0, leerEntero(r, 'existencias', 'Disponibilidad'));
      mapa.get(leerTexto(r, 'calzado_id', 'Disponibilidad'))?.push({
        sucursal_id: leerTexto(r, 'sucursal_id', 'Disponibilidad'),
        nombre_sucursal: leerTexto(r, 'nombre_sucursal', 'Disponibilidad'),
        whatsapp: leerTextoOpcional(r, 'whatsapp', 'Disponibilidad'),
        existencias,
        disponible: existencias > 0,
      });
    }
    return mapa;
  }

  async #conDisponibilidad(lista: readonly Calzado[]): Promise<CalzadoCatalogo[]> {
    const disponibilidad = await this.#disponibilidadDe(lista.map((calzado) => calzado.id));
    return lista.map((calzado) => ({ calzado, disponibilidad: disponibilidad.get(calzado.id) ?? [] }));
  }

  async listarCatalogo(
    filtros: FiltrosCatalogoPublico,
    paginacion: Paginacion,
  ): Promise<ResultadoPaginado<CalzadoCatalogo>> {
    const filas = await this.#consultar(
      `SELECT ${COLUMNAS_CALZADO}, COUNT(*) OVER () AS total_filas
         FROM calzado c
        WHERE c.activo AND c.visible_catalogo
          AND ($1::uuid IS NULL OR EXISTS (
                SELECT 1
                  FROM existencias_sucursal e
                  JOIN sucursales s ON s.id = e.sucursal_id
                 WHERE e.calzado_id = c.id AND e.sucursal_id = $1::uuid AND s.activa AND e.cantidad > 0))
          AND ($2::text IS NULL OR lower(c.marca) = lower($2::text))
          AND ($3::numeric IS NULL OR c.talla = $3::numeric)
          AND ($4::text IS NULL OR lower(c.color) = lower($4::text))
          AND (NOT $5::boolean OR c.en_oferta)
          AND ($6::text IS NULL OR c.marca ILIKE $6::text OR c.modelo ILIKE $6::text OR c.color ILIKE $6::text)
        ORDER BY lower(c.marca), lower(c.modelo), lower(c.color), c.talla, c.id
        LIMIT $7 OFFSET $8`,
      [
        filtros.sucursal_id ?? null,
        filtros.marca ?? null,
        filtros.talla ?? null,
        filtros.color ?? null,
        filtros.solo_ofertas ?? false,
        filtros.busqueda ? patronContiene(filtros.busqueda) : null,
        paginacion.por_pagina,
        (paginacion.pagina - 1) * paginacion.por_pagina,
      ],
    );
    return {
      total: totalDe(filas),
      elementos: await this.#conDisponibilidad(filas.map(normalizarCalzado)),
    };
  }

  async buscarCalzadoCatalogo(calzadoId: string): Promise<DetalleCalzadoCatalogo | null> {
    const [fila] = await this.#consultar(
      `SELECT ${COLUMNAS_CALZADO} FROM calzado c WHERE c.id = $1::uuid AND c.activo AND c.visible_catalogo`,
      [calzadoId],
    );
    if (!fila) return null;
    const calzado = normalizarCalzado(fila);

    const hermanos = (
      await this.#consultar(
        `SELECT ${COLUMNAS_CALZADO}
           FROM calzado c
          WHERE c.activo AND c.visible_catalogo
            AND lower(c.marca) = lower($1) AND lower(c.modelo) = lower($2) AND lower(c.color) = lower($3)
          ORDER BY c.talla, c.id`,
        [calzado.marca, calzado.modelo, calzado.color],
      )
    ).map(normalizarCalzado);
    const tallas = await this.#conDisponibilidad(hermanos.some((h) => h.id === calzado.id) ? hermanos : [calzado, ...hermanos]);
    const propio = tallas.find((talla) => talla.calzado.id === calzado.id);
    return { calzado, disponibilidad: propio?.disponibilidad ?? [], tallas };
  }

  async listarSucursalesActivas(): Promise<SucursalPublica[]> {
    const filas = await this.#consultar(
      `SELECT ${COLUMNAS_SUCURSAL_PUBLICA} FROM sucursales WHERE activa ORDER BY nombre`,
      [],
    );
    return filas.map((fila) => sucursalPublicaDesde(fila));
  }

  async consultarApartado(folio: string, telefono: string): Promise<ApartadoPublico | null> {
    const [fila] = await this.#consultar(
      `SELECT a.id AS apartado_id, a.folio, a.estado, a.precio_total, a.total_abonado, a.saldo_restante,
              a.fecha_creacion, a.fecha_limite,
              ${COLUMNAS_CALZADO},
              s.id AS s_id, s.nombre AS s_nombre, s.domicilio AS s_domicilio, s.telefono AS s_telefono,
              s.whatsapp AS s_whatsapp, s.horario AS s_horario
         FROM apartados a
         JOIN clientes cl ON cl.id = a.cliente_id
         JOIN calzado c ON c.id = a.calzado_id
         JOIN sucursales s ON s.id = a.sucursal_id
        WHERE a.folio = $1 AND cl.telefono = $2`,
      [folio, telefono],
    );
    if (!fila) return null;
    const r = comoRegistro(fila, 'ApartadoPublico');
    const apartadoId = leerTexto(r, 'apartado_id', 'ApartadoPublico');
    const precioTotal = leerDinero(r, 'precio_total', 'ApartadoPublico');
    const totalAbonado = leerDinero(r, 'total_abonado', 'ApartadoPublico');

    const abonos = await this.#consultar(
      'SELECT monto, fecha FROM abonos_apartado WHERE apartado_id = $1 ORDER BY fecha, id',
      [apartadoId],
    );

    return {
      folio: leerTexto(r, 'folio', 'ApartadoPublico'),
      estado: leerEnum(r, 'estado', ESTADOS_APARTADO, 'ApartadoPublico'),
      precio_total: precioTotal,
      total_abonado: totalAbonado,
      saldo_restante: leerDinero(r, 'saldo_restante', 'ApartadoPublico'),
      fecha_creacion: leerFecha(r, 'fecha_creacion', 'ApartadoPublico'),
      fecha_limite: leerFechaOpcional(r, 'fecha_limite', 'ApartadoPublico'),
      porcentaje_avance: calcularPorcentajeAvance(totalAbonado, precioTotal),
      calzado: sanitizarCalzadoPublico(normalizarCalzado(fila)),
      sucursal: {
        id: leerTexto(r, 's_id', 'ApartadoPublico'),
        nombre: leerTexto(r, 's_nombre', 'ApartadoPublico'),
        domicilio: leerTexto(r, 's_domicilio', 'ApartadoPublico'),
        telefono: leerTexto(r, 's_telefono', 'ApartadoPublico'),
        whatsapp: leerTextoOpcional(r, 's_whatsapp', 'ApartadoPublico'),
        horario: leerTexto(r, 's_horario', 'ApartadoPublico'),
      },
      abonos: abonos.map((abono) => {
        const a = comoRegistro(abono, 'AbonoPublico');
        return { monto: leerDinero(a, 'monto', 'AbonoPublico'), fecha: leerFecha(a, 'fecha', 'AbonoPublico') };
      }),
    };
  }

  async verificarConexion(): Promise<boolean> {
    try {
      const { rows } = await this.#lector().query('SELECT 1 AS ok');
      return rows.length === 1;
    } catch {
      return false;
    }
  }
}

/** Fábrica para `FabricasInfraestructura.repositorios.publico` del contenedor. */
export function crearPgRepositorioPublico(consultor?: Consultor | Pool): RepositorioPublico {
  return new PgRepositorioPublico(consultor);
}
