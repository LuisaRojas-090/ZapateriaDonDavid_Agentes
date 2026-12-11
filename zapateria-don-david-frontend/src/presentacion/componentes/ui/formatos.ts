/**
 * Helpers visuales estandarizados: moneda mexicana, números, fechas locales y estados operativos.
 * Toda pantalla debe mostrar montos y fechas con estas funciones (nunca formatear a mano).
 */
import type { TonoUi } from './utilidades';

const moneda = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', minimumFractionDigits: 2 });
const numero = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 2 });
const porcentaje = new Intl.NumberFormat('es-MX', { style: 'percent', maximumFractionDigits: 1 });

const dosDigitos = (n: number) => String(n).padStart(2, '0');

function aFecha(valor: Date | string | number | null | undefined): Date | null {
  if (valor === null || valor === undefined || valor === '') return null;
  // Fechas cortas `AAAA-MM-DD` se interpretan en hora local (no UTC).
  if (typeof valor === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(valor)) {
    const [a, m, d] = valor.split('-').map(Number);
    return new Date(a, m - 1, d);
  }
  const fecha = valor instanceof Date ? valor : new Date(valor);
  return Number.isNaN(fecha.getTime()) ? null : fecha;
}

/** `$1,234.50 MXN`. Con `conCodigo: false` → `$1,234.50`. */
export function formatearMoneda(valor: number | null | undefined, opciones: { conCodigo?: boolean } = {}): string {
  if (valor === null || valor === undefined || Number.isNaN(valor)) return '—';
  const texto = moneda.format(valor);
  return opciones.conCodigo === false ? texto : `${texto} MXN`;
}

/** `1,234.5` */
export function formatearNumero(valor: number | null | undefined): string {
  if (valor === null || valor === undefined || Number.isNaN(valor)) return '—';
  return numero.format(valor);
}

/** Recibe una fracción (0.25 → `25 %`). */
export function formatearPorcentaje(fraccion: number | null | undefined): string {
  if (fraccion === null || fraccion === undefined || Number.isNaN(fraccion)) return '—';
  return porcentaje.format(fraccion);
}

/** `dd/mm/aaaa` */
export function formatearFecha(valor: Date | string | number | null | undefined): string {
  const f = aFecha(valor);
  if (!f) return '—';
  return `${dosDigitos(f.getDate())}/${dosDigitos(f.getMonth() + 1)}/${f.getFullYear()}`;
}

/** `dd/mm/aaaa HH:mm` (24 h, hora local). */
export function formatearFechaHora(valor: Date | string | number | null | undefined): string {
  const f = aFecha(valor);
  if (!f) return '—';
  return `${formatearFecha(f)} ${dosDigitos(f.getHours())}:${dosDigitos(f.getMinutes())}`;
}

/** Talla de calzado con medio número (`25`, `25.5`). */
export function formatearTalla(talla: number | null | undefined): string {
  if (talla === null || talla === undefined) return '—';
  return Number.isInteger(talla) ? String(talla) : talla.toFixed(1);
}

export interface PresentacionEstado {
  etiqueta: string;
  tono: TonoUi;
  icono: string;
}

/**
 * Estados operativos del sistema (apartados, traspasos, devoluciones, inventario, empleados).
 * Las claves se comparan en mayúsculas, así que `pendiente` y `PENDIENTE` son equivalentes.
 */
const ESTADOS: Record<string, PresentacionEstado> = {
  DISPONIBLE: { etiqueta: 'Disponible', tono: 'exito', icono: 'check_circle' },
  STOCK_BAJO: { etiqueta: 'Stock bajo', tono: 'advertencia', icono: 'warning' },
  AGOTADO: { etiqueta: 'Agotado', tono: 'error', icono: 'block' },
  PENDIENTE: { etiqueta: 'Pendiente', tono: 'advertencia', icono: 'schedule' },
  AUTORIZADO: { etiqueta: 'Autorizado', tono: 'exito', icono: 'verified' },
  AUTORIZADA: { etiqueta: 'Autorizada', tono: 'exito', icono: 'verified' },
  RECHAZADO: { etiqueta: 'Rechazado', tono: 'error', icono: 'cancel' },
  RECHAZADA: { etiqueta: 'Rechazada', tono: 'error', icono: 'cancel' },
  PRECIO_FIJO: { etiqueta: 'Precio fijo', tono: 'primario', icono: 'lock' },
  OFERTA: { etiqueta: 'Oferta', tono: 'acento', icono: 'sell' },
  VIGENTE: { etiqueta: 'Vigente', tono: 'info', icono: 'event_available' },
  POR_VENCER: { etiqueta: 'Por vencer', tono: 'advertencia', icono: 'alarm' },
  VENCIDO: { etiqueta: 'Vencido', tono: 'error', icono: 'event_busy' },
  LIQUIDADO: { etiqueta: 'Liquidado', tono: 'exito', icono: 'task_alt' },
  CANCELADO: { etiqueta: 'Cancelado', tono: 'neutro', icono: 'do_not_disturb_on' },
  CANCELADA: { etiqueta: 'Cancelada', tono: 'neutro', icono: 'do_not_disturb_on' },
  EN_TRANSITO: { etiqueta: 'En tránsito', tono: 'info', icono: 'local_shipping' },
  RECIBIDO: { etiqueta: 'Recibido', tono: 'exito', icono: 'inventory' },
  ACTIVO: { etiqueta: 'Activo', tono: 'exito', icono: 'check_circle' },
  ACTIVA: { etiqueta: 'Activa', tono: 'exito', icono: 'check_circle' },
  INACTIVO: { etiqueta: 'Inactivo', tono: 'neutro', icono: 'pause_circle' },
  INACTIVA: { etiqueta: 'Inactiva', tono: 'neutro', icono: 'pause_circle' },
  SUSPENDIDO: { etiqueta: 'Suspendido', tono: 'error', icono: 'person_off' },
  ABIERTO: { etiqueta: 'Abierto', tono: 'info', icono: 'lock_open' },
  CERRADO: { etiqueta: 'Cerrado', tono: 'neutro', icono: 'lock' },
  SINCRONIZADO: { etiqueta: 'Sincronizado', tono: 'exito', icono: 'cloud_done' },
  PENDIENTE_SINCRONIZACION: { etiqueta: 'Por sincronizar', tono: 'advertencia', icono: 'cloud_upload' },
  VISIBLE: { etiqueta: 'Visible', tono: 'exito', icono: 'visibility' },
  OCULTO: { etiqueta: 'Oculto', tono: 'neutro', icono: 'visibility_off' },
};

/** Etiqueta, tono e icono de un estado operativo. Estados desconocidos se muestran en tono neutro. */
export function presentarEstado(estado: string | null | undefined): PresentacionEstado {
  if (!estado) return { etiqueta: '—', tono: 'neutro', icono: 'help' };
  const clave = estado.trim().toUpperCase().replace(/[\s-]+/g, '_');
  const conocido = ESTADOS[clave];
  if (conocido) return conocido;
  const legible = estado.replace(/_/g, ' ').toLowerCase();
  return { etiqueta: legible.charAt(0).toUpperCase() + legible.slice(1), tono: 'neutro', icono: 'info' };
}
