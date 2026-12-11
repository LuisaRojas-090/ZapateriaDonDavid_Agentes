/**
 * Casos de uso de empleados (agente 05). El alta la hace `POST /api/auth/registro` (agente 04).
 *
 *   GET   /api/empleados             DUENO (todo el personal) · GERENTE (solo su tienda)
 *   GET   /api/empleados/:id         DUENO · GERENTE (solo su tienda)
 *   PUT   /api/empleados/:id         DUENO · GERENTE en su sede — datos, rol y reasignación de sucursal
 *   PATCH /api/empleados/:id/estado  DUENO · GERENTE — activar o suspender (revoca sus sesiones)
 *
 * Reglas de alcance:
 * - El DUENO edita a cualquiera y puede reasignar empleados entre sucursales.
 * - El GERENTE solo gestiona VENDEDORES y ALMACENISTAS de su sucursal, solo puede
 *   asignarles esos roles y no puede moverlos a otra sucursal.
 * - Nadie cambia su propio rol, su sucursal ni su estado (evita bloquearse a sí mismo).
 * - Un cambio de rol o de sucursal revoca las sesiones abiertas: el JWT lleva ambos datos.
 */
import {
  ErrorConflictoNegocio,
  ErrorPermisos,
  ErrorRecursoNoEncontrado,
  ErrorValidacion,
  asegurarPermiso,
  asegurarValido,
  esRolUsuario,
  tieneAlcanceGlobal,
  validarActualizacionEmpleado,
  validarEstadoEmpleado,
  type Empleado,
  type RolUsuario,
} from '../../../dominio/index.js';
import type { CambiosEmpleado, FiltrosEmpleados, Paginacion } from '../../puertos/index.js';
import {
  existeOFalla,
  paginado,
  texto,
  textoOpcional,
  type Actor,
  type DependenciasCatalogos,
  type ListadoPaginado,
} from './dependencias.js';

export interface ConsultaEmpleados {
  rol?: string;
  activo?: boolean;
  busqueda?: string;
}

/** Roles que un GERENTE puede administrar y asignar. */
const ROLES_GESTIONABLES_POR_GERENTE: readonly RolUsuario[] = ['VENDEDOR', 'ALMACENISTA'];

export class GestionEmpleados {
  constructor(private readonly deps: DependenciasCatalogos) {}

  async listar(actor: Actor, consulta: ConsultaEmpleados, paginacion: Paginacion): Promise<ListadoPaginado<Empleado>> {
    asegurarPermiso(actor, 'empleados.gestionar');
    if (consulta.rol !== undefined && !esRolUsuario(consulta.rol)) {
      throw new ErrorValidacion('Revisa los filtros.', { rol: ['El rol indicado no existe.'] });
    }
    const alcance = tieneAlcanceGlobal(actor.rol) ? null : this.#sucursalDelGerente(actor);
    const filtros: FiltrosEmpleados = { alcance };
    if (consulta.rol !== undefined) filtros.rol = consulta.rol as RolUsuario;
    if (consulta.activo !== undefined) filtros.activo = consulta.activo;
    const busqueda = consulta.busqueda?.trim();
    if (busqueda) filtros.busqueda = busqueda;
    const resultado = await this.deps.catalogos.listarEmpleados(filtros, paginacion);
    return paginado(resultado, paginacion, (empleado) => empleado);
  }

  async obtener(actor: Actor, empleadoId: string): Promise<Empleado> {
    asegurarPermiso(actor, 'empleados.gestionar');
    return this.#buscarVisible(actor, empleadoId);
  }

