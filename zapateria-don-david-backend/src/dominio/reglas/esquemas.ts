/**
 * Esquemas de reglas de campos: FUENTE ÚNICA DE VERDAD de cada formulario/payload.
 * El frontend debe usar estos mismos límites y mensajes (encargo §5.3).
 *
 * Los montos llegan en PESOS (número con 2 decimales) y los casos de uso los convierten a
 * centavos con `pesosACentavos` después de validar.
 */
import { PATRON_FECHA_CALENDARIO, esFechaIsoValida } from '../comunes/fechas.js';
import { ROLES_USUARIO } from '../entidades/rol_usuario.js';
import { METODOS_PAGO } from '../entidades/venta.js';
import { TIPOS_MOVIMIENTO } from '../entidades/movimiento_almacen.js';
import { TIPOS_OPERACION_OFFLINE } from '../entidades/operacion_offline.js';
import { arreglo, booleano, monto, numero, objeto, opcion, texto } from './constructores.js';
import type { EsquemaFormulario } from './motor_validacion.js';

// ───────────────────────── Formatos compartidos ─────────────────────────

export const FORMATOS = {
  uuid: /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
  correo: /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/,
  /** Teléfono nacional de 10 dígitos. */
  telefono: /^\d{10}$/,
  /** WhatsApp internacional sin "+" (52 + 10 dígitos, o 521 + 10 dígitos). */
  whatsapp: /^\d{12,13}$/,
  claveSucursal: /^[A-Z0-9]{2,6}$/,
  /** Al menos una letra y un dígito. */
  contrasena: /^(?=.*[A-Za-zÁÉÍÓÚÑáéíóúñ])(?=.*\d).+$/,
  url: /^https?:\/\/[^\s]+$/i,
  folio: /^[VA]-[A-Z0-9]{2,6}-\d{8}-\d{4,}$/,
  codigoRecuperacion: /^[A-Z0-9]{6,12}$/,
} as const;

export const LIMITES = {
  nombreCompleto: { minimo: 3, maximo: 120 },
  correo: { maximo: 120 },
  contrasena: { minimo: 8, maximo: 72 },
  motivo: { minimo: 5, maximo: 250 },
  observaciones: { maximo: 500 },
  talla: { minimo: 10, maximo: 35 },
  cantidad: { minimo: 1, maximo: 9_999 },
  lineasVenta: { minimo: 1, maximo: 50 },
  operacionesLote: { minimo: 1, maximo: 200 },
} as const;

const esTallaValida = (valor: unknown): boolean =>
  typeof valor === 'number' && Number.isInteger(valor * 2);

// ───────────────────────── Campos reutilizables ─────────────────────────

const uuid = (identificador: string, etiqueta: string, obligatorio = true) =>
  texto(identificador, {
    etiqueta,
    obligatorio,
    formato: FORMATOS.uuid,
    mensajes: { formato: `El campo «${etiqueta}» debe ser un identificador válido.` },
  });

const correo = () =>
  texto('correo', {
    etiqueta: 'Correo electrónico',
    maximo: LIMITES.correo.maximo,
    formato: FORMATOS.correo,
    mensajes: { formato: 'Ingresa un correo electrónico válido.' },
  });

const nombreCompleto = () =>
  texto('nombre_completo', { etiqueta: 'Nombre completo', ...LIMITES.nombreCompleto });

const telefono = (obligatorio = true) =>
  texto('telefono', {
    etiqueta: 'Teléfono',
    obligatorio,
    formato: FORMATOS.telefono,
    mensajes: { formato: 'El teléfono debe tener exactamente 10 dígitos.' },
  });

const contrasenaNueva = (identificador: string) =>
  texto(identificador, {
    etiqueta: 'Contraseña',
    ...LIMITES.contrasena,
    formato: FORMATOS.contrasena,
    mensajes: { formato: 'La contraseña debe incluir al menos una letra y un número.' },
  });

const motivo = (identificador = 'motivo', etiqueta = 'Motivo') =>
  texto(identificador, { etiqueta, ...LIMITES.motivo });

