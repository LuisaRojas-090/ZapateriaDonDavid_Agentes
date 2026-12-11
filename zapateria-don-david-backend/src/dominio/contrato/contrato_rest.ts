/**
 * Contrato REST publicado: adopta SIN CAMBIOS la sección 6 del encargo de Fase 1.
 * Es la referencia ejecutable para el enrutador (agente 09) y la QA (agente 10):
 * cada ruta declarada en Express debe existir aquí con el mismo método y roles.
 */
import type { RolUsuario } from '../entidades/rol_usuario.js';

export type MetodoHttp = 'GET' | 'POST' | 'PUT' | 'PATCH';
export type AgenteResponsable = '04' | '05' | '06' | '07' | '08' | '09';

export interface Endpoint {
  metodo: MetodoHttp;
  ruta: string;
  /** `'PUBLICO'` = sin sesión. */
  roles: readonly RolUsuario[] | 'PUBLICO';
  agente: AgenteResponsable;
  /** Pantalla del frontend (agents/frontend/10-navegacion.md) o uso técnico. */
  pantalla: string;
  descripcion: string;
  /** Restricción adicional de alcance que el caso de uso debe aplicar. */
  alcance?: string;
}

const TODOS: readonly RolUsuario[] = ['DUENO', 'GERENTE', 'VENDEDOR', 'ALMACENISTA'];
const DGV: readonly RolUsuario[] = ['DUENO', 'GERENTE', 'VENDEDOR'];
const DGA: readonly RolUsuario[] = ['DUENO', 'GERENTE', 'ALMACENISTA'];
const DG: readonly RolUsuario[] = ['DUENO', 'GERENTE'];
const D: readonly RolUsuario[] = ['DUENO'];
const SU_SUCURSAL = 'GERENTE, VENDEDOR y ALMACENISTA: solo su sucursal_id.';

