import { ROLES_USUARIO } from '../../entidades/RolUsuario';
import { REGLAS_NEGOCIO } from '../../reglas/constantes';
import {
  MENSAJE_CONTRASENA,
  MENSAJE_CORREO,
  MENSAJE_NOMBRE_PERSONA,
  MENSAJE_TELEFONO,
  REGEX_CODIGO_VERIFICACION,
  REGEX_CORREO,
  REGEX_NOMBRE_PERSONA,
  REGEX_TELEFONO_MX,
  esContrasenaSegura,
  esUsuarioOCorreo,
} from '../formatos';
import { definirCampos, esVacio } from '../motor';
import type { EsquemaFormulario } from '../tipos';

const { CONTRASENA_MIN, CONTRASENA_MAX } = REGLAS_NEGOCIO;

// ---------------------------------------------------------------------------
// F01 · Iniciar sesión
// ---------------------------------------------------------------------------

export type ValoresInicioSesion = {
  usuario_o_correo: string;
  contrasena: string;
};

const f01 = definirCampos<ValoresInicioSesion>();

export const ESQUEMA_INICIO_SESION: EsquemaFormulario<ValoresInicioSesion, undefined> = {
  id: 'F01',
  nombre: 'Iniciar sesión',
  campos: [
    f01({
      identificador: 'usuario_o_correo',
      etiqueta: 'Usuario o correo electrónico',
      tipo: 'string',
      control: 'texto',
      obligatorio: true,
      minimo: 3,
      maximo: 120,
      formato: esUsuarioOCorreo,
      placeholder: 'usuario o correo@ejemplo.com',
      ayuda: 'Usa el usuario o correo que te asignó el Dueño.',
      mensajes: { formato: 'Escribe un correo válido o un usuario con letras, números, punto o guion bajo.' },
    }),
    f01({
      identificador: 'contrasena',
      etiqueta: 'Contraseña',
      tipo: 'string',
      control: 'contrasena',
      obligatorio: true,
      minimo: CONTRASENA_MIN,
      maximo: CONTRASENA_MAX,
      recortar: false,
      placeholder: '••••••••',
      ayuda: 'Distingue mayúsculas y minúsculas.',
    }),
  ],
};

// ---------------------------------------------------------------------------
// F02 · Registro de personal / Empleado
// ---------------------------------------------------------------------------

export type ValoresEmpleado = {
  nombre_completo: string;
  correo: string;
  telefono: string;
  contrasena?: string;
  confirmar_contrasena?: string;
  rol: string;
  sucursal_id?: string | null;
  activo: boolean;
};

export type ContextoEmpleado = {
  modo: 'crear' | 'editar';
  /** Ids de sucursales activas para validar la asignación. */
  sucursales_activas: string[];
};

const f02 = definirCampos<ValoresEmpleado, ContextoEmpleado>();

export const ESQUEMA_EMPLEADO: EsquemaFormulario<ValoresEmpleado, ContextoEmpleado> = {
  id: 'F02',
  nombre: 'Registro de personal',
  campos: [
    f02({
      identificador: 'nombre_completo',
      etiqueta: 'Nombre completo',
      tipo: 'string',
      control: 'texto',
      obligatorio: true,
      minimo: 3,
      maximo: 100,
      formato: REGEX_NOMBRE_PERSONA,
      placeholder: 'Ej. María López Hernández',
      ayuda: 'Nombre y apellidos como en su identificación.',
      mensajes: { formato: MENSAJE_NOMBRE_PERSONA },
    }),
    f02({
      identificador: 'correo',
      etiqueta: 'Correo electrónico',
      tipo: 'string',
      control: 'correo',
      obligatorio: true,
      minimo: 6,
      maximo: 120,
      formato: REGEX_CORREO,
      placeholder: 'correo@ejemplo.com',
      ayuda: 'Será su usuario para iniciar sesión.',
      mensajes: { formato: MENSAJE_CORREO },
    }),
    f02({
      identificador: 'telefono',
      etiqueta: 'Teléfono',
      tipo: 'string',
      control: 'telefono',
      obligatorio: true,
      minimo: 10,
      maximo: 10,
      formato: REGEX_TELEFONO_MX,
      placeholder: '4181234567',
      ayuda: '10 dígitos, sin espacios.',
      mensajes: { minimo: MENSAJE_TELEFONO, maximo: MENSAJE_TELEFONO, formato: MENSAJE_TELEFONO },
    }),
    f02({
      identificador: 'contrasena',
      etiqueta: 'Contraseña inicial',
      tipo: 'string',
      control: 'contrasena',
      obligatorio: (_v, c) => c.modo === 'crear',
      minimo: CONTRASENA_MIN,
      maximo: CONTRASENA_MAX,
      recortar: false,
      formato: esContrasenaSegura,
      placeholder: '••••••••',
      ayuda: 'Mínimo 8 caracteres con mayúscula, minúscula y número.',
      mensajes: { minimo: MENSAJE_CONTRASENA, maximo: MENSAJE_CONTRASENA, formato: MENSAJE_CONTRASENA },
    }),
    f02({
      identificador: 'confirmar_contrasena',
      etiqueta: 'Confirmar contraseña',
      tipo: 'string',
      control: 'contrasena',
      obligatorio: (v) => !esVacio(v.contrasena),
      minimo: CONTRASENA_MIN,
      maximo: CONTRASENA_MAX,
      recortar: false,
      placeholder: '••••••••',
      ayuda: 'Escríbela de nuevo para confirmar.',
      reglasCruzadas: [(valor, v) => (valor === v.contrasena ? null : 'Las contraseñas no coinciden.')],
    }),
    f02({
      identificador: 'rol',
      etiqueta: 'Rol operativo',
      tipo: 'string',
      control: 'selector',
      obligatorio: true,
      opciones: ROLES_USUARIO,
      placeholder: 'Selecciona un rol',
      ayuda: 'Define qué módulos verá el empleado.',
    }),
    f02({
      identificador: 'sucursal_id',
      etiqueta: 'Sucursal asignada',
      tipo: 'string',
      control: 'selector',
      obligatorio: (v) => v.rol !== 'DUENO',
      placeholder: 'Selecciona una sucursal',
      ayuda: 'El Dueño tiene acceso a todas las sucursales.',
      reglasCruzadas: [
        (valor, _v, c) => (c.sucursales_activas.includes(String(valor)) ? null : 'Selecciona una sucursal activa.'),
      ],
    }),
    f02({
      identificador: 'activo',
      etiqueta: 'Cuenta activa',
      tipo: 'boolean',
      control: 'interruptor',
      obligatorio: true,
      ayuda: 'Suspender impide iniciar sesión sin borrar su historial.',
    }),
  ],
};

