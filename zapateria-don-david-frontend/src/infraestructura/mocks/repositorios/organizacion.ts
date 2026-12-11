import {
  ErrorAutenticacion,
  ErrorValidacion,
  REGLAS_NEGOCIO,
  normalizarCliente,
  normalizarEmpleado,
  normalizarSucursal,
  soloDigitos,
  usuarioDeCorreo,
  type CambiosEmpleado,
  type Cliente,
  type CredencialesAcceso,
  type DatosCliente,
  type DatosSucursal,
  type Empleado,
  type FiltroEmpleados,
  type Id,
  type NuevoEmpleado,
  type RepositorioAutenticacion,
  type RepositorioClientes,
  type RepositorioEmpleados,
  type RepositorioSucursales,
  type Sesion,
  type SolicitudRestablecimiento,
  type Sucursal,
} from '@/dominio';
import { buscarOFallar, nuevoId } from '../baseDatosMock';
import { CODIGO_RECUPERACION_PRUEBA } from '../semilla';
import { RepositorioMock, contieneTexto } from './base';

// ---------------------------------------------------------------------------
// Autenticación
// ---------------------------------------------------------------------------

const CLAVE_SESION = 'zdd:sesion-mock';

interface SesionGuardada {
  token: string;
  empleado_id: Id;
  iniciada_en: string;
}

/** La sesión simulada vive en sessionStorage; nunca se guarda la contraseña. */
function leerSesionGuardada(): SesionGuardada | null {
  try {
    const crudo = sessionStorage.getItem(CLAVE_SESION);
    return crudo ? (JSON.parse(crudo) as SesionGuardada) : null;
  } catch {
    return null;
  }
}

function guardarSesion(sesion: SesionGuardada | null): void {
  try {
    if (sesion) sessionStorage.setItem(CLAVE_SESION, JSON.stringify(sesion));
    else sessionStorage.removeItem(CLAVE_SESION);
  } catch {
    // almacenamiento no disponible: la sesión dura solo en memoria de la pestaña
  }
}

export class AutenticacionMock extends RepositorioMock implements RepositorioAutenticacion {
  iniciarSesion(credenciales: CredencialesAcceso): Promise<Sesion> {
    return this.escribir(() => {
      const id = credenciales.usuario_o_correo.trim().toLowerCase();
      const empleado = this.bd.empleados.find((e) => e.correo === id || usuarioDeCorreo(e.correo) === id);
      if (!empleado || this.bd.credenciales.get(empleado.id) !== credenciales.contrasena) throw new ErrorAutenticacion();
      if (!empleado.activo) throw new ErrorAutenticacion('Tu cuenta está suspendida. Comunícate con el Dueño.');
      const sesion: Sesion = { token: nuevoId(), empleado: normalizarEmpleado(empleado), iniciada_en: new Date().toISOString() };
      guardarSesion({ token: sesion.token, empleado_id: empleado.id, iniciada_en: sesion.iniciada_en });
      return sesion;
    });
  }

  cerrarSesion(): Promise<void> {
    return this.leer(() => guardarSesion(null));
  }

  obtenerSesionActual(): Promise<Sesion | null> {
    return this.leer(() => {
      const guardada = leerSesionGuardada();
      const empleado = guardada ? this.bd.empleados.find((e) => e.id === guardada.empleado_id) : undefined;
      if (!guardada || !empleado || !empleado.activo) {
        guardarSesion(null);
        return null;
      }
      return { token: guardada.token, empleado: normalizarEmpleado(empleado), iniciada_en: guardada.iniciada_en };
    });
  }

  solicitarCodigoRecuperacion(correo: string): Promise<void> {
    return this.escribir(() => {
      const empleado = this.bd.empleados.find((e) => e.correo === correo.toLowerCase());
      if (empleado) {
        this.bd.codigosRecuperacion.set(empleado.correo, {
          codigo: CODIGO_RECUPERACION_PRUEBA,
          expira_en: Date.now() + REGLAS_NEGOCIO.MINUTOS_CADUCIDAD_CODIGO * 60_000,
        });
      }
    });
  }

  restablecerContrasena(solicitud: SolicitudRestablecimiento): Promise<void> {
    return this.escribir(() => {
      const correo = solicitud.correo.toLowerCase();
      const registro = this.bd.codigosRecuperacion.get(correo);
      const empleado = this.bd.empleados.find((e) => e.correo === correo);
      if (!registro || !empleado || registro.codigo !== solicitud.codigo_verificacion || registro.expira_en < Date.now()) {
        const mensaje = 'El código es incorrecto o ya caducó. Solicita uno nuevo.';
        throw new ErrorValidacion(mensaje, { codigo_verificacion: mensaje });
      }
      this.bd.credenciales.set(empleado.id, solicitud.nueva_contrasena);
      this.bd.codigosRecuperacion.delete(correo);
    });
  }
}

// ---------------------------------------------------------------------------
// Sucursales
// ---------------------------------------------------------------------------

export class SucursalesMock extends RepositorioMock implements RepositorioSucursales {
  listar(filtro?: { solo_activas?: boolean }): Promise<Sucursal[]> {
    return this.leer(() => this.bd.sucursales.filter((s) => !filtro?.solo_activas || s.activa).map(normalizarSucursal));
  }

  obtenerPorId(id: Id): Promise<Sucursal | null> {
    return this.leer(() => {
      const s = this.bd.sucursales.find((x) => x.id === id);
      return s ? normalizarSucursal(s) : null;
    });
  }

