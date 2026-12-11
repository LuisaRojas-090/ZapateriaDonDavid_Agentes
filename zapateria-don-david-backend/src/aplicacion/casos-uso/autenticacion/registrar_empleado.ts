/**
 * POST /api/auth/registro (solo DUENO) — alta de personal.
 *
 * La contraseña se cifra con `ServicioHash.cifrar` (bcrypt, 10 rondas) y jamás se guarda
 * ni se devuelve en texto plano; la respuesta es un `Empleado` sin `password_hash`.
 */
import {
  ErrorConflictoNegocio,
  ErrorValidacion,
  asegurarPermiso,
  asegurarValido,
  validarRegistroEmpleado,
  type ActorAutenticado,
  type Empleado,
  type RolUsuario,
} from '../../../dominio/index.js';
import type { EmpleadoConCredenciales } from '../../puertos/index.js';
import { normalizarCorreo, sinCredenciales, type DependenciasAutenticacion } from './dependencias.js';

interface DatosRegistro {
  nombre_completo: string;
  correo: string;
  telefono?: string | null;
  contrasena: string;
  rol: RolUsuario;
  sucursal_id?: string | null;
}

const textoOpcional = (valor: unknown): string | null =>
  typeof valor === 'string' && valor.trim() !== '' ? valor.trim() : null;

export class RegistrarEmpleado {
  constructor(private readonly deps: DependenciasAutenticacion) {}

  async ejecutar(actor: Pick<ActorAutenticado, 'rol'>, entrada: unknown): Promise<Empleado> {
    asegurarPermiso(actor, 'personal.registrar');
    asegurarValido(validarRegistroEmpleado(entrada));
    const datos = entrada as DatosRegistro;
    const { repositorioAuth, sucursales, hash, uuid, reloj, transacciones } = this.deps;

    const correo = normalizarCorreo(datos.correo);
    if (await repositorioAuth.existeCorreo(correo)) {
      throw new ErrorConflictoNegocio('Ya existe un empleado con ese correo.', {
        correo: ['Este correo ya está registrado.'],
      });
    }

    const sucursalId = textoOpcional(datos.sucursal_id);
    if (sucursalId) {
      const sucursal = await sucursales.buscarSucursalPorId(sucursalId);
      if (!sucursal || !sucursal.activa) {
        throw new ErrorValidacion('Revisa los campos marcados.', {
          sucursal_id: ['La sucursal seleccionada no existe o está inactiva.'],
        });
      }
    }

    const nuevo: EmpleadoConCredenciales = {
      id: uuid.generar(),
      nombre_completo: datos.nombre_completo.trim(),
      correo,
      telefono: textoOpcional(datos.telefono),
      rol: datos.rol,
      sucursal_id: sucursalId,
      activo: true,
      creado_en: reloj.ahora(),
      password_hash: await hash.cifrar(datos.contrasena),
    };

    const registrado = await transacciones.ejecutar((contexto) => repositorioAuth.registrarEmpleado(contexto, nuevo));
    return sinCredenciales(registrado);
  }
}
