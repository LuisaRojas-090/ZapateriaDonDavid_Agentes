import {
  ESQUEMA_CLIENTE,
  ESQUEMA_EMPLEADO,
  ESQUEMA_SUCURSAL,
  ErrorPermisos,
  ErrorValidacion,
  exigirAccesoSucursal,
  exigirPermiso,
  normalizarRolUsuario,
  soloDigitos,
  sucursalDeConsulta,
  tieneAccesoGlobal,
  tienePermiso,
  entero,
  type AbonoApartado,
  type Apartado,
  type CambiosEmpleado,
  type Cliente,
  type DatosSucursal,
  type Empleado,
  type FiltroEmpleados,
  type Id,
  type Repositorios,
  type Sucursal,
  type ValoresCliente,
  type ValoresEmpleado,
  type ValoresSucursal,
} from '@/dominio';
import { exigirValido, obtenerOFallar, textoOpcional } from '../comun';

// ===========================================================================
// Sucursales (módulo 2 · F04)
// ===========================================================================

type DepsSucursales = Pick<Repositorios, 'sucursales' | 'traspasos' | 'apartados'>;

function datosSucursal(v: ValoresSucursal): DatosSucursal {
  return {
    nombre: v.nombre.trim(),
    domicilio: v.domicilio.trim(),
    telefono: soloDigitos(v.telefono),
    whatsapp: soloDigitos(v.whatsapp),
    horario_atencion: v.horario_atencion.trim(),
    porcentaje_maximo_rebaja: entero(v.porcentaje_maximo_rebaja),
    activa: v.activa,
  };
}

function valoresDeSucursal(s: Sucursal): ValoresSucursal {
  return {
    nombre: s.nombre,
    domicilio: s.domicilio,
    telefono: s.telefono,
    whatsapp: s.whatsapp,
    horario_atencion: s.horario_atencion,
    porcentaje_maximo_rebaja: s.porcentaje_maximo_rebaja,
    activa: s.activa,
  };
}

async function errorNombreDuplicado(repos: DepsSucursales, nombre: string, excluirId?: Id): Promise<Record<string, string>> {
  const todas = await repos.sucursales.listar();
  const duplicada = todas.some((s) => s.id !== excluirId && s.nombre.trim().toLowerCase() === nombre.trim().toLowerCase());
  return duplicada ? { nombre: 'Ya existe una sucursal con ese nombre.' } : {};
}

/** Dueño: todas. Demás roles: solo las activas (para elegir destino de traspasos, etc.). */
export class ListarSucursales {
  constructor(private readonly repos: DepsSucursales) {}

  ejecutar(actor: Empleado): Promise<Sucursal[]> {
    exigirPermiso(actor, 'sucursales.ver');
    return this.repos.sucursales.listar({ solo_activas: !tieneAccesoGlobal(actor.rol) });
  }
}

export class ObtenerSucursal {
  constructor(private readonly repos: DepsSucursales) {}

  ejecutar(actor: Empleado, id: Id): Promise<Sucursal> {
    exigirPermiso(actor, 'sucursales.ver');
    return obtenerOFallar(this.repos.sucursales.obtenerPorId(id), 'la sucursal');
  }
}

export class CrearSucursal {
  constructor(private readonly repos: DepsSucursales) {}

  async ejecutar(actor: Empleado, valores: ValoresSucursal): Promise<Sucursal> {
    exigirPermiso(actor, 'sucursales.gestionar');
    exigirValido(ESQUEMA_SUCURSAL, valores, undefined, await errorNombreDuplicado(this.repos, valores.nombre ?? ''));
    return this.repos.sucursales.crear(datosSucursal(valores));
  }
}

/**
 * Dueño: edita todo. Gerente: solo `porcentaje_maximo_rebaja` y `horario_atencion` de su sucursal.
 * No se puede desactivar una sucursal con traspasos PENDIENTE o apartados VIGENTE.
 */
export class ActualizarSucursal {
  constructor(private readonly repos: DepsSucursales) {}

