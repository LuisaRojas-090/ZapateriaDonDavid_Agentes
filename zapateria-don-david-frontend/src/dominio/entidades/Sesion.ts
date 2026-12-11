import { comoObjeto, fechaISO, texto } from '../comun/normalizadores';
import type { FechaISO } from '../comun/tipos';
import { normalizarEmpleado, type Empleado } from './Empleado';

export interface Sesion {
  token: string;
  empleado: Empleado;
  iniciada_en: FechaISO;
}

export interface CredencialesAcceso {
  usuario_o_correo: string;
  contrasena: string;
}

export interface SolicitudRestablecimiento {
  correo: string;
  codigo_verificacion: string;
  nueva_contrasena: string;
}

export function normalizarSesion(crudo: unknown): Sesion {
  const o = comoObjeto(crudo, 'sesión');
  return {
    token: texto(o.token),
    empleado: normalizarEmpleado(o.empleado),
    iniciada_en: fechaISO(o.iniciada_en),
  };
}
