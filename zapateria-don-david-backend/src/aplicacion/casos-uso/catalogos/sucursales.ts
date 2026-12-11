/**
 * Casos de uso de sucursales y reglas comerciales (agente 05).
 *
 *   GET  /api/sucursales                         DUENO (todas + resumen) · GERENTE (solo la suya)
 *   GET  /api/sucursales/:id                     DUENO · GERENTE (solo la suya)
 *   POST /api/sucursales                         DUENO — sin límite de sucursales
 *   PUT  /api/sucursales/:id                     DUENO
 *   GET  /api/sucursales/:id/reglas-comerciales  DUENO · GERENTE · VENDEDOR (su sucursal)
 *   PUT  /api/sucursales/:id/reglas-comerciales  DUENO · GERENTE (su sucursal)
 */
import {
  CONFIGURACION_COMERCIAL_PROVISIONAL,
  ErrorConflictoNegocio,
  asegurarAccesoSucursal,
  asegurarPermiso,
  asegurarValido,
  tieneAlcanceGlobal,
  validarReglasComerciales,
  validarSucursal,
  type ConfiguracionSucursal,
  type ErroresPorCampo,
  type Sucursal,
} from '../../../dominio/index.js';
import type { SucursalConResumen } from '../../puertos/index.js';
import {
  booleanoOpcional,
  existeOFalla,
  texto,
  textoOpcional,
  type Actor,
  type DependenciasCatalogos,
} from './dependencias.js';

export interface ConsultaSucursales {
  solo_activas?: boolean;
}

type DatosSucursal = Pick<Sucursal, 'clave' | 'nombre' | 'domicilio' | 'telefono' | 'whatsapp' | 'horario'> & {
  activa: boolean | undefined;
};

function leerDatosSucursal(entrada: unknown): DatosSucursal {
  asegurarValido(validarSucursal(entrada));
  const datos = entrada as Record<string, unknown>;
  return {
    clave: texto(datos['clave']).toUpperCase(),
    nombre: texto(datos['nombre']),
    domicilio: texto(datos['domicilio']),
    telefono: texto(datos['telefono']),
    whatsapp: textoOpcional(datos['whatsapp']),
    horario: texto(datos['horario']),
    activa: booleanoOpcional(datos['activa']),
  };
}

export class GestionSucursales {
  constructor(private readonly deps: DependenciasCatalogos) {}

  /** DUENO: todas, con personal activo y pares en stock. GERENTE: solo su sucursal (hallazgo 7.11). */
  async listar(actor: Actor, consulta: ConsultaSucursales = {}): Promise<SucursalConResumen[] | Sucursal[]> {
    asegurarPermiso(actor, 'sucursales.leer');
    const soloActivas = consulta.solo_activas ?? false;
    if (tieneAlcanceGlobal(actor.rol)) {
      return this.deps.catalogos.listarSucursalesConResumen({ solo_activas: soloActivas });
    }
    if (!actor.sucursal_id) return [];
    return this.deps.catalogos.listarSucursales({ sucursal_id: actor.sucursal_id, solo_activas: soloActivas });
  }

  async obtener(actor: Actor, sucursalId: string): Promise<Sucursal> {
    asegurarPermiso(actor, 'sucursales.leer');
    asegurarAccesoSucursal(actor, sucursalId);
    return existeOFalla(await this.deps.catalogos.buscarSucursalPorId(sucursalId), 'La sucursal no existe.');
  }

  /** Alta ilimitada; crea su configuración comercial provisional y existencias en 0. Responde 201. */
  async crear(actor: Actor, entrada: unknown): Promise<Sucursal> {
    asegurarPermiso(actor, 'sucursales.crear');
    const datos = leerDatosSucursal(entrada);
    await this.#asegurarUnica(datos);

    const { uuid, reloj, transacciones, catalogos } = this.deps;
    const ahora = reloj.ahora();
    const sucursal: Sucursal = {
      id: uuid.generar(),
      clave: datos.clave,
      nombre: datos.nombre,
      domicilio: datos.domicilio,
      telefono: datos.telefono,
      whatsapp: datos.whatsapp,
      horario: datos.horario,
      activa: datos.activa ?? true,
      creado_en: ahora,
    };
    const configuracion: ConfiguracionSucursal = {
      sucursal_id: sucursal.id,
      ...CONFIGURACION_COMERCIAL_PROVISIONAL,
      actualizado_por: actor.empleado_id,
      actualizado_en: ahora,
    };
    return transacciones.ejecutar((contexto) => catalogos.crearSucursal(contexto, sucursal, configuracion));
  }