  async ejecutar(actor: Empleado, id: Id, valores: Partial<ValoresSucursal>): Promise<Sucursal> {
    const actual = await obtenerOFallar(this.repos.sucursales.obtenerPorId(id), 'la sucursal');
    let completos: ValoresSucursal;
    if (tienePermiso(actor.rol, 'sucursales.gestionar')) {
      completos = { ...valoresDeSucursal(actual), ...valores };
    } else {
      exigirPermiso(actor, 'sucursales.editar_propia');
      exigirAccesoSucursal(actor, id);
      completos = {
        ...valoresDeSucursal(actual),
        porcentaje_maximo_rebaja: valores.porcentaje_maximo_rebaja ?? actual.porcentaje_maximo_rebaja,
        horario_atencion: valores.horario_atencion ?? actual.horario_atencion,
      };
    }
    exigirValido(ESQUEMA_SUCURSAL, completos, undefined, await errorNombreDuplicado(this.repos, completos.nombre, id));

    if (actual.activa && !completos.activa) {
      const [traspasos, apartados] = await Promise.all([
        this.repos.traspasos.listar({ sucursal_id: id, estado: 'PENDIENTE' }),
        this.repos.apartados.listar({ sucursal_id: id, estado: 'VIGENTE' }),
      ]);
      if (traspasos.length > 0 || apartados.length > 0) {
        const mensaje = `No puedes desactivar la sucursal: tiene ${traspasos.length} traspaso(s) pendiente(s) y ${apartados.length} apartado(s) vigente(s). Resuélvelos primero.`;
        throw new ErrorValidacion(mensaje, { activa: mensaje });
      }
    }
    return this.repos.sucursales.actualizar(id, datosSucursal(completos));
  }
}

// ===========================================================================
// Empleados (módulos 1 y 3 · F02)
// ===========================================================================

type DepsEmpleados = Pick<Repositorios, 'empleados' | 'sucursales'>;

async function contextoEmpleado(repos: DepsEmpleados, modo: 'crear' | 'editar') {
  const activas = await repos.sucursales.listar({ solo_activas: true });
  return { modo, sucursales_activas: activas.map((s) => s.id) };
}

export class ListarEmpleados {
  constructor(private readonly repos: DepsEmpleados) {}

  ejecutar(actor: Empleado, filtro?: FiltroEmpleados): Promise<Empleado[]> {
    exigirPermiso(actor, 'empleados.gestionar');
    return this.repos.empleados.listar(filtro);
  }
}

/** Registro de personal (solo Dueño). */
export class CrearEmpleado {
  constructor(private readonly repos: DepsEmpleados) {}

  async ejecutar(actor: Empleado, valores: ValoresEmpleado): Promise<Empleado> {
    exigirPermiso(actor, 'empleados.gestionar');
    const correo = (valores.correo ?? '').trim().toLowerCase();
    const duplicado = correo && (await this.repos.empleados.existeCorreo(correo));
    exigirValido(
      ESQUEMA_EMPLEADO,
      valores,
      await contextoEmpleado(this.repos, 'crear'),
      duplicado ? { correo: 'Ya existe un empleado con ese correo.' } : {},
    );
    const rol = normalizarRolUsuario(valores.rol);
    return this.repos.empleados.crear({
      nombre_completo: valores.nombre_completo.trim(),
      correo,
      telefono: soloDigitos(valores.telefono),
      rol,
      sucursal_id: rol === 'DUENO' ? null : (valores.sucursal_id ?? null),
      activo: valores.activo,
      contrasena: valores.contrasena ?? '',
    });
  }
}

/** Edición, reasignación de sucursal y suspensión. Reasignar no altera ventas ya registradas. */
export class ActualizarEmpleado {
  constructor(private readonly repos: DepsEmpleados) {}

  async ejecutar(actor: Empleado, id: Id, valores: ValoresEmpleado): Promise<Empleado> {
    exigirPermiso(actor, 'empleados.gestionar');
    await obtenerOFallar(this.repos.empleados.obtenerPorId(id), 'el empleado');
    const correo = (valores.correo ?? '').trim().toLowerCase();
    const extra: Record<string, string> = {};
    if (correo && (await this.repos.empleados.existeCorreo(correo, id))) extra.correo = 'Ya existe un empleado con ese correo.';
    if (id === actor.id && valores.activo === false) extra.activo = 'No puedes suspender tu propia cuenta.';
    exigirValido(ESQUEMA_EMPLEADO, valores, await contextoEmpleado(this.repos, 'editar'), extra);

    const rol = normalizarRolUsuario(valores.rol);
    const cambios: CambiosEmpleado = {
      nombre_completo: valores.nombre_completo.trim(),
      correo,
      telefono: soloDigitos(valores.telefono),
      rol,
      sucursal_id: rol === 'DUENO' ? null : (valores.sucursal_id ?? null),
      activo: valores.activo,
    };
    if (valores.contrasena) cambios.contrasena = valores.contrasena;
    return this.repos.empleados.actualizar(id, cambios);
  }
}

export class CambiarEstadoEmpleado {
  constructor(private readonly repos: DepsEmpleados) {}

  async ejecutar(actor: Empleado, id: Id, activo: boolean): Promise<Empleado> {
    exigirPermiso(actor, 'empleados.gestionar');
    if (id === actor.id && !activo) throw new ErrorPermisos('No puedes suspender tu propia cuenta.');
    await obtenerOFallar(this.repos.empleados.obtenerPorId(id), 'el empleado');
    return this.repos.empleados.actualizar(id, { activo });
  }
}

