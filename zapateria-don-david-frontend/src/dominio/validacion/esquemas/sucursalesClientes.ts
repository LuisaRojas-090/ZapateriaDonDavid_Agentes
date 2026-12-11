import { REGLAS_NEGOCIO } from '../../reglas/constantes';
import { MENSAJE_NOMBRE_PERSONA, MENSAJE_TELEFONO, REGEX_NOMBRE_PERSONA, REGEX_TELEFONO_MX } from '../formatos';
import { definirCampos } from '../motor';
import type { EsquemaFormulario } from '../tipos';

type Num = number | string | null;

// ---------------------------------------------------------------------------
// F04 · Sucursal
// ---------------------------------------------------------------------------

export type ValoresSucursal = {
  nombre: string;
  domicilio: string;
  telefono: string;
  whatsapp: string;
  horario_atencion: string;
  porcentaje_maximo_rebaja: Num;
  activa: boolean;
};

const f04 = definirCampos<ValoresSucursal>();
const telefono = { minimo: MENSAJE_TELEFONO, maximo: MENSAJE_TELEFONO, formato: MENSAJE_TELEFONO };

export const ESQUEMA_SUCURSAL: EsquemaFormulario<ValoresSucursal, undefined> = {
  id: 'F04',
  nombre: 'Sucursal',
  campos: [
    f04({
      identificador: 'nombre',
      etiqueta: 'Nombre de la sucursal',
      tipo: 'string',
      control: 'texto',
      obligatorio: true,
      minimo: 3,
      maximo: 60,
      placeholder: 'Ej. Sucursal Centro',
      ayuda: 'Nombre con el que se identifica la tienda.',
    }),
    f04({
      identificador: 'domicilio',
      etiqueta: 'Domicilio completo',
      tipo: 'string',
      control: 'area',
      obligatorio: true,
      minimo: 10,
      maximo: 200,
      placeholder: 'Ej. Calle Hidalgo 12, Centro, Dolores Hidalgo',
      ayuda: 'Se muestra en el directorio público de tiendas.',
    }),
    f04({
      identificador: 'telefono',
      etiqueta: 'Teléfono de contacto',
      tipo: 'string',
      control: 'telefono',
      obligatorio: true,
      minimo: 10,
      maximo: 10,
      formato: REGEX_TELEFONO_MX,
      placeholder: '4181234567',
      ayuda: '10 dígitos, sin espacios.',
      mensajes: telefono,
    }),
    f04({
      identificador: 'whatsapp',
      etiqueta: 'WhatsApp de la tienda',
      tipo: 'string',
      control: 'telefono',
      obligatorio: true,
      minimo: 10,
      maximo: 10,
      formato: REGEX_TELEFONO_MX,
      placeholder: '4181234567',
      ayuda: 'Número que verán los clientes en el catálogo web.',
      mensajes: telefono,
    }),
    f04({
      identificador: 'horario_atencion',
      etiqueta: 'Horario de atención',
      tipo: 'string',
      control: 'area',
      obligatorio: true,
      minimo: 5,
      maximo: 120,
      placeholder: 'Ej. Lun–Sáb 10:00–20:00, Dom 10:00–15:00',
      ayuda: 'Se muestra en el directorio público de tiendas.',
    }),
    f04({
      identificador: 'porcentaje_maximo_rebaja',
      etiqueta: 'Rebaja máxima autorizada (%)',
      tipo: 'number',
      control: 'numero',
      obligatorio: true,
      entero: true,
      minimo: 0,
      maximo: REGLAS_NEGOCIO.PORCENTAJE_REBAJA_TOPE,
      placeholder: String(REGLAS_NEGOCIO.PORCENTAJE_REBAJA_POR_DEFECTO),
      ayuda: 'Tope de descuento que un vendedor puede aplicar en esta sucursal.',
    }),
    f04({
      identificador: 'activa',
      etiqueta: 'Sucursal activa',
      tipo: 'boolean',
      control: 'interruptor',
      obligatorio: true,
      ayuda: 'Una sucursal inactiva no vende ni aparece en el catálogo público.',
    }),
  ],
};

// ---------------------------------------------------------------------------
// F05 · Cliente
// ---------------------------------------------------------------------------

export type ValoresCliente = {
  nombre_completo: string;
  telefono: string;
  observaciones?: string | null;
};

const f05 = definirCampos<ValoresCliente>();

export const ESQUEMA_CLIENTE: EsquemaFormulario<ValoresCliente, undefined> = {
  id: 'F05',
  nombre: 'Cliente',
  campos: [
    f05({
      identificador: 'nombre_completo',
      etiqueta: 'Nombre completo',
      tipo: 'string',
      control: 'texto',
      obligatorio: true,
      minimo: 3,
      maximo: 100,
      formato: REGEX_NOMBRE_PERSONA,
      placeholder: 'Ej. Juan Pérez Ramírez',
      ayuda: 'Nombre y apellidos del cliente.',
      mensajes: { formato: MENSAJE_NOMBRE_PERSONA },
    }),
    f05({
      identificador: 'telefono',
      etiqueta: 'Teléfono de contacto',
      tipo: 'string',
      control: 'telefono',
      obligatorio: true,
      minimo: 10,
      maximo: 10,
      formato: REGEX_TELEFONO_MX,
      placeholder: '4181234567',
      ayuda: 'Lo usamos para avisarle sobre su apartado.',
      mensajes: telefono,
    }),
    f05({
      identificador: 'observaciones',
      etiqueta: 'Observaciones',
      tipo: 'string',
      control: 'area',
      obligatorio: false,
      minimo: 0,
      maximo: 300,
      placeholder: 'Ej. Prefiere que le llamen por la tarde',
      ayuda: 'Notas útiles para la atención en mostrador.',
    }),
  ],
};
