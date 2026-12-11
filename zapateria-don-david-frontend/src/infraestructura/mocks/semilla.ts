import {
  calcularAnticipoMinimo,
  calcularFechaLimite,
  calcularRenglon,
  calcularSaldoRestante,
  calcularTotalesVenta,
  formatearFolio,
  hoy,
  normalizarCalzado,
  aFechaCorta,
  type AbonoApartado,
  type Apartado,
  type Calzado,
  type Cliente,
  type CorteCaja,
  type Devolucion,
  type Empleado,
  type ExistenciaSucursal,
  type FormaPago,
  type HistorialPrecio,
  type MovimientoAlmacen,
  type RolUsuario,
  type Sucursal,
  type Traspaso,
  type Venta,
} from '@/dominio';
import type { BaseDatosMock } from './baseDatosMock';

/**
 * Datos de prueba realistas: 4 sucursales, usuarios para los 4 roles, catálogo de calzado
 * con existencias por tienda, ventas de los últimos 21 días, apartados y traspasos pendientes.
 * Los nombres de personas son ficticios.
 */

/** Contraseña de todos los usuarios de prueba (cumple SUP-06). */
export const CONTRASENA_PRUEBA = 'DonDavid2026';

/** Código de recuperación fijo en modo mock (F03). */
export const CODIGO_RECUPERACION_PRUEBA = '123456';

const DIA = 86_400_000;

/** Instante de hace `dias` días a la hora indicada (hora local). */
function haceDias(dias: number, hora = 12, minuto = 0): string {
  const d = new Date(Date.now() - dias * DIA);
  d.setHours(hora, minuto, 0, 0);
  return d.toISOString();
}

// ---------------------------------------------------------------------------
// Sucursales
// ---------------------------------------------------------------------------

const SUCURSALES: Sucursal[] = [
  {
    id: 'suc-centro',
    nombre: 'Sucursal Centro',
    domicilio: 'Calle Hidalgo 12, Zona Centro, Dolores Hidalgo C.I.N., Gto.',
    telefono: '4181820101',
    whatsapp: '4181820101',
    horario_atencion: 'Lun–Sáb 10:00–20:00, Dom 10:00–15:00',
    porcentaje_maximo_rebaja: 10,
    activa: true,
    creado_en: haceDias(400),
  },
  {
    id: 'suc-mercado',
    nombre: 'Sucursal Mercado',
    domicilio: 'Av. Guanajuato 45, Col. Mercado Hidalgo, Dolores Hidalgo C.I.N., Gto.',
    telefono: '4181820202',
    whatsapp: '4181820202',
    horario_atencion: 'Lun–Dom 09:00–19:00',
    porcentaje_maximo_rebaja: 15,
    activa: true,
    creado_en: haceDias(380),
  },
  {
    id: 'suc-sanmiguel',
    nombre: 'Sucursal San Miguel',
    domicilio: 'Calle Insurgentes 88, Centro, San Miguel de Allende, Gto.',
    telefono: '4151520303',
    whatsapp: '4151520303',
    horario_atencion: 'Lun–Sáb 10:00–21:00, Dom 11:00–18:00',
    porcentaje_maximo_rebaja: 10,
    activa: true,
    creado_en: haceDias(300),
  },
  {
    id: 'suc-norte',
    nombre: 'Sucursal Norte',
    domicilio: 'Blvd. Dolores–San Luis 210, Col. Los Reyes, Dolores Hidalgo C.I.N., Gto.',
    telefono: '4181820404',
    whatsapp: '4181820404',
    horario_atencion: 'Lun–Sáb 10:00–19:00',
    porcentaje_maximo_rebaja: 5,
    activa: true,
    creado_en: haceDias(200),
  },
];

// ---------------------------------------------------------------------------
// Empleados (usuario = parte del correo antes de @)
// ---------------------------------------------------------------------------

function empleado(id: string, nombre: string, correo: string, telefono: string, rol: RolUsuario, sucursal: string | null, activo = true): Empleado {
  return { id, nombre_completo: nombre, correo, telefono, rol, sucursal_id: sucursal, activo, creado_en: haceDias(180) };
}