// ===========================================================================
// Clientes (módulo 4 · F05)
// ===========================================================================

type DepsClientes = Pick<Repositorios, 'clientes' | 'apartados'>;

export interface HistorialCliente {
  cliente: Cliente;
  apartados: Apartado[];
  abonos: AbonoApartado[];
  saldo_pendiente: number;
  /** Sucursal a la que se limitó el historial; `null` = todas (solo Dueño). */
  alcance_sucursal_id: Id | null;
}

async function errorTelefonoDuplicado(repos: DepsClientes, telefono: string, excluirId?: Id): Promise<Record<string, string>> {
  const existente = await repos.clientes.buscarPorTelefono(soloDigitos(telefono));
  return existente && existente.id !== excluirId ? { telefono: 'Ya existe un cliente con ese teléfono.' } : {};
}

export class ListarClientes {
  constructor(private readonly repos: DepsClientes) {}

  ejecutar(actor: Empleado, busqueda?: string): Promise<Cliente[]> {
    exigirPermiso(actor, 'clientes.ver');
    return this.repos.clientes.listar({ busqueda: busqueda?.trim() });
  }
}

/**
 * Cliente con sus apartados, abonos y saldo pendiente.
 * El Dueño ve todas las sucursales; Gerente y Vendedor solo la suya, porque el personal
 * de mostrador no puede ver datos financieros de otras sucursales (sección 1.3.2 del PDF).
 */
export class ObtenerHistorialCliente {
  constructor(private readonly repos: DepsClientes) {}

  async ejecutar(actor: Empleado, id: Id): Promise<HistorialCliente> {
    exigirPermiso(actor, 'clientes.ver');
    const cliente = await obtenerOFallar(this.repos.clientes.obtenerPorId(id), 'el cliente');
    const alcance_sucursal_id = sucursalDeConsulta(actor);
    const apartados = await this.repos.apartados.listar(
      alcance_sucursal_id ? { cliente_id: id, sucursal_id: alcance_sucursal_id } : { cliente_id: id },
    );
    const abonos = (await Promise.all(apartados.map((a) => this.repos.apartados.listarAbonos({ apartado_id: a.id })))).flat();
    const saldo_pendiente =
      apartados.filter((a) => a.estado === 'VIGENTE').reduce((s, a) => s + Math.round(a.saldo_restante * 100), 0) / 100;
    return { cliente, apartados, abonos, saldo_pendiente, alcance_sucursal_id };
  }
}

export class CrearCliente {
  constructor(private readonly repos: DepsClientes) {}

  async ejecutar(actor: Empleado, valores: ValoresCliente): Promise<Cliente> {
    exigirPermiso(actor, 'clientes.gestionar');
    exigirValido(ESQUEMA_CLIENTE, valores, undefined, await errorTelefonoDuplicado(this.repos, valores.telefono ?? ''));
    return this.repos.clientes.crear({
      nombre_completo: valores.nombre_completo.trim(),
      telefono: soloDigitos(valores.telefono),
      observaciones: textoOpcional(valores.observaciones),
    });
  }
}

export class ActualizarCliente {
  constructor(private readonly repos: DepsClientes) {}

  async ejecutar(actor: Empleado, id: Id, valores: ValoresCliente): Promise<Cliente> {
    exigirPermiso(actor, 'clientes.gestionar');
    await obtenerOFallar(this.repos.clientes.obtenerPorId(id), 'el cliente');
    exigirValido(ESQUEMA_CLIENTE, valores, undefined, await errorTelefonoDuplicado(this.repos, valores.telefono ?? '', id));
    return this.repos.clientes.actualizar(id, {
      nombre_completo: valores.nombre_completo.trim(),
      telefono: soloDigitos(valores.telefono),
      observaciones: textoOpcional(valores.observaciones),
    });
  }
}

/** No se puede eliminar un cliente con apartados VIGENTE. */
export class EliminarCliente {
  constructor(private readonly repos: DepsClientes) {}

  async ejecutar(actor: Empleado, id: Id): Promise<void> {
    exigirPermiso(actor, 'clientes.eliminar');
    await obtenerOFallar(this.repos.clientes.obtenerPorId(id), 'el cliente');
    const vigentes = await this.repos.apartados.listar({ cliente_id: id, estado: 'VIGENTE' });
    if (vigentes.length > 0) {
      throw new ErrorValidacion(`No se puede eliminar: el cliente tiene ${vigentes.length} apartado(s) vigente(s).`);
    }
    await this.repos.clientes.eliminar(id);
  }
}