  /** Domicilio, teléfono, horario, estado activo y demás datos. */
  async actualizar(actor: Actor, sucursalId: string, entrada: unknown): Promise<Sucursal> {
    asegurarPermiso(actor, 'sucursales.editar');
    const actual = existeOFalla(await this.deps.catalogos.buscarSucursalPorId(sucursalId), 'La sucursal no existe.');
    const datos = leerDatosSucursal(entrada);
    await this.#asegurarUnica(datos, sucursalId);

    const cambios: Sucursal = { ...actual, ...datos, activa: datos.activa ?? actual.activa };
    return this.deps.transacciones.ejecutar((contexto) => this.deps.catalogos.actualizarSucursal(contexto, cambios));
  }

  async obtenerReglasComerciales(actor: Actor, sucursalId: string): Promise<ConfiguracionSucursal> {
    asegurarPermiso(actor, 'reglas_comerciales.leer');
    asegurarAccesoSucursal(actor, sucursalId);
    const { catalogos, reloj } = this.deps;
    existeOFalla(await catalogos.buscarSucursalPorId(sucursalId), 'La sucursal no existe.');
    const configuracion = await catalogos.obtenerConfiguracion(sucursalId);
    return (
      configuracion ?? {
        sucursal_id: sucursalId,
        ...CONFIGURACION_COMERCIAL_PROVISIONAL,
        actualizado_por: null,
        actualizado_en: reloj.ahora(),
      }
    );
  }

  async actualizarReglasComerciales(actor: Actor, sucursalId: string, entrada: unknown): Promise<ConfiguracionSucursal> {
    asegurarPermiso(actor, 'reglas_comerciales.editar');
    asegurarAccesoSucursal(actor, sucursalId);
    asegurarValido(validarReglasComerciales(entrada));
    const datos = entrada as Record<string, number>;
    const { catalogos, reloj, transacciones } = this.deps;
    existeOFalla(await catalogos.buscarSucursalPorId(sucursalId), 'La sucursal no existe.');

    const configuracion: ConfiguracionSucursal = {
      sucursal_id: sucursalId,
      pct_max_descuento: datos['pct_max_descuento'] ?? CONFIGURACION_COMERCIAL_PROVISIONAL.pct_max_descuento,
      pct_anticipo_minimo: datos['pct_anticipo_minimo'] ?? CONFIGURACION_COMERCIAL_PROVISIONAL.pct_anticipo_minimo,
      actualizado_por: actor.empleado_id,
      actualizado_en: reloj.ahora(),
    };
    return transacciones.ejecutar((contexto) => catalogos.guardarConfiguracion(contexto, configuracion));
  }

  /** Clave y nombre únicos (los índices de BD son la última barrera ante carreras). */
  async #asegurarUnica(datos: Pick<Sucursal, 'clave' | 'nombre'>, excluirId?: string): Promise<void> {
    const [claveOcupada, nombreOcupado] = await Promise.all([
      this.deps.catalogos.existeClaveSucursal(datos.clave, excluirId),
      this.deps.catalogos.existeNombreSucursal(datos.nombre, excluirId),
    ]);
    const errores: ErroresPorCampo = {};
    if (claveOcupada) errores['clave'] = ['Ya existe una sucursal con esa clave.'];
    if (nombreOcupado) errores['nombre'] = ['Ya existe una sucursal con ese nombre.'];
    if (claveOcupada || nombreOcupado) throw new ErrorConflictoNegocio('La sucursal ya está registrada.', errores);
  }
}