const EMPLEADOS: Empleado[] = [
  empleado('emp-dueno', 'David Morales Ortiz', 'dueno@dondavid.mx', '4181110000', 'DUENO', null),
  empleado('emp-ger-centro', 'Laura Méndez Torres', 'gerente.centro@dondavid.mx', '4181110001', 'GERENTE', 'suc-centro'),
  empleado('emp-ger-mercado', 'Jorge Salinas Rivera', 'gerente.mercado@dondavid.mx', '4181110002', 'GERENTE', 'suc-mercado'),
  empleado('emp-ger-sanmiguel', 'Patricia Olvera Luna', 'gerente.sanmiguel@dondavid.mx', '4151110003', 'GERENTE', 'suc-sanmiguel'),
  empleado('emp-ger-norte', 'Ricardo Ibarra Campos', 'gerente.norte@dondavid.mx', '4181110004', 'GERENTE', 'suc-norte'),
  empleado('emp-ven-centro', 'Ana Karen Ruiz Paredes', 'vendedor.centro@dondavid.mx', '4181110011', 'VENDEDOR', 'suc-centro'),
  empleado('emp-ven-mercado', 'Luis Fernando Cruz Mejía', 'vendedor.mercado@dondavid.mx', '4181110012', 'VENDEDOR', 'suc-mercado'),
  empleado('emp-ven-sanmiguel', 'Sofía Herrera Domínguez', 'vendedor.sanmiguel@dondavid.mx', '4151110013', 'VENDEDOR', 'suc-sanmiguel'),
  empleado('emp-ven-norte', 'Miguel Ángel Rocha Vega', 'vendedor.norte@dondavid.mx', '4181110014', 'VENDEDOR', 'suc-norte'),
  empleado('emp-alm-centro', 'Héctor Juárez Pineda', 'almacen.centro@dondavid.mx', '4181110021', 'ALMACENISTA', 'suc-centro'),
  empleado('emp-alm-mercado', 'Rosa Elena Castillo Gil', 'almacen.mercado@dondavid.mx', '4181110022', 'ALMACENISTA', 'suc-mercado'),
  empleado('emp-alm-sanmiguel', 'Óscar Navarro Flores', 'almacen.sanmiguel@dondavid.mx', '4151110023', 'ALMACENISTA', 'suc-sanmiguel'),
  empleado('emp-alm-norte', 'Diana Lizbeth Arias Soto', 'almacen.norte@dondavid.mx', '4181110024', 'ALMACENISTA', 'suc-norte'),
  empleado('emp-suspendido', 'Carlos Pérez Nava', 'suspendido.centro@dondavid.mx', '4181110099', 'VENDEDOR', 'suc-centro', false),
];

const VENDEDORES_POR_SUCURSAL: Record<string, string[]> = {
  'suc-centro': ['emp-ven-centro', 'emp-ger-centro'],
  'suc-mercado': ['emp-ven-mercado', 'emp-ger-mercado'],
  'suc-sanmiguel': ['emp-ven-sanmiguel', 'emp-ger-sanmiguel'],
  'suc-norte': ['emp-ven-norte', 'emp-ger-norte'],
};

// ---------------------------------------------------------------------------
// Clientes
// ---------------------------------------------------------------------------

const CLIENTES: Cliente[] = [
  { id: 'cli-001', nombre_completo: 'Juan Pérez Ramírez', telefono: '4181234567', observaciones: 'Prefiere que le llamen por la tarde.', creado_en: haceDias(90) },
  { id: 'cli-002', nombre_completo: 'María Guadalupe Torres Silva', telefono: '4182345678', observaciones: null, creado_en: haceDias(75) },
  { id: 'cli-003', nombre_completo: 'Roberto Aguilar Méndez', telefono: '4153456789', observaciones: 'Cliente frecuente de calzado de vestir.', creado_en: haceDias(60) },
  { id: 'cli-004', nombre_completo: 'Fernanda López Cárdenas', telefono: '4184567890', observaciones: null, creado_en: haceDias(45) },
  { id: 'cli-005', nombre_completo: 'José Luis Martínez Ríos', telefono: '4185678901', observaciones: 'Compra uniformes escolares en agosto.', creado_en: haceDias(30) },
  { id: 'cli-006', nombre_completo: "Guadalupe O'Farrill Reyes", telefono: '4156789012', observaciones: null, creado_en: haceDias(12) },
];

// ---------------------------------------------------------------------------
// Catálogo de calzado (un registro por talla)
// ---------------------------------------------------------------------------