// ---------------------------------------------------------------------------
// F03 · Recuperar contraseña (paso 1 y paso 2)
// ---------------------------------------------------------------------------

export type ValoresSolicitarCodigo = { correo: string };

const f03a = definirCampos<ValoresSolicitarCodigo>();

export const ESQUEMA_SOLICITAR_CODIGO: EsquemaFormulario<ValoresSolicitarCodigo, undefined> = {
  id: 'F03-1',
  nombre: 'Recuperar contraseña · Solicitar código',
  campos: [
    f03a({
      identificador: 'correo',
      etiqueta: 'Correo electrónico',
      tipo: 'string',
      control: 'correo',
      obligatorio: true,
      minimo: 6,
      maximo: 120,
      formato: REGEX_CORREO,
      placeholder: 'correo@ejemplo.com',
      ayuda: 'Te daremos un código para restablecer tu contraseña.',
      mensajes: { formato: MENSAJE_CORREO },
    }),
  ],
};

export type ValoresNuevaContrasena = {
  codigo_verificacion: string;
  nueva_contrasena: string;
  confirmar_contrasena: string;
};

const f03b = definirCampos<ValoresNuevaContrasena>();

export const ESQUEMA_NUEVA_CONTRASENA: EsquemaFormulario<ValoresNuevaContrasena, undefined> = {
  id: 'F03-2',
  nombre: 'Recuperar contraseña · Nueva contraseña',
  campos: [
    f03b({
      identificador: 'codigo_verificacion',
      etiqueta: 'Código de verificación',
      tipo: 'string',
      control: 'texto',
      obligatorio: true,
      minimo: 6,
      maximo: 6,
      formato: REGEX_CODIGO_VERIFICACION,
      placeholder: '123456',
      ayuda: 'Escribe el código de 6 dígitos que recibiste.',
      mensajes: {
        minimo: 'El código tiene exactamente 6 dígitos.',
        maximo: 'El código tiene exactamente 6 dígitos.',
        formato: 'El código tiene exactamente 6 dígitos.',
      },
    }),
    f03b({
      identificador: 'nueva_contrasena',
      etiqueta: 'Nueva contraseña',
      tipo: 'string',
      control: 'contrasena',
      obligatorio: true,
      minimo: CONTRASENA_MIN,
      maximo: CONTRASENA_MAX,
      recortar: false,
      formato: esContrasenaSegura,
      placeholder: '••••••••',
      ayuda: 'Mínimo 8 caracteres con mayúscula, minúscula y número.',
      mensajes: { minimo: MENSAJE_CONTRASENA, maximo: MENSAJE_CONTRASENA, formato: MENSAJE_CONTRASENA },
    }),
    f03b({
      identificador: 'confirmar_contrasena',
      etiqueta: 'Confirmar contraseña',
      tipo: 'string',
      control: 'contrasena',
      obligatorio: true,
      minimo: CONTRASENA_MIN,
      maximo: CONTRASENA_MAX,
      recortar: false,
      placeholder: '••••••••',
      ayuda: 'Escríbela de nuevo para confirmar.',
      reglasCruzadas: [(valor, v) => (valor === v.nueva_contrasena ? null : 'Las contraseñas no coinciden.')],
    }),
  ],
};