  crear(datos: DatosSucursal): Promise<Sucursal> {
    return this.escribir(() => {
      const sucursal = normalizarSucursal({ ...datos, id: nuevoId(), creado_en: new Date().toISOString() });
      this.bd.sucursales.push(sucursal);
      // Existencias en 0 de todo el catálogo para la nueva tienda
      for (const c of this.bd.calzados) {
        this.bd.existencias.push({ id: nuevoId(), sucursal_id: sucursal.id, calzado_id: c.id, cantidad: 0, cantidad_apartada: 0 });
      }
      return sucursal;
    });
  }

  actualizar(id: Id, cambios: Partial<DatosSucursal>): Promise<Sucursal> {
    return this.escribir(() => {
      const actual = buscarOFallar(this.bd.sucursales, id, 'la sucursal');
      Object.assign(actual, normalizarSucursal({ ...actual, ...cambios }));
      return normalizarSucursal(actual);
    });
  }
}

// ---------------------------------------------------------------------------
// Empleados
// ---------------------------------------------------------------------------

export class EmpleadosMock extends RepositorioMock implements RepositorioEmpleados {
  listar(filtro: FiltroEmpleados = {}): Promise<Empleado[]> {
    return this.leer(() =>
      this.bd.empleados
        .filter(
          (e) =>
            (!filtro.sucursal_id || e.sucursal_id === filtro.sucursal_id) &&
            (!filtro.rol || e.rol === filtro.rol) &&
            (!filtro.solo_activos || e.activo),
        )
        .map(normalizarEmpleado)
        .sort((a, b) => a.nombre_completo.localeCompare(b.nombre_completo)),
    );
  }

  obtenerPorId(id: Id): Promise<Empleado | null> {
    return this.leer(() => {
      const e = this.bd.empleados.find((x) => x.id === id);
      return e ? normalizarEmpleado(e) : null;
    });
  }

  existeCorreo(correo: string, excluirId?: Id): Promise<boolean> {
    return this.leer(() => this.bd.empleados.some((e) => e.id !== excluirId && e.correo === correo.toLowerCase()));
  }

  crear(datos: NuevoEmpleado): Promise<Empleado> {
    return this.escribir(() => {
      if (this.bd.empleados.some((e) => e.correo === datos.correo)) {
        throw new ErrorValidacion('Ya existe un empleado con ese correo.', { correo: 'Ya existe un empleado con ese correo.' });
      }
      const { contrasena, ...resto } = datos;
      const empleado = normalizarEmpleado({ ...resto, id: nuevoId(), creado_en: new Date().toISOString() });
      this.bd.empleados.push(empleado);
      this.bd.credenciales.set(empleado.id, contrasena);
      return empleado;
    });
  }

  actualizar(id: Id, cambios: CambiosEmpleado): Promise<Empleado> {
    return this.escribir(() => {
      const actual = buscarOFallar(this.bd.empleados, id, 'el empleado');
      const { contrasena, ...resto } = cambios;
      Object.assign(actual, normalizarEmpleado({ ...actual, ...resto }));
      if (contrasena) this.bd.credenciales.set(id, contrasena);
      return normalizarEmpleado(actual);
    });
  }
}

// ---------------------------------------------------------------------------
// Clientes
// ---------------------------------------------------------------------------

export class ClientesMock extends RepositorioMock implements RepositorioClientes {
  listar(filtro: { busqueda?: string } = {}): Promise<Cliente[]> {
    return this.leer(() =>
      this.bd.clientes
        .filter((c) => !filtro.busqueda || contieneTexto([c.nombre_completo, c.telefono], filtro.busqueda))
        .map(normalizarCliente)
        .sort((a, b) => a.nombre_completo.localeCompare(b.nombre_completo)),
    );
  }

  obtenerPorId(id: Id): Promise<Cliente | null> {
    return this.leer(() => {
      const c = this.bd.clientes.find((x) => x.id === id);
      return c ? normalizarCliente(c) : null;
    });
  }

  buscarPorTelefono(telefono: string): Promise<Cliente | null> {
    return this.leer(() => {
      const c = this.bd.clientes.find((x) => x.telefono === soloDigitos(telefono));
      return c ? normalizarCliente(c) : null;
    });
  }

  crear(datos: DatosCliente): Promise<Cliente> {
    return this.escribir(() => {
      const cliente = normalizarCliente({ ...datos, id: nuevoId(), creado_en: new Date().toISOString() });
      this.bd.clientes.push(cliente);
      return cliente;
    });
  }

  actualizar(id: Id, cambios: Partial<DatosCliente>): Promise<Cliente> {
    return this.escribir(() => {
      const actual = buscarOFallar(this.bd.clientes, id, 'el cliente');
      Object.assign(actual, normalizarCliente({ ...actual, ...cambios }));
      return normalizarCliente(actual);
    });
  }

  eliminar(id: Id): Promise<void> {
    return this.escribir(() => {
      buscarOFallar(this.bd.clientes, id, 'el cliente');
      if (this.bd.apartados.some((a) => a.cliente_id === id && a.estado === 'VIGENTE')) {
        throw new ErrorValidacion('No se puede eliminar un cliente con apartados vigentes.');
      }
      this.bd.clientes = this.bd.clientes.filter((c) => c.id !== id);
    });
  }
}