  /** Datos, cambio de rol y reasignación de sucursal. */
  async actualizar(actor: Actor, empleadoId: string, entrada: unknown): Promise<Empleado> {
    asegurarPermiso(actor, 'empleados.gestionar');
    const actual = await this.#buscarVisible(actor, empleadoId);
    this.#asegurarGestionable(actor, actual);

    asegurarValido(validarActualizacionEmpleado(entrada));
    const datos = entrada as Record<string, unknown>;
    const rol = datos['rol'] as RolUsuario;
    const cambios: CambiosEmpleado = {
      nombre_completo: texto(datos['nombre_completo']),
      correo: texto(datos['correo']).toLowerCase(),
      telefono: textoOpcional(datos['telefono']),
      rol,
      // El Dueño tiene alcance global: no lleva sucursal asignada.
      sucursal_id: rol === 'DUENO' ? null : textoOpcional(datos['sucursal_id']),
    };

    const cambiaRol = cambios.rol !== actual.rol;
    const cambiaSucursal = cambios.sucursal_id !== actual.sucursal_id;

    const esSiMismo = actor.empleado_id === actual.id;
    if (esSiMismo && (cambiaRol || cambiaSucursal)) {
      throw new ErrorConflictoNegocio('No puedes cambiar tu propio rol ni tu sucursal asignada.');
    }
    if (!tieneAlcanceGlobal(actor.rol) && !esSiMismo) {
      if (!ROLES_GESTIONABLES_POR_GERENTE.includes(cambios.rol)) {
        throw new ErrorPermisos('Solo el Dueño puede asignar los roles de Dueño o Gerente.');
      }
      if (cambios.sucursal_id !== actor.sucursal_id) {
        throw new ErrorPermisos('Solo el Dueño puede reasignar empleados a otra sucursal.');
      }
    }
    if (cambios.sucursal_id && cambiaSucursal) await this.#asegurarSucursalActiva(cambios.sucursal_id);

    const { catalogos, sesiones, transacciones } = this.deps;
    return transacciones.ejecutar(async (contexto) => {
      const actualizado = await catalogos.actualizarEmpleado(contexto, empleadoId, cambios);
      if (cambiaRol || cambiaSucursal) await sesiones.revocarSesionesDeEmpleado(contexto, empleadoId);
      return actualizado;
    });
  }

  /** Activa o suspende la cuenta. Suspender revoca de inmediato todas sus sesiones. */
  async cambiarEstado(actor: Actor, empleadoId: string, entrada: unknown): Promise<Empleado> {
    asegurarPermiso(actor, 'empleados.gestionar');
    const actual = await this.#buscarVisible(actor, empleadoId);
    this.#asegurarGestionable(actor, actual);
    asegurarValido(validarEstadoEmpleado(entrada));
    const activo = (entrada as { activo: boolean }).activo;

    if (actor.empleado_id === actual.id) {
      throw new ErrorConflictoNegocio('No puedes suspender ni reactivar tu propia cuenta.');
    }
    if (activo && actual.sucursal_id) await this.#asegurarSucursalActiva(actual.sucursal_id);

    const { catalogos, sesiones, transacciones } = this.deps;
    return transacciones.ejecutar(async (contexto) => {
      const actualizado = await catalogos.cambiarEstadoEmpleado(contexto, empleadoId, activo);
      if (!activo) await sesiones.revocarSesionesDeEmpleado(contexto, empleadoId);
      return actualizado;
    });
  }

  #sucursalDelGerente(actor: Actor): string {
    if (!actor.sucursal_id) throw new ErrorPermisos('Tu cuenta no tiene una sucursal asignada.');
    return actor.sucursal_id;
  }

  /** El GERENTE no ve personal de otras tiendas: se responde 404 para no revelar su existencia. */
  async #buscarVisible(actor: Actor, empleadoId: string): Promise<Empleado> {
    const empleado = existeOFalla(await this.deps.catalogos.buscarEmpleadoPorId(empleadoId), 'El empleado no existe.');
    if (!tieneAlcanceGlobal(actor.rol) && empleado.sucursal_id !== this.#sucursalDelGerente(actor)) {
      throw new ErrorRecursoNoEncontrado('El empleado no existe.');
    }
    return empleado;
  }

  /** El GERENTE solo gestiona VENDEDORES y ALMACENISTAS (además de sus propios datos). */
  #asegurarGestionable(actor: Actor, empleado: Empleado): void {
    if (tieneAlcanceGlobal(actor.rol) || actor.empleado_id === empleado.id) return;
    if (!ROLES_GESTIONABLES_POR_GERENTE.includes(empleado.rol)) {
      throw new ErrorPermisos('Solo el Dueño puede modificar a gerentes o al Dueño.');
    }
  }

  async #asegurarSucursalActiva(sucursalId: string): Promise<void> {
    const sucursal = await this.deps.catalogos.buscarSucursalPorId(sucursalId);
    if (!sucursal || !sucursal.activa) {
      throw new ErrorValidacion('Revisa los campos marcados.', {
        sucursal_id: ['La sucursal seleccionada no existe o está inactiva.'],
      });
    }
  }
}
