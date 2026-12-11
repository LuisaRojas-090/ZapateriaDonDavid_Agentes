/**
 * Puerto del territorio del agente 09: consultas públicas de solo lectura.
 * Nunca devuelve costo_adquisicion, precio_minimo, margen ni campos internos.
 */
import type {
  AbonoApartado,
  Apartado,
  Calzado,
  CalzadoPublico,
  Sucursal,
} from '../../dominio/index.js';
import type { Paginacion, ResultadoPaginado } from './comunes.js';

export interface FiltrosCatalogoPublico {
  sucursal_id?: string;
  marca?: string;
  talla?: number;
  color?: string;
  solo_ofertas?: boolean;
}

export interface DisponibilidadSucursal {
  sucursal_id: string;
  nombre_sucursal: string;
  whatsapp: string | null;
  disponible: boolean;
}

/**
 * El repositorio puede leer `Calzado` completo; el caso de uso aplica `sanitizarCalzadoPublico`
 * antes de exponerlo, de modo que la lista blanca del dominio sea la única fuente de verdad.
 */
export interface CalzadoCatalogo {
  calzado: Calzado;
  disponibilidad: DisponibilidadSucursal[];
}

export type SucursalPublica = Pick<Sucursal, 'id' | 'nombre' | 'domicilio' | 'telefono' | 'whatsapp' | 'horario'>;

export interface ApartadoPublico {
  folio: Apartado['folio'];
  estado: Apartado['estado'];
  precio_total: Apartado['precio_total'];
  total_abonado: Apartado['total_abonado'];
  saldo_restante: Apartado['saldo_restante'];
  fecha_creacion: Apartado['fecha_creacion'];
  fecha_limite: Apartado['fecha_limite'];
  porcentaje_avance: number;
  calzado: CalzadoPublico;
  sucursal: SucursalPublica;
  abonos: Pick<AbonoApartado, 'monto' | 'fecha'>[];
}

export interface RepositorioPublico {
  /** Solo calzado `activo` y `visible_catalogo`. */
  listarCatalogo(filtros: FiltrosCatalogoPublico, paginacion: Paginacion): Promise<ResultadoPaginado<CalzadoCatalogo>>;
  buscarCalzadoCatalogo(calzadoId: string): Promise<CalzadoCatalogo | null>;
  listarSucursalesActivas(): Promise<SucursalPublica[]>;
  /** Coincidencia exacta de folio Y teléfono del cliente (protege la privacidad). */
  consultarApartado(folio: string, telefono: string): Promise<ApartadoPublico | null>;
  /** Para `GET /api/salud`. */
  verificarConexion(): Promise<boolean>;
}