interface ModeloSemilla {
  marca: string;
  modelo: string;
  color: string;
  tallas: number[];
  costo: number;
  publico: number;
  minimo: number;
  fijo?: boolean;
  oferta?: boolean;
  visible?: boolean;
  descripcion: string;
}

const MODELOS: ModeloSemilla[] = [
  { marca: 'Flexi', modelo: '402901', color: 'Negro', tallas: [25, 26, 27, 28], costo: 520, publico: 899, minimo: 790, descripcion: 'Zapato de vestir para caballero en piel genuina, suela antiderrapante.' },
  { marca: 'Flexi', modelo: '32101', color: 'Café', tallas: [23, 24, 25, 26], costo: 480, publico: 849, minimo: 760, descripcion: 'Mocasín casual para dama en piel, plantilla acolchada.' },
  { marca: 'Andrea', modelo: '2702', color: 'Rojo', tallas: [22, 23, 24, 25], costo: 410, publico: 749, minimo: 650, oferta: true, descripcion: 'Zapatilla de tacón medio, sintético charol.' },
  { marca: 'Andrea', modelo: '2615', color: 'Nude', tallas: [22, 23, 23.5, 24], costo: 450, publico: 799, minimo: 799, fijo: true, descripcion: 'Sandalia de plataforma, temporada primavera.' },
  { marca: 'Pirma', modelo: '0501', color: 'Blanco', tallas: [24, 25, 26, 27], costo: 560, publico: 999, minimo: 880, descripcion: 'Tenis deportivo para correr, suela de hule y malla transpirable.' },
  { marca: 'Charly', modelo: '1086', color: 'Negro', tallas: [25, 26, 27, 28], costo: 600, publico: 1099, minimo: 950, descripcion: 'Tenis de entrenamiento con amortiguación.' },
  { marca: 'Quirelli', modelo: '88301', color: 'Café', tallas: [25, 26, 27, 28, 29], costo: 700, publico: 1299, minimo: 1150, descripcion: 'Bota casual para caballero en piel, suela de hule.' },
  { marca: 'Lobo Solo', modelo: '6410', color: 'Miel', tallas: [25, 26, 27, 28], costo: 650, publico: 1199, minimo: 1050, descripcion: 'Bota de trabajo con casquillo, piel nobuck.' },
  { marca: 'Coqueta', modelo: '125801', color: 'Negro', tallas: [17, 18, 19, 20, 21], costo: 300, publico: 549, minimo: 499, oferta: true, descripcion: 'Zapato escolar para niña, piel y suela resistente.' },
  { marca: 'Yuyin', modelo: '22001', color: 'Rosa', tallas: [13, 14, 15, 16], costo: 220, publico: 399, minimo: 399, fijo: true, descripcion: 'Tenis infantil con luces y cierre de velcro.' },
  { marca: 'Flexi', modelo: '101102', color: 'Azul marino', tallas: [23, 24, 25], costo: 470, publico: 829, minimo: 740, visible: false, descripcion: 'Zapato casual para dama, próxima temporada.' },
  { marca: 'Pirma', modelo: '3010', color: 'Gris', tallas: [26, 27, 28], costo: 530, publico: 949, minimo: 850, descripcion: 'Tenis urbano con plantilla de memoria.' },
];

function crearCalzados(): Calzado[] {
  const calzados: Calzado[] = [];
  let n = 1;
  for (const m of MODELOS) {
    for (const talla of m.tallas) {
      calzados.push(
        normalizarCalzado({
          id: `cal-${String(n).padStart(3, '0')}`,
          marca: m.marca,
          modelo: m.modelo,
          color: m.color,
          talla,
          costo_adquisicion: m.costo,
          precio_publico: m.publico,
          precio_minimo: m.minimo,
          precio_fijo: m.fijo ?? false,
          en_oferta: m.oferta ?? false,
          visible_catalogo: m.visible ?? true,
          imagen_url: null,
          descripcion: m.descripcion,
          activo: true,
          creado_en: haceDias(150),
        }),
      );
      n += 1;
    }
  }
  return calzados;
}

