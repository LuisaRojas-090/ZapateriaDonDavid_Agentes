/**
 * Dependencias y tipos compartidos por los casos de uso de autenticación (agente 04).
 *
 * Solo dependen del dominio y de los puertos: nada de `express`, `pg`, `bcrypt` ni
 * `jsonwebtoken`. Las implementaciones concretas las inyecta el contenedor.
 */
import {
  ETIQUETAS_ROL,
  MATRIZ_PERMISOS,
  MINUTOS_INACTIVIDAD_SESION,
  tienePermiso,
  tieneAlcanceGlobal,
  type Empleado,
  type Permiso,
  type RolUsuario,
  type Sucursal,
} from '../../../dominio/index.js';
import type {
  EjecutorTransaccional,
  EmpleadoConCredenciales,
  GeneradorUuid,
  Reloj,
  RepositorioAuth,
  RepositorioCatalogos,
  ServicioHash,
  ServicioToken,
} from '../../puertos/index.js';

/** Lo único que la autenticación necesita del territorio de catálogos (agente 05). */
export type LectorSucursales = Pick<RepositorioCatalogos, 'listarSucursales' | 'buscarSucursalPorId'>;

export interface DependenciasAutenticacion {
  repositorioAuth: RepositorioAuth;
  sucursales: LectorSucursales;
  hash: ServicioHash;
  token: ServicioToken;
  reloj: Reloj;
  uuid: GeneradorUuid;
  transacciones: EjecutorTransaccional;
}

/** Perfil que reciben `login` y `perfil`. Nunca contiene `password_hash`. */
export interface PerfilSesion {
  empleado: Empleado;
  etiqueta_rol: string;
  /** DUENO: todas las sucursales activas. Demás roles: solo su sucursal asignada. */
  sucursales: Sucursal[];
  /** Permisos de la matriz del dominio, para que el frontend oculte lo que no aplica. */
  permisos: Permiso[];
  sesion: {
    expira_en: Date;
    minutos_inactividad: number;
  };
}

/** Correo canónico: igual que en la BD (`ck_empleados_correo` exige minúsculas). */
export function normalizarCorreo(correo: unknown): string {
  return typeof correo === 'string' ? correo.trim().toLowerCase() : '';
}

/** Copia sin credenciales: lista blanca de campos de `Empleado`. */
export function sinCredenciales(empleado: Empleado | EmpleadoConCredenciales): Empleado {
  return {
    id: empleado.id,
    nombre_completo: empleado.nombre_completo,
    correo: empleado.correo,
    telefono: empleado.telefono,
    rol: empleado.rol,
    sucursal_id: empleado.sucursal_id,
    activo: empleado.activo,
    creado_en: empleado.creado_en,
  };
}

export function permisosDeRol(rol: RolUsuario): Permiso[] {
  return (Object.keys(MATRIZ_PERMISOS) as Permiso[]).filter((permiso) => tienePermiso(rol, permiso));
}

export async function sucursalesAccesibles(
  sucursales: LectorSucursales,
  empleado: Pick<Empleado, 'rol' | 'sucursal_id'>,
): Promise<Sucursal[]> {
  if (tieneAlcanceGlobal(empleado.rol)) {
    return sucursales.listarSucursales({ solo_activas: true });
  }
  if (!empleado.sucursal_id) return [];
  const sucursal = await sucursales.buscarSucursalPorId(empleado.sucursal_id);
  return sucursal ? [sucursal] : [];
}

export async function construirPerfil(
  sucursales: LectorSucursales,
  empleado: Empleado,
  expiraEn: Date,
): Promise<PerfilSesion> {
  return {
    empleado: sinCredenciales(empleado),
    etiqueta_rol: ETIQUETAS_ROL[empleado.rol],
    sucursales: await sucursalesAccesibles(sucursales, empleado),
    permisos: permisosDeRol(empleado.rol),
    sesion: { expira_en: expiraEn, minutos_inactividad: MINUTOS_INACTIVIDAD_SESION },
  };
}

/**
 * Hash señuelo para comparar cuando el correo no existe: iguala el tiempo de respuesta
 * y evita revelar qué correos están registrados. Se genera una vez por proceso.
 */
export class HashSenuelo {
  #hash: Promise<string> | null = null;

  constructor(private readonly servicio: ServicioHash) {}

  obtener(): Promise<string> {
    this.#hash ??= this.servicio.cifrar('senuelo-sin-cuenta-asociada');
    return this.#hash;
  }
}