export const CONTRATO_REST: readonly Endpoint[] = [
  // 1–4 Público (09)
  { metodo: 'GET', ruta: '/api/publico/catalogo', roles: 'PUBLICO', agente: '09', pantalla: '/catalogo', descripcion: 'Catálogo visible con filtros sucursal_id, marca, talla, color, solo_ofertas. Sin precio_minimo ni costos.' },
  { metodo: 'GET', ruta: '/api/publico/catalogo/:id', roles: 'PUBLICO', agente: '09', pantalla: '/catalogo/producto/:id', descripcion: 'Detalle público de un calzado con disponibilidad por sucursal.' },
  { metodo: 'GET', ruta: '/api/publico/apartados/consulta', roles: 'PUBLICO', agente: '09', pantalla: '/consulta-apartado', descripcion: 'Consulta de apartado por folio y telefono (ambos obligatorios): estado, abonos, porcentaje_avance y saldo_restante.' },
  { metodo: 'GET', ruta: '/api/publico/sucursales', roles: 'PUBLICO', agente: '09', pantalla: '/sucursales-horarios', descripcion: 'Sucursales activas con domicilio, horario, teléfono y whatsapp.' },
  // 5–7 Autenticación (04) y panel (08)
  { metodo: 'POST', ruta: '/api/auth/login', roles: 'PUBLICO', agente: '04', pantalla: '/iniciar-sesion', descripcion: 'Inicio de sesión: devuelve JWT, perfil y sucursales accesibles.' },
  { metodo: 'POST', ruta: '/api/auth/recuperar', roles: 'PUBLICO', agente: '04', pantalla: '/recuperar-contrasena', descripcion: 'Solicitud de recuperación. Respuesta siempre neutral; sin envío de correo (hallazgo 7.9).' },
  { metodo: 'POST', ruta: '/api/auth/restablecer', roles: 'PUBLICO', agente: '04', pantalla: '/recuperar-contrasena', descripcion: 'Restablece la contraseña con el código entregado en persona por un Dueño o Gerente.' },
  { metodo: 'GET', ruta: '/api/dashboard/resumen', roles: TODOS, agente: '08', pantalla: '/panel-principal', descripcion: 'Indicadores tabulares del día para la sucursal activa.', alcance: SU_SUCURSAL },
  { metodo: 'GET', ruta: '/api/auth/perfil', roles: TODOS, agente: '04', pantalla: '/panel-principal', descripcion: 'Perfil del usuario autenticado.' },
  { metodo: 'POST', ruta: '/api/auth/logout', roles: TODOS, agente: '04', pantalla: '/panel-principal', descripcion: 'Revoca la sesión (jti) en el servidor.' },
  // 8 Punto de venta (05 / 06)
  { metodo: 'GET', ruta: '/api/inventario', roles: TODOS, agente: '05', pantalla: '/punto-venta, /inventario-precios', descripcion: 'Inventario con filtros sucursal_id y con_stock. Costos solo para DUENO y GERENTE.', alcance: SU_SUCURSAL },
  { metodo: 'GET', ruta: '/api/sucursales/:id/reglas-comerciales', roles: DGV, agente: '05', pantalla: '/punto-venta, /gestion-sucursales', descripcion: 'pct_max_descuento y pct_anticipo_minimo de la sucursal.', alcance: SU_SUCURSAL },
  { metodo: 'POST', ruta: '/api/ventas', roles: DGV, agente: '06', pantalla: '/punto-venta', descripcion: 'Registra una venta atómica (stock + folio). Responde 201.', alcance: SU_SUCURSAL },
  { metodo: 'GET', ruta: '/api/ventas', roles: DGV, agente: '06', pantalla: '/punto-venta', descripcion: 'Busca ventas (filtro folio) para devoluciones.', alcance: SU_SUCURSAL },
  { metodo: 'GET', ruta: '/api/ventas/:id', roles: DGV, agente: '06', pantalla: '/punto-venta', descripcion: 'Detalle de una venta con sus líneas (ticket interno no fiscal).', alcance: SU_SUCURSAL },
  { metodo: 'POST', ruta: '/api/ventas/:id/devoluciones', roles: DGV, agente: '06', pantalla: '/punto-venta', descripcion: 'Devolución total (v1) con reintegro de stock. Responde 201.', alcance: SU_SUCURSAL },
  // 9 Apartados (06) y alta rápida de clientes (05)
  { metodo: 'GET', ruta: '/api/apartados', roles: DGV, agente: '06', pantalla: '/gestion-apartados', descripcion: 'Lista de apartados por estado, cliente o folio.', alcance: SU_SUCURSAL },
  { metodo: 'GET', ruta: '/api/apartados/:id', roles: DGV, agente: '06', pantalla: '/gestion-apartados', descripcion: 'Detalle del apartado con abonos.', alcance: SU_SUCURSAL },
  { metodo: 'POST', ruta: '/api/apartados', roles: DGV, agente: '06', pantalla: '/gestion-apartados', descripcion: 'Abre un apartado (1 unidad) validando el anticipo mínimo. Responde 201.', alcance: SU_SUCURSAL },
  { metodo: 'POST', ruta: '/api/apartados/:id/abonos', roles: DGV, agente: '06', pantalla: '/gestion-apartados', descripcion: 'Registra un abono; con el saldo exacto el apartado pasa a LIQUIDADO (hallazgo 7.7). Responde 201.', alcance: SU_SUCURSAL },
  { metodo: 'PATCH', ruta: '/api/apartados/:id/cancelar', roles: DGV, agente: '06', pantalla: '/gestion-apartados', descripcion: 'Cancela un apartado VIGENTE y reintegra la unidad al stock.', alcance: SU_SUCURSAL },
  // 10 Inventario y precios (05)
  { metodo: 'GET', ruta: '/api/inventario/:id', roles: TODOS, agente: '05', pantalla: '/inventario-precios', descripcion: 'Detalle de un calzado con existencias por sucursal.' },
  { metodo: 'POST', ruta: '/api/inventario', roles: DGA, agente: '05', pantalla: '/inventario-precios', descripcion: 'Alta de calzado (SKU) con existencias iniciales. Responde 201.' },
  { metodo: 'PUT', ruta: '/api/inventario/:id', roles: DGA, agente: '05', pantalla: '/inventario-precios', descripcion: 'Edición de datos descriptivos (sin precios).' },
  { metodo: 'PATCH', ruta: '/api/inventario/:id/estado', roles: DG, agente: '05', pantalla: '/inventario-precios', descripcion: 'Baja o reactivación de un calzado.' },
  { metodo: 'PATCH', ruta: '/api/inventario/:id/visibilidad', roles: DGA, agente: '05', pantalla: '/inventario-precios', descripcion: 'Visibilidad en el catálogo web.' },
  { metodo: 'PATCH', ruta: '/api/inventario/:id/precios', roles: DG, agente: '05', pantalla: '/inventario-precios', descripcion: 'Cambio de precios con registro obligatorio en historial_precios (usuario y sucursal).' },
  { metodo: 'GET', ruta: '/api/inventario/:id/historial-precios', roles: DG, agente: '05', pantalla: '/inventario-precios', descripcion: 'Bitácora de cambios de precio.' },
  // 11–12 Logística (07)
  { metodo: 'GET', ruta: '/api/movimientos-almacen', roles: DGA, agente: '07', pantalla: '/movimientos-almacen', descripcion: 'Bitácora de movimientos.', alcance: SU_SUCURSAL },
  { metodo: 'POST', ruta: '/api/movimientos-almacen', roles: DGA, agente: '07', pantalla: '/movimientos-almacen', descripcion: 'ENTRADA, MERMA, DANADO o CAMBIO_TALLA con ajuste atómico de stock. Responde 201.', alcance: SU_SUCURSAL },
  { metodo: 'GET', ruta: '/api/traspasos', roles: DGA, agente: '07', pantalla: '/traspasos-sucursales', descripcion: 'Traspasos donde la sucursal es origen o destino.', alcance: SU_SUCURSAL },
  { metodo: 'POST', ruta: '/api/traspasos', roles: DGA, agente: '07', pantalla: '/traspasos-sucursales', descripcion: 'Solicitud de traspaso (PENDIENTE). No mueve stock. Responde 201.' },
  { metodo: 'PATCH', ruta: '/api/traspasos/:id/autorizar', roles: DG, agente: '07', pantalla: '/traspasos-sucursales', descripcion: 'Autoriza y mueve stock origen → destino de forma atómica.', alcance: 'GERENTE: solo si su sucursal es el origen.' },
  { metodo: 'PATCH', ruta: '/api/traspasos/:id/rechazar', roles: DG, agente: '07', pantalla: '/traspasos-sucursales', descripcion: 'Rechaza con motivo_rechazo obligatorio.', alcance: 'GERENTE: solo si su sucursal es el origen.' },
  // 13 Clientes (05)
  { metodo: 'GET', ruta: '/api/clientes', roles: DGV, agente: '05', pantalla: '/directorio-clientes, /gestion-apartados', descripcion: 'Directorio de clientes con búsqueda.' },
  { metodo: 'GET', ruta: '/api/clientes/:id', roles: DGV, agente: '05', pantalla: '/directorio-clientes', descripcion: 'Cliente con sus apartados, abonos y saldos.' },
  { metodo: 'POST', ruta: '/api/clientes', roles: DGV, agente: '05', pantalla: '/directorio-clientes, /gestion-apartados', descripcion: 'Alta de cliente. Responde 201.' },
  { metodo: 'PUT', ruta: '/api/clientes/:id', roles: DGV, agente: '05', pantalla: '/directorio-clientes', descripcion: 'Edición de cliente.' },
  // 14 Caja e informes (08)
  { metodo: 'GET', ruta: '/api/caja/corte', roles: DG, agente: '08', pantalla: '/caja-informes', descripcion: 'Vista previa del corte del día (America/Mexico_City).', alcance: SU_SUCURSAL },
  { metodo: 'POST', ruta: '/api/caja/corte/cerrar', roles: DG, agente: '08', pantalla: '/caja-informes', descripcion: 'Cierra el corte del día (uno por sucursal y día). Responde 201.', alcance: SU_SUCURSAL },
  { metodo: 'GET', ruta: '/api/informes/ventas-periodo', roles: DG, agente: '08', pantalla: '/caja-informes', descripcion: 'Filas tabulares de ventas por periodo (sin gráficas).', alcance: SU_SUCURSAL },
  { metodo: 'GET', ruta: '/api/informes/ventas-vendedor', roles: DG, agente: '08', pantalla: '/caja-informes', descripcion: 'Filas tabulares de ventas por vendedor.', alcance: SU_SUCURSAL },
  { metodo: 'GET', ruta: '/api/informes/ventas-producto', roles: DG, agente: '08', pantalla: '/caja-informes', descripcion: 'Filas tabulares de ventas por producto.', alcance: SU_SUCURSAL },
  { metodo: 'GET', ruta: '/api/informes/rotacion-inventario', roles: DG, agente: '08', pantalla: '/caja-informes', descripcion: 'Filas tabulares de rotación de inventario.', alcance: SU_SUCURSAL },
  // 15 Empleados (05)
  { metodo: 'GET', ruta: '/api/empleados', roles: DG, agente: '05', pantalla: '/gestion-empleados', descripcion: 'Padrón de empleados.', alcance: 'GERENTE: solo su sucursal.' },
  { metodo: 'GET', ruta: '/api/empleados/:id', roles: DG, agente: '05', pantalla: '/gestion-empleados', descripcion: 'Detalle de empleado.', alcance: 'GERENTE: solo su sucursal.' },
  { metodo: 'PUT', ruta: '/api/empleados/:id', roles: DG, agente: '05', pantalla: '/gestion-empleados', descripcion: 'Edición de empleado.', alcance: 'GERENTE: solo su sucursal.' },
  { metodo: 'PATCH', ruta: '/api/empleados/:id/estado', roles: DG, agente: '05', pantalla: '/gestion-empleados', descripcion: 'Activar o suspender (revoca sus sesiones).', alcance: 'GERENTE: solo su sucursal.' },
  // 16 Sucursales (05)
  { metodo: 'GET', ruta: '/api/sucursales', roles: DG, agente: '05', pantalla: '/gestion-sucursales, /registro-personal', descripcion: 'Lista de sucursales (selector del registro de personal).', alcance: 'GERENTE: solo su sucursal (hallazgo 7.11).' },
  { metodo: 'GET', ruta: '/api/sucursales/:id', roles: DG, agente: '05', pantalla: '/gestion-sucursales', descripcion: 'Detalle de sucursal.', alcance: 'GERENTE: solo su sucursal.' },
  { metodo: 'POST', ruta: '/api/sucursales', roles: D, agente: '05', pantalla: '/gestion-sucursales', descripcion: 'Alta de sucursal con su configuración comercial provisional. Responde 201.' },
  { metodo: 'PUT', ruta: '/api/sucursales/:id', roles: D, agente: '05', pantalla: '/gestion-sucursales', descripcion: 'Edición de sucursal.' },
  { metodo: 'PUT', ruta: '/api/sucursales/:id/reglas-comerciales', roles: DG, agente: '05', pantalla: '/gestion-sucursales', descripcion: 'Actualiza pct_max_descuento y pct_anticipo_minimo.', alcance: 'GERENTE: solo su sucursal.' },
  // 17 Registro de personal (04)
  { metodo: 'POST', ruta: '/api/auth/registro', roles: D, agente: '04', pantalla: '/registro-personal', descripcion: 'Alta de empleado con contraseña cifrada (bcrypt). Responde 201.' },
  // Técnicos
  { metodo: 'POST', ruta: '/api/sincronizacion/lote', roles: TODOS, agente: '06', pantalla: 'Cola offline del frontend', descripcion: 'Lote de operaciones offline, idempotente por operacion_offline_uuid.', alcance: 'Cada operación exige el rol de su endpoint en línea (ROLES_POR_OPERACION_OFFLINE).' },
  { metodo: 'GET', ruta: '/api/salud', roles: 'PUBLICO', agente: '09', pantalla: 'Monitoreo', descripcion: 'Estado del servicio y de la conexión a PostgreSQL.' },
];

