import {
  comoRegistro,
  leerBooleano,
  leerFecha,
  leerTexto,
  leerTextoOpcional,
} from '../comunes/normalizacion.js';

/** Sucursal física. Las sucursales son escalables sin límite (hoy 4). */
export interface Sucursal {
  id: string;
  /** Clave corta (2–6 caracteres en mayúsculas) usada en los folios: V-{CLAVE}-AAAAMMDD-####. */
  clave: string;
  nombre: string;
  domicilio: string;
  telefono: string;
  /** Número en formato internacional sin "+" (p. ej. 5215512345678) para enlaces wa.me. */
  whatsapp: string | null;
  horario: string;
  activa: boolean;
  creado_en: Date;
}

export function normalizarSucursal(valor: unknown): Sucursal {
  const r = comoRegistro(valor, 'Sucursal');
  return {
    id: leerTexto(r, 'id', 'Sucursal'),
    clave: leerTexto(r, 'clave', 'Sucursal').toUpperCase(),
    nombre: leerTexto(r, 'nombre', 'Sucursal'),
    domicilio: leerTexto(r, 'domicilio', 'Sucursal'),
    telefono: leerTexto(r, 'telefono', 'Sucursal'),
    whatsapp: leerTextoOpcional(r, 'whatsapp', 'Sucursal'),
    horario: leerTexto(r, 'horario', 'Sucursal'),
    activa: leerBooleano(r, 'activa', 'Sucursal'),
    creado_en: leerFecha(r, 'creado_en', 'Sucursal'),
  };
}