const cantidad = () =>
  numero('cantidad', {
    etiqueta: 'Cantidad',
    entero: true,
    ...LIMITES.cantidad,
    mensajes: { minimo: 'La cantidad debe ser mayor a 0.' },
  });

const metodoPago = () => opcion('metodo_pago', METODOS_PAGO, { etiqueta: 'Método de pago' });

const operacionOfflineUuid = () => uuid('operacion_offline_uuid', 'Identificador de operación offline', false);

// ───────────────────────── Autenticación (agente 04) ─────────────────────────

export const ESQUEMA_LOGIN: EsquemaFormulario = [
  texto('correo', { etiqueta: 'Usuario o correo electrónico', maximo: LIMITES.correo.maximo }),
  texto('contrasena', { etiqueta: 'Contraseña', maximo: LIMITES.contrasena.maximo }),
];

export const ESQUEMA_REGISTRO_EMPLEADO: EsquemaFormulario = [
  nombreCompleto(),
  correo(),
  telefono(false),
  contrasenaNueva('contrasena'),
  texto('confirmacion_contrasena', { etiqueta: 'Confirmación de contraseña' }),
  opcion('rol', ROLES_USUARIO, { etiqueta: 'Rol operativo' }),
  uuid('sucursal_id', 'Sucursal asignada', false),
];

export const ESQUEMA_RECUPERAR_CONTRASENA: EsquemaFormulario = [correo()];

export const ESQUEMA_RESTABLECER_CONTRASENA: EsquemaFormulario = [
  correo(),
  texto('codigo', {
    etiqueta: 'Código de verificación',
    formato: FORMATOS.codigoRecuperacion,
    mensajes: { formato: 'El código de verificación no es válido.' },
  }),
  contrasenaNueva('contrasena_nueva'),
  texto('confirmacion_contrasena', { etiqueta: 'Confirmación de contraseña' }),
];

// ───────────────────────── Catálogos (agente 05) ─────────────────────────

export const ESQUEMA_SUCURSAL: EsquemaFormulario = [
  texto('clave', {
    etiqueta: 'Clave',
    formato: FORMATOS.claveSucursal,
    mensajes: { formato: 'La clave debe tener de 2 a 6 letras mayúsculas o dígitos.' },
  }),
  texto('nombre', { etiqueta: 'Nombre de la sucursal', minimo: 3, maximo: 80 }),
  texto('domicilio', { etiqueta: 'Domicilio', minimo: 5, maximo: 200 }),
  telefono(),
  texto('whatsapp', {
    etiqueta: 'WhatsApp',
    obligatorio: false,
    formato: FORMATOS.whatsapp,
    mensajes: { formato: 'El WhatsApp debe incluir la lada del país (52) y 10 dígitos, sin espacios ni "+".' },
  }),
  texto('horario', { etiqueta: 'Horario', minimo: 3, maximo: 120 }),
  booleano('activa', { etiqueta: 'Activa', obligatorio: false }),
];

export const ESQUEMA_REGLAS_COMERCIALES: EsquemaFormulario = [
  numero('pct_max_descuento', {
    etiqueta: 'Porcentaje máximo de rebaja',
    minimo: 0,
    maximo: 100,
    mensajes: { minimo: 'El porcentaje máximo de rebaja debe estar entre 0 y 100.', maximo: 'El porcentaje máximo de rebaja debe estar entre 0 y 100.' },
  }),
  numero('pct_anticipo_minimo', {
    etiqueta: 'Porcentaje de anticipo mínimo',
    minimo: 0,
    maximo: 100,
    formato: (valor) => typeof valor === 'number' && valor > 0,
    mensajes: {
      minimo: 'El anticipo mínimo debe ser mayor a 0 y menor o igual a 100.',
      maximo: 'El anticipo mínimo debe ser mayor a 0 y menor o igual a 100.',
      formato: 'El anticipo mínimo debe ser mayor a 0 y menor o igual a 100.',
    },
  }),
];