/** Existencias deterministas de 0 a 7 pares; algunas en 0 para probar "sin existencia". */
function crearExistencias(calzados: Calzado[]): ExistenciaSucursal[] {
  const existencias: ExistenciaSucursal[] = [];
  calzados.forEach((c, i) => {
    SUCURSALES.forEach((s, j) => {
      existencias.push({ id: `exi-${c.id}-${s.id}`, sucursal_id: s.id, calzado_id: c.id, cantidad: (i * 7 + j * 3 + 2) % 8, cantidad_apartada: 0 });
    });
  });
  return existencias;
}

// ---------------------------------------------------------------------------
// Ventas de los últimos 21 días (incluye hoy)
// ---------------------------------------------------------------------------

const FORMAS: FormaPago[] = ['EFECTIVO', 'EFECTIVO', 'TRANSFERENCIA', 'TARJETA_TERMINAL'];

function crearVentas(calzados: Calzado[]): Venta[] {
  const ventas: Venta[] = [];
  let folio = 1;
  for (let dia = 20; dia >= 0; dia -= 1) {
    SUCURSALES.forEach((s, j) => {
      const cuantas = (dia + j) % 3; // 0 a 2 ventas por sucursal y día
      for (let k = 0; k < cuantas; k += 1) {
        const semilla = dia * 13 + j * 5 + k * 7;
        const calzado = calzados[semilla % calzados.length];
        const cantidad = semilla % 5 === 0 ? 2 : 1;
        const rebaja = calzado.precio_fijo ? 0 : semilla % 4 === 0 ? Math.min(5, s.porcentaje_maximo_rebaja) : 0;
        const r = calcularRenglon(calzado, cantidad, rebaja);
        const totales = calcularTotalesVenta([r]);
        const forma = FORMAS[semilla % FORMAS.length];
        const id = `ven-${String(folio).padStart(4, '0')}`;
        const recibido = forma === 'EFECTIVO' ? Math.ceil(totales.total / 100) * 100 : null;
        ventas.push({
          id,
          folio: formatearFolio('V', folio),
          sucursal_id: s.id,
          vendedor_id: VENDEDORES_POR_SUCURSAL[s.id][k % 2],
          cliente_id: semilla % 3 === 0 ? CLIENTES[semilla % CLIENTES.length].id : null,
          forma_pago: forma,
          subtotal: totales.subtotal,
          descuento: totales.descuento,
          total: totales.total,
          monto_recibido: recibido,
          cambio: recibido === null ? null : Math.round((recibido - totales.total) * 100) / 100,
          estado: 'COMPLETADA',
          operacion_offline_uuid: null,
          pendiente_sincronizacion: false,
          fecha: haceDias(dia, 10 + ((k * 3 + j) % 9), (semilla * 7) % 60),
          detalles: [
            {
              id: `${id}-1`,
              venta_id: id,
              calzado_id: calzado.id,
              descripcion: r.descripcion,
              cantidad: r.cantidad,
              precio_unitario: r.precio_unitario,
              porcentaje_rebaja: r.porcentaje_rebaja,
              precio_final_unitario: r.precio_final_unitario,
              importe: r.importe,
              cantidad_devuelta: 0,
            },
          ],
        });
        folio += 1;
      }
    });
  }
  return ventas;
}

// ---------------------------------------------------------------------------
// Construcción de la base completa
// ---------------------------------------------------------------------------