/**
 * Endpoints de integración con el frontend (docs/CONTRATOS.md §8 del frontend). Exponen los
 * mismos casos de uso que `CONTRATO_REST` con las rutas y la forma de datos que esperan sus
 * repositorios HTTP; los listados devuelven la lista completa en `datos` (sin paginar).
 */
export const CONTRATO_REST_FRONTEND: readonly Endpoint[] = [
  { metodo: 'GET', ruta: '/api/calzado', roles: TODOS, agente: '05', pantalla: '/inventario-precios, /punto-venta', descripcion: 'Catálogo maestro (busqueda, marca, color, talla, con_existencia_en, incluir_inactivos). Costos solo para DUENO y GERENTE.', alcance: SU_SUCURSAL },
  { metodo: 'GET', ruta: '/api/calzado/clave', roles: TODOS, agente: '05', pantalla: '/inventario-precios', descripcion: 'Calzado por marca + modelo + color + talla; 404 si no existe.' },
  { metodo: 'GET', ruta: '/api/calzado/:id', roles: TODOS, agente: '05', pantalla: '/inventario-precios', descripcion: 'Detalle de un calzado. Costos solo para DUENO y GERENTE.' },
  { metodo: 'POST', ruta: '/api/calzado', roles: DGA, agente: '05', pantalla: '/inventario-precios', descripcion: 'Alta de calzado. Responde 201.' },
  { metodo: 'PATCH', ruta: '/api/calzado/:id', roles: DGA, agente: '05', pantalla: '/inventario-precios', descripcion: 'Cambios parciales: datos descriptivos, activo y (solo DUENO/GERENTE) costo u oferta con bitácora.' },
  { metodo: 'POST', ruta: '/api/calzado/:id/precios', roles: DG, agente: '05', pantalla: '/inventario-precios', descripcion: 'Cambio de precios auditado; responde { calzado, historial }.' },
  { metodo: 'GET', ruta: '/api/historial-precios', roles: DG, agente: '05', pantalla: '/inventario-precios', descripcion: 'Bitácora de precios de ?calzado_id= (obligatorio), con desde/hasta opcionales.' },
  { metodo: 'GET', ruta: '/api/existencias', roles: TODOS, agente: '05', pantalla: '/punto-venta, /traspasos-sucursales', descripcion: 'Existencias por sucursal con cantidad (disponible) y cantidad_apartada (apartados VIGENTES).' },
  { metodo: 'GET', ruta: '/api/existencias/:sucursal_id/:calzado_id', roles: TODOS, agente: '05', pantalla: '/punto-venta', descripcion: 'Existencia de un calzado en una sucursal; 404 si no hay registro.' },
  { metodo: 'PATCH', ruta: '/api/sucursales/:id', roles: D, agente: '05', pantalla: '/gestion-sucursales', descripcion: 'Edición parcial de sucursal.' },
  { metodo: 'POST', ruta: '/api/empleados', roles: D, agente: '04', pantalla: '/gestion-empleados', descripcion: 'Alta de empleado (mismo caso de uso que /api/auth/registro). Responde 201.' },
  { metodo: 'GET', ruta: '/api/empleados/existe-correo', roles: DG, agente: '05', pantalla: '/gestion-empleados', descripcion: 'Comprueba si un correo ya está registrado (excluir_id opcional).' },
  { metodo: 'PATCH', ruta: '/api/empleados/:id', roles: DG, agente: '05', pantalla: '/gestion-empleados', descripcion: 'Edición parcial de empleado y/o activo.', alcance: 'GERENTE: solo su sucursal.' },
  { metodo: 'GET', ruta: '/api/clientes/telefono/:telefono', roles: DGV, agente: '05', pantalla: '/punto-venta, /gestion-apartados', descripcion: 'Cliente por teléfono; 404 si no existe.' },
  { metodo: 'PATCH', ruta: '/api/clientes/:id', roles: DGV, agente: '05', pantalla: '/gestion-clientes', descripcion: 'Edición parcial de cliente.' },
  { metodo: 'GET', ruta: '/api/ventas/folio/:folio', roles: DGV, agente: '06', pantalla: '/punto-venta', descripcion: 'Venta por folio; 404 si no existe.', alcance: SU_SUCURSAL },
  { metodo: 'GET', ruta: '/api/devoluciones', roles: DGV, agente: '06', pantalla: '/caja-informes', descripcion: 'Ventas devueltas como devoluciones AUTORIZADAS (una por renglón).', alcance: SU_SUCURSAL },
  { metodo: 'GET', ruta: '/api/devoluciones/:id', roles: DGV, agente: '06', pantalla: '/punto-venta', descripcion: 'Detalle de una devolución.', alcance: SU_SUCURSAL },
  { metodo: 'POST', ruta: '/api/devoluciones', roles: DGV, agente: '06', pantalla: '/punto-venta', descripcion: 'Devolución TOTAL de un ticket por folio. Responde 201.', alcance: SU_SUCURSAL },
  { metodo: 'PATCH', ruta: '/api/devoluciones/:id/resolucion', roles: DGV, agente: '06', pantalla: '/punto-venta', descripcion: 'Siempre 409: las devoluciones se aplican al registrarse.' },
  { metodo: 'GET', ruta: '/api/apartados/folio/:folio', roles: DGV, agente: '06', pantalla: '/gestion-apartados', descripcion: 'Apartado por folio; 404 si no existe.', alcance: SU_SUCURSAL },
  { metodo: 'POST', ruta: '/api/apartados/:id/cancelacion', roles: DGV, agente: '06', pantalla: '/gestion-apartados', descripcion: 'Igual que PATCH /cancelar.', alcance: SU_SUCURSAL },
  { metodo: 'GET', ruta: '/api/abonos', roles: DGV, agente: '06', pantalla: '/gestion-apartados, /caja-informes', descripcion: 'Abonos (anticipos incluidos) por apartado_id, sucursal_id y periodo.', alcance: SU_SUCURSAL },
  { metodo: 'GET', ruta: '/api/traspasos/:id', roles: DGA, agente: '07', pantalla: '/traspasos-sucursales', descripcion: 'Detalle de traspaso.', alcance: 'Fuera del DUENO: solo si participa su sucursal.' },
  { metodo: 'PATCH', ruta: '/api/traspasos/:id/resolucion', roles: DG, agente: '07', pantalla: '/traspasos-sucursales', descripcion: 'decision AUTORIZADO o RECHAZADO (equivale a /autorizar o /rechazar).' },
  { metodo: 'GET', ruta: '/api/cortes-caja', roles: DG, agente: '08', pantalla: '/caja-informes', descripcion: 'Cortes cerrados en desde/hasta (máx. 92 días).', alcance: SU_SUCURSAL },
  { metodo: 'GET', ruta: '/api/cortes-caja/:sucursal_id/:fecha', roles: DG, agente: '08', pantalla: '/caja-informes', descripcion: 'Corte cerrado de un día; 404 si sigue abierto.', alcance: SU_SUCURSAL },
  { metodo: 'POST', ruta: '/api/cortes-caja', roles: DG, agente: '08', pantalla: '/caja-informes', descripcion: 'Cierra el corte de una sucursal y día. Responde 201.', alcance: SU_SUCURSAL },
  { metodo: 'GET', ruta: '/api/informes', roles: DG, agente: '08', pantalla: '/caja-informes', descripcion: 'Informe tabular por tipo_informe (columnas, filas, totales).', alcance: SU_SUCURSAL },
  { metodo: 'GET', ruta: '/api/publico/catalogo/opciones', roles: 'PUBLICO', agente: '09', pantalla: '/catalogo', descripcion: 'Marcas, colores y tallas del catálogo visible.' },
  { metodo: 'GET', ruta: '/api/publico/apartados', roles: 'PUBLICO', agente: '09', pantalla: '/consulta-apartado', descripcion: 'Igual que /api/publico/apartados/consulta.' },
];