export const ESQUEMA_ACTUALIZAR_EMPLEADO: EsquemaFormulario = [
  nombreCompleto(),
  correo(),
  telefono(false),
  opcion('rol', ROLES_USUARIO, { etiqueta: 'Rol operativo' }),
  uuid('sucursal_id', 'Sucursal asignada', false),
];

export const ESQUEMA_ESTADO_EMPLEADO: EsquemaFormulario = [booleano('activo', { etiqueta: 'Estado' })];

export const ESQUEMA_CLIENTE: EsquemaFormulario = [
  nombreCompleto(),
  telefono(),
  texto('observaciones', { etiqueta: 'Observaciones', obligatorio: false, ...LIMITES.observaciones }),
];

const camposDescriptivosCalzado = () => [
  texto('marca', { etiqueta: 'Marca', minimo: 2, maximo: 60 }),
  texto('modelo', { etiqueta: 'Modelo', minimo: 1, maximo: 80 }),
  texto('color', { etiqueta: 'Color', minimo: 2, maximo: 40 }),
  numero('talla', {
    etiqueta: 'Talla',
    ...LIMITES.talla,
    formato: esTallaValida,
    mensajes: { formato: 'La talla debe ser un número entero o terminar en .5 (p. ej. 25.5).' },
  }),
  texto('descripcion', { etiqueta: 'Descripción', obligatorio: false, maximo: 500 }),
  texto('imagen_url', {
    etiqueta: 'Imagen',
    obligatorio: false,
    maximo: 500,
    formato: FORMATOS.url,
    mensajes: { formato: 'La imagen debe ser una URL que empiece con http:// o https://.' },
  }),
  booleano('visible_catalogo', { etiqueta: 'Visible en catálogo web', obligatorio: false }),
];

const camposPreciosCalzado = () => [
  monto('costo_adquisicion', { etiqueta: 'Costo de adquisición', permitirCero: true }),
  monto('precio_publico', { etiqueta: 'Precio al público' }),
  monto('precio_minimo', { etiqueta: 'Precio mínimo' }),
  booleano('precio_fijo', { etiqueta: 'Precio fijo' }),
  booleano('en_oferta', { etiqueta: 'En oferta', obligatorio: false }),
];

/** POST /api/inventario — alta de un SKU con sus existencias iniciales opcionales. */
export const ESQUEMA_ALTA_CALZADO: EsquemaFormulario = [
  ...camposDescriptivosCalzado(),
  ...camposPreciosCalzado(),
  arreglo('existencias_iniciales', {
    etiqueta: 'Existencias iniciales',
    obligatorio: false,
    maximo: 100,
    elementos: [
      uuid('sucursal_id', 'Sucursal'),
      numero('cantidad', { etiqueta: 'Cantidad', entero: true, minimo: 0, maximo: LIMITES.cantidad.maximo }),
    ],
  }),
];

/** PUT /api/inventario/:id — solo datos descriptivos; los precios van por PATCH /precios. */
export const ESQUEMA_EDICION_CALZADO: EsquemaFormulario = camposDescriptivosCalzado();

/** PATCH /api/inventario/:id/precios (Dueño, Gerente), con auditoría obligatoria. */
export const ESQUEMA_CAMBIO_PRECIOS: EsquemaFormulario = [
  ...camposPreciosCalzado(),
  motivo('motivo', 'Motivo del cambio de precio'),
];

export const ESQUEMA_VISIBILIDAD_CALZADO: EsquemaFormulario = [
  booleano('visible_catalogo', { etiqueta: 'Visible en catálogo web' }),
];

export const ESQUEMA_ESTADO_CALZADO: EsquemaFormulario = [booleano('activo', { etiqueta: 'Estado' })];

// ───────────────────────── Ventas y apartados (agente 06) ─────────────────────────

export const ESQUEMA_LINEA_VENTA: EsquemaFormulario = [
  uuid('calzado_id', 'Calzado'),
  cantidad(),
  monto('precio_final', { etiqueta: 'Precio final' }),
];