export function crearBaseDatosSemilla(): BaseDatosMock {
  const calzados = crearCalzados();
  const existencias = crearExistencias(calzados);
  const ventas = crearVentas(calzados);
  const porId = (id: string) => calzados.find((c) => c.id === id)!;
  const existencia = (suc: string, cal: string) => existencias.find((e) => e.sucursal_id === suc && e.calzado_id === cal)!;

  // --- Apartados (los VIGENTE reservan 1 par) ---
  const apartados: Apartado[] = [];
  const abonos: AbonoApartado[] = [];
  const crearApartado = (
    n: number,
    cliente: string,
    sucursal: string,
    calzadoId: string,
    vendedor: string,
    diasAtras: number,
    pagos: { monto: number; forma: FormaPago; diasAtras: number }[],
    cancelado?: string,
  ) => {
    const precio = porId(calzadoId).precio_publico;
    const fechaCreacion = haceDias(diasAtras, 11);
    const totalAbonado = pagos.reduce((s, p) => s + p.monto, 0);
    const saldo = calcularSaldoRestante(precio, totalAbonado);
    const estado = cancelado ? 'CANCELADO' : saldo === 0 ? 'LIQUIDADO' : 'VIGENTE';
    const id = `apa-${String(n).padStart(3, '0')}`;
    apartados.push({
      id,
      folio: formatearFolio('A', n),
      cliente_id: cliente,
      sucursal_id: sucursal,
      calzado_id: calzadoId,
      vendedor_id: vendedor,
      precio_total: precio,
      anticipo_minimo: calcularAnticipoMinimo(precio),
      total_abonado: totalAbonado,
      saldo_restante: saldo,
      estado,
      fecha_creacion: fechaCreacion,
      fecha_limite: calcularFechaLimite(fechaCreacion),
      fecha_liquidacion: estado === 'LIQUIDADO' ? haceDias(pagos[pagos.length - 1].diasAtras, 16) : null,
      fecha_cancelacion: cancelado ? haceDias(1, 13) : null,
      motivo_cancelacion: cancelado ?? null,
      operacion_offline_uuid: null,
      pendiente_sincronizacion: false,
    });
    pagos.forEach((p, i) =>
      abonos.push({
        id: `abo-${id}-${i + 1}`,
        apartado_id: id,
        sucursal_id: sucursal,
        usuario_id: vendedor,
        monto: p.monto,
        forma_pago: p.forma,
        es_anticipo: i === 0,
        fecha: i === 0 ? fechaCreacion : haceDias(p.diasAtras, 15),
        operacion_offline_uuid: null,
      }),
    );
    if (estado === 'VIGENTE') {
      const e = existencia(sucursal, calzadoId);
      if (e.cantidad === 0) e.cantidad = 1; // garantiza la pieza física reservada
      e.cantidad -= 1;
      e.cantidad_apartada += 1;
    }
  };

  crearApartado(1, 'cli-001', 'suc-centro', 'cal-009', 'emp-ven-centro', 10, [
    { monto: 150, forma: 'EFECTIVO', diasAtras: 10 },
    { monto: 100, forma: 'TRANSFERENCIA', diasAtras: 3 },
  ]);
  crearApartado(2, 'cli-002', 'suc-mercado', 'cal-017', 'emp-ven-mercado', 28, [{ monto: 300, forma: 'EFECTIVO', diasAtras: 28 }]);
  crearApartado(3, 'cli-003', 'suc-sanmiguel', 'cal-026', 'emp-ven-sanmiguel', 35, [{ monto: 260, forma: 'TARJETA_TERMINAL', diasAtras: 35 }]);
  crearApartado(4, 'cli-004', 'suc-centro', 'cal-005', 'emp-ven-centro', 20, [
    { monto: 200, forma: 'EFECTIVO', diasAtras: 20 },
    { monto: 649, forma: 'EFECTIVO', diasAtras: 6 },
  ]);
  crearApartado(5, 'cli-005', 'suc-norte', 'cal-036', 'emp-ven-norte', 15, [{ monto: 110, forma: 'EFECTIVO', diasAtras: 15 }], 'El cliente ya no pudo completar el pago.');
  crearApartado(6, 'cli-006', 'suc-centro', 'cal-001', 'emp-ven-centro', 0, [{ monto: 200, forma: 'EFECTIVO', diasAtras: 0 }]);

  // --- Traspasos (los PENDIENTE tienen stock suficiente en origen) ---
  const traspasos: Traspaso[] = [
    {
      id: 'tra-001',
      folio: formatearFolio('T', 1),
      sucursal_origen_id: 'suc-centro',
      sucursal_destino_id: 'suc-mercado',
      calzado_id: 'cal-002',
      cantidad: 2,
      observaciones: 'Cliente lo espera el viernes.',
      solicitante_id: 'emp-alm-mercado',
      autorizador_id: null,
      estado: 'PENDIENTE',
      motivo_rechazo: null,
      fecha_solicitud: haceDias(1, 10),
      fecha_resolucion: null,
    },
    {
      id: 'tra-002',
      folio: formatearFolio('T', 2),
      sucursal_origen_id: 'suc-sanmiguel',
      sucursal_destino_id: 'suc-norte',
      calzado_id: 'cal-025',
      cantidad: 1,
      observaciones: null,
      solicitante_id: 'emp-alm-norte',
      autorizador_id: null,
      estado: 'PENDIENTE',
      motivo_rechazo: null,
      fecha_solicitud: haceDias(0, 9),
      fecha_resolucion: null,
    },
    {
      id: 'tra-003',
      folio: formatearFolio('T', 3),
      sucursal_origen_id: 'suc-mercado',
      sucursal_destino_id: 'suc-centro',
      calzado_id: 'cal-021',
      cantidad: 1,
      observaciones: 'Reposición de talla agotada.',
      solicitante_id: 'emp-alm-centro',
      autorizador_id: 'emp-ger-mercado',
      estado: 'AUTORIZADO',
      motivo_rechazo: null,
      fecha_solicitud: haceDias(6, 10),
      fecha_resolucion: haceDias(5, 12),
    },
    {
      id: 'tra-004',
      folio: formatearFolio('T', 4),
      sucursal_origen_id: 'suc-norte',
      sucursal_destino_id: 'suc-sanmiguel',
      calzado_id: 'cal-030',
      cantidad: 3,
      observaciones: null,
      solicitante_id: 'emp-alm-sanmiguel',
      autorizador_id: 'emp-ger-norte',
      estado: 'RECHAZADO',
      motivo_rechazo: 'Stock reservado para apartado.',
      fecha_solicitud: haceDias(4, 11),
      fecha_resolucion: haceDias(4, 17),
    },
  ];
  for (const t of traspasos.filter((x) => x.estado === 'PENDIENTE')) {
    const e = existencia(t.sucursal_origen_id, t.calzado_id);
    e.cantidad = Math.max(e.cantidad, t.cantidad + 1);
  }

  // --- Movimientos de almacén ---
  const movimientos: MovimientoAlmacen[] = [
    { id: 'mov-001', tipo: 'ENTRADA', sucursal_id: 'suc-centro', calzado_id: 'cal-013', calzado_destino_id: null, cantidad: 6, motivo: 'Llegada de pedido del proveedor.', usuario_id: 'emp-alm-centro', fecha: haceDias(7, 9), operacion_offline_uuid: null, pendiente_sincronizacion: false },
    { id: 'mov-002', tipo: 'DANADO', sucursal_id: 'suc-mercado', calzado_id: 'cal-018', calzado_destino_id: null, cantidad: 1, motivo: 'Suela despegada, devuelto por proveedor.', usuario_id: 'emp-alm-mercado', fecha: haceDias(3, 13), operacion_offline_uuid: null, pendiente_sincronizacion: false },
    { id: 'mov-003', tipo: 'CAMBIO_TALLA', sucursal_id: 'suc-centro', calzado_id: 'cal-006', calzado_destino_id: 'cal-007', cantidad: 1, motivo: 'Cliente cambió la talla 24 por la 25.', usuario_id: 'emp-alm-centro', fecha: haceDias(2, 17), operacion_offline_uuid: null, pendiente_sincronizacion: false },
    { id: 'mov-004', tipo: 'MERMA', sucursal_id: 'suc-norte', calzado_id: 'cal-033', calzado_destino_id: null, cantidad: 1, motivo: 'Par extraviado en inventario físico.', usuario_id: 'emp-alm-norte', fecha: haceDias(1, 18), operacion_offline_uuid: null, pendiente_sincronizacion: false },
  ];

  // --- Bitácora de precios ---
  const historialPrecios: HistorialPrecio[] = [
    { id: 'his-001', calzado_id: 'cal-009', usuario_id: 'emp-dueno', precio_publico_anterior: 799, precio_publico_nuevo: 749, precio_minimo_anterior: 700, precio_minimo_nuevo: 650, precio_fijo_anterior: false, precio_fijo_nuevo: false, motivo: 'Promoción de temporada.', fecha: haceDias(14, 10) },
    { id: 'his-002', calzado_id: 'cal-039', usuario_id: 'emp-ger-norte', precio_publico_anterior: 379, precio_publico_nuevo: 399, precio_minimo_anterior: 350, precio_minimo_nuevo: 399, precio_fijo_anterior: false, precio_fijo_nuevo: true, motivo: 'Ajuste por nueva lista del proveedor.', fecha: haceDias(9, 16) },
  ];

  // --- Devoluciones: una autorizada (ayer) y una pendiente de autorizar ---
  const devoluciones: Devolucion[] = [];
  const ventaAyer = ventas.find((v) => v.sucursal_id === 'suc-centro' && aFechaCorta(v.fecha) === aFechaCorta(haceDias(1)));
  if (ventaAyer) {
    const d = ventaAyer.detalles[0];
    d.cantidad_devuelta = 1;
    if (d.cantidad === 1) ventaAyer.estado = 'DEVUELTA';
    devoluciones.push({
      id: 'dev-001', venta_id: ventaAyer.id, folio_venta: ventaAyer.folio, detalle_venta_id: d.id, calzado_id: d.calzado_id,
      sucursal_id: ventaAyer.sucursal_id, cantidad: 1, monto: d.precio_final_unitario, motivo: 'Talla incorrecta.',
      capturada_por_id: 'emp-ger-centro', autorizada_por_id: 'emp-ger-centro', estado: 'AUTORIZADA', motivo_rechazo: null,
      fecha: haceDias(1, 18), fecha_resolucion: haceDias(1, 18),
    });
  }
  const ventaHoy = ventas.find((v) => v.sucursal_id === 'suc-mercado' && aFechaCorta(v.fecha) === hoy());
  if (ventaHoy) {
    const d = ventaHoy.detalles[0];
    devoluciones.push({
      id: 'dev-002', venta_id: ventaHoy.id, folio_venta: ventaHoy.folio, detalle_venta_id: d.id, calzado_id: d.calzado_id,
      sucursal_id: ventaHoy.sucursal_id, cantidad: 1, monto: d.precio_final_unitario, motivo: 'Defecto de fábrica en la costura.',
      capturada_por_id: 'emp-ven-mercado', autorizada_por_id: null, estado: 'PENDIENTE', motivo_rechazo: null,
      fecha: new Date().toISOString(), fecha_resolucion: null,
    });
  }

  // --- Corte de caja de ayer en Centro (cuadrado) ---
  const cortes: CorteCaja[] = [];
  const ayer = aFechaCorta(haceDias(1));
  const ventasAyer = ventas.filter((v) => v.sucursal_id === 'suc-centro' && aFechaCorta(v.fecha) === ayer);
  const sumaForma = (f: FormaPago) => ventasAyer.filter((v) => v.forma_pago === f).reduce((s, v) => s + v.total, 0);
  const devAyer = devoluciones.filter((d) => d.estado === 'AUTORIZADA' && aFechaCorta(d.fecha) === ayer).reduce((s, d) => s + d.monto, 0);
  const efectivoEsperado = Math.round((sumaForma('EFECTIVO') - devAyer) * 100) / 100;
  cortes.push({
    id: 'cor-001', sucursal_id: 'suc-centro', usuario_id: 'emp-ger-centro', fecha_corte: ayer, numero_ventas: ventasAyer.length,
    total_efectivo: sumaForma('EFECTIVO'), total_transferencia: sumaForma('TRANSFERENCIA'), total_terminal: sumaForma('TARJETA_TERMINAL'),
    total_abonos: 0, total_devoluciones: devAyer,
    total_neto: Math.round((sumaForma('EFECTIVO') + sumaForma('TRANSFERENCIA') + sumaForma('TARJETA_TERMINAL') - devAyer) * 100) / 100,
    efectivo_esperado: efectivoEsperado, efectivo_contado: efectivoEsperado, diferencia: 0, observaciones: null, cerrado_en: haceDias(1, 20, 30),
  });

  return {
    sucursales: SUCURSALES.map((s) => ({ ...s })),
    empleados: EMPLEADOS.map((e) => ({ ...e })),
    credenciales: new Map(EMPLEADOS.map((e) => [e.id, CONTRASENA_PRUEBA])),
    clientes: CLIENTES.map((c) => ({ ...c })),
    calzados,
    existencias,
    historialPrecios,
    ventas,
    devoluciones,
    apartados,
    abonos,
    movimientos,
    traspasos,
    cortes,
    folios: { venta: ventas.length, apartado: apartados.length, traspaso: traspasos.length },
    codigosRecuperacion: new Map(),
  };
}

/** Credenciales de prueba para documentación y pantallas de desarrollo. */
export const USUARIOS_PRUEBA = EMPLEADOS.map((e) => ({
  rol: e.rol,
  correo: e.correo,
  usuario: e.correo.split('@')[0],
  sucursal_id: e.sucursal_id,
  activo: e.activo,
  contrasena: CONTRASENA_PRUEBA,
}));