export const ESQUEMA_VENTA: EsquemaFormulario = [
  uuid('cliente_id', 'Cliente', false),
  metodoPago(),
  arreglo('detalles', {
    etiqueta: 'Productos',
    ...LIMITES.lineasVenta,
    elementos: ESQUEMA_LINEA_VENTA,
    mensajes: { minimo: 'La venta debe tener al menos un producto.' },
  }),
  operacionOfflineUuid(),
];

export const ESQUEMA_DEVOLUCION: EsquemaFormulario = [motivo('motivo', 'Motivo de la devolución')];

export const ESQUEMA_APARTADO: EsquemaFormulario = [
  uuid('cliente_id', 'Cliente'),
  uuid('calzado_id', 'Calzado'),
  monto('anticipo', { etiqueta: 'Anticipo' }),
  metodoPago(),
  texto('fecha_limite', {
    etiqueta: 'Fecha límite',
    obligatorio: false,
    formato: (valor) => typeof valor === 'string' && esFechaIsoValida(valor),
    mensajes: { formato: 'La fecha límite debe tener formato AAAA-MM-DD.' },
  }),
  operacionOfflineUuid(),
];

export const ESQUEMA_ABONO: EsquemaFormulario = [
  monto('monto', { etiqueta: 'Monto del abono' }),
  metodoPago(),
  operacionOfflineUuid(),
];

export const ESQUEMA_CANCELACION_APARTADO: EsquemaFormulario = [motivo('motivo', 'Motivo de la cancelación')];

export const ESQUEMA_OPERACION_OFFLINE: EsquemaFormulario = [
  uuid('operacion_offline_uuid', 'Identificador de operación offline'),
  opcion('tipo', TIPOS_OPERACION_OFFLINE, { etiqueta: 'Tipo de operación' }),
  objeto('payload', { etiqueta: 'Datos de la operación' }),
  texto('capturada_en', {
    etiqueta: 'Fecha de captura',
    formato: (valor) => typeof valor === 'string' && esFechaIsoValida(valor),
    mensajes: { formato: 'La fecha de captura debe ser ISO 8601.' },
  }),
];

export const ESQUEMA_LOTE_SINCRONIZACION: EsquemaFormulario = [
  arreglo('operaciones', {
    etiqueta: 'Operaciones',
    ...LIMITES.operacionesLote,
    elementos: ESQUEMA_OPERACION_OFFLINE,
  }),
];

// ───────────────────────── Logística (agente 07) ─────────────────────────

export const ESQUEMA_MOVIMIENTO_ALMACEN: EsquemaFormulario = [
  opcion('tipo', TIPOS_MOVIMIENTO, { etiqueta: 'Tipo de movimiento' }),
  uuid('calzado_id', 'Calzado'),
  uuid('calzado_destino_id', 'Calzado destino (nueva talla)', false),
  cantidad(),
  motivo('motivo', 'Motivo'),
  operacionOfflineUuid(),
];

export const ESQUEMA_SOLICITUD_TRASPASO: EsquemaFormulario = [
  uuid('sucursal_origen_id', 'Sucursal origen'),
  uuid('sucursal_destino_id', 'Sucursal destino'),
  uuid('calzado_id', 'Calzado'),
  cantidad(),
];

export const ESQUEMA_RECHAZO_TRASPASO: EsquemaFormulario = [motivo('motivo_rechazo', 'Motivo del rechazo')];

// ───────────────────────── Caja (agente 08) y API pública (agente 09) ─────────────────────────

export const ESQUEMA_CONSULTA_CORTE: EsquemaFormulario = [
  texto('fecha', {
    etiqueta: 'Fecha del corte',
    obligatorio: false,
    formato: PATRON_FECHA_CALENDARIO,
    mensajes: { formato: 'La fecha debe tener formato AAAA-MM-DD.' },
  }),
];

export const ESQUEMA_CONSULTA_APARTADO_PUBLICA: EsquemaFormulario = [
  texto('folio', {
    etiqueta: 'Folio',
    formato: (valor) => typeof valor === 'string' && FORMATOS.folio.test(valor.trim().toUpperCase()),
    mensajes: { formato: 'El folio no tiene un formato válido (p. ej. A-CEN-20261210-0001).' },
  }),
  telefono(),
];
