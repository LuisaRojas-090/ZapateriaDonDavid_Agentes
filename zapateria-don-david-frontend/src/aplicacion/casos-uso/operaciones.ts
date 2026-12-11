import {
  ESQUEMA_ABONO,
  ESQUEMA_APARTADO,
  ESQUEMA_CANCELACION_APARTADO,
  ESQUEMA_COBRO_VENTA,
  ESQUEMA_DEVOLUCION,
  ESQUEMA_RENGLON_VENTA,
  ErrorPermisos,
  ErrorValidacion,
  FORMAS_PAGO,
  calcularAnticipoMinimo,
  calcularCambio,
  calcularFechaLimite,
  calcularRenglon,
  calcularSaldoRestante,
  calcularTotalesVenta,
  cantidadDevolvible,
  entero,
  estadoSegunSaldo,
  exigirAccesoSucursal,
  exigirPermiso,
  generarUuid,
  moneda,
  numero,
  porcentajeRebajaMaximo,
  puedeOperarSucursal,
  redondearMoneda,
  sanitizarCalzado,
  sucursalDeConsulta,
  tienePermiso,
  unoDeEstricto,
  validarFormulario,
  type AbonoApartado,
  type Apartado,
  type CalculoRenglon,
  type Calzado,
  type Cliente,
  type Devolucion,
  type Empleado,
  type FiltroApartados,
  type FiltroDevoluciones,
  type FiltroVentas,
  type Id,
  type NuevaVenta,
  type NuevoAbono,
  type NuevoApartado,
  type Repositorios,
  type ResultadoOperacion,
  type ResultadoValidacion,
  type Sucursal,
  type TotalesVenta,
  type ValoresAbono,
  type ValoresApartado,
  type ValoresCancelacionApartado,
  type ValoresCobroVenta,
  type ValoresDevolucion,
  type ValoresRenglonVenta,
  type Venta,
} from '@/dominio';
import { ejecutarConRespaldoOffline, errorEnCampo, exigirValido, obtenerOFallar, prefijarErrores, textoOpcional } from '../comun';

const folioProvisional = (uuid: string) => `OFF-${uuid.slice(0, 8).toUpperCase()}`;

async function sucursalOperable(repos: Pick<Repositorios, 'sucursales'>, actor: Empleado, sucursalId: Id): Promise<Sucursal> {
  exigirAccesoSucursal(actor, sucursalId);
  const sucursal = await obtenerOFallar(repos.sucursales.obtenerPorId(sucursalId), 'la sucursal');
  if (!sucursal.activa) throw new ErrorValidacion('La sucursal está inactiva y no puede operar.');
  return sucursal;
}

// ===========================================================================
// Ventas en mostrador (módulo 8 · F11)
// ===========================================================================

type DepsVentas = Pick<Repositorios, 'ventas' | 'calzado' | 'sucursales' | 'clientes' | 'sincronizacion'>;

export interface EntradaVenta {
  sucursal_id: Id;
  renglones: ValoresRenglonVenta[];
  cobro: ValoresCobroVenta;
}

export interface RenglonCotizado extends CalculoRenglon {
  calzado_id: Id;
  calzado: Calzado;
  /** Pares disponibles para este renglón (descontando renglones anteriores del mismo artículo). */
  existencia: number;
  /** Rebaja máxima permitida para este artículo en la sucursal. */
  tope_rebaja: number;
}

export interface CotizacionVenta {
  renglones: RenglonCotizado[];
  totales: TotalesVenta;
  cambio: number | null;
  validacion: ResultadoValidacion;
}

/**
 * Calcula el carrito en vivo (importes, topes de rebaja, existencias, cambio) y su validación
 * completa sin registrar nada. El punto de venta lo usa en cada cambio del carrito.
 */
export class CotizarVenta {
  constructor(private readonly repos: DepsVentas) {}

  async ejecutar(actor: Empleado, entrada: EntradaVenta): Promise<CotizacionVenta> {
    exigirPermiso(actor, 'ventas.registrar');
    const sucursal = await sucursalOperable(this.repos, actor, entrada.sucursal_id);
    const errores: Record<string, string> = {};
    const renglones: RenglonCotizado[] = [];
    const usados = new Map<Id, number>();

    for (const [i, r] of entrada.renglones.entries()) {
      const calzado = r.calzado_id ? await this.repos.calzado.obtenerPorId(r.calzado_id) : null;
      if (r.calzado_id && (!calzado || !calzado.activo)) {
        errores[`renglones.${i}.calzado_id`] = 'El producto no existe o fue dado de baja.';
        continue;
      }
      const base = calzado ? ((await this.repos.calzado.obtenerExistencia(sucursal.id, calzado.id))?.cantidad ?? 0) : null;
      const yaUsado = calzado ? (usados.get(calzado.id) ?? 0) : 0;
      const existencia = base === null ? null : Math.max(0, base - yaUsado);
      const resultado = validarFormulario(ESQUEMA_RENGLON_VENTA, r, {
        existencia,
        calzado,
        porcentaje_maximo_sucursal: sucursal.porcentaje_maximo_rebaja,
      });
      Object.assign(errores, prefijarErrores(`renglones.${i}`, resultado.errores));

      const cantidad = entero(r.cantidad);
      if (calzado && cantidad > 0) {
        usados.set(calzado.id, yaUsado + cantidad);
        renglones.push({
          ...calcularRenglon(calzado, cantidad, numero(r.porcentaje_rebaja)),
          calzado_id: calzado.id,
          calzado: sanitizarCalzado(calzado, actor.rol),
          existencia: existencia ?? 0,
          tope_rebaja: porcentajeRebajaMaximo(calzado, sucursal.porcentaje_maximo_rebaja),
        });
      }
    }

    const totales = calcularTotalesVenta(renglones);
    const cobro = validarFormulario(ESQUEMA_COBRO_VENTA, entrada.cobro, { total: totales.total, renglones: entrada.renglones.length });
    Object.assign(errores, cobro.errores);
    if (entrada.cobro.cliente_id && !(await this.repos.clientes.obtenerPorId(entrada.cobro.cliente_id))) {
      errores.cliente_id = 'El cliente seleccionado no existe.';
    }
    const efectivo = entrada.cobro.forma_pago === 'EFECTIVO';
    const recibido = numero(entrada.cobro.monto_recibido, NaN);
    return {
      renglones,
      totales,
      cambio: efectivo && Number.isFinite(recibido) ? calcularCambio(totales.total, recibido) : null,
      validacion: { esValido: Object.keys(errores).length === 0, errores },
    };
  }
}

/**
 * Registra la venta: descuenta stock, genera folio y comprobante interno (sin CFDI).
 * Sin conexión, la guarda en la cola local con `operacion_offline_uuid`.
 */
export class RegistrarVenta {
  private readonly cotizar: CotizarVenta;

  constructor(private readonly repos: DepsVentas) {
    this.cotizar = new CotizarVenta(repos);
  }

  async ejecutar(actor: Empleado, entrada: EntradaVenta): Promise<ResultadoOperacion<Venta>> {
    const cotizacion = await this.cotizar.ejecutar(actor, entrada);
    if (!cotizacion.validacion.esValido) {
      throw new ErrorValidacion('Revisa el carrito y los datos de cobro.', cotizacion.validacion.errores);
    }
    const formaPago = unoDeEstricto(entrada.cobro.forma_pago, FORMAS_PAGO, 'forma_pago');
    const nueva: NuevaVenta = {
      operacion_offline_uuid: generarUuid(),
      sucursal_id: entrada.sucursal_id,
      vendedor_id: actor.id,
      cliente_id: textoOpcional(entrada.cobro.cliente_id),
      forma_pago: formaPago,
      monto_recibido: formaPago === 'EFECTIVO' ? moneda(entrada.cobro.monto_recibido) : null,
      renglones: entrada.renglones.map((r) => ({
        calzado_id: r.calzado_id,
        cantidad: entero(r.cantidad),
        porcentaje_rebaja: numero(r.porcentaje_rebaja),
      })),
      fecha: new Date().toISOString(),
    };

    const provisional = (): Venta => {
      const id = nueva.operacion_offline_uuid;
      return {
        id,
        folio: folioProvisional(id),
        sucursal_id: nueva.sucursal_id,
        vendedor_id: nueva.vendedor_id,
        cliente_id: nueva.cliente_id,
        forma_pago: nueva.forma_pago,
        subtotal: cotizacion.totales.subtotal,
        descuento: cotizacion.totales.descuento,
        total: cotizacion.totales.total,
        monto_recibido: nueva.monto_recibido,
        cambio: cotizacion.cambio,
        estado: 'COMPLETADA',
        operacion_offline_uuid: id,
        pendiente_sincronizacion: true,
        fecha: nueva.fecha,
        detalles: cotizacion.renglones.map((r, i) => ({
          id: `${id}-${i + 1}`,
          venta_id: id,
          calzado_id: r.calzado_id,
          descripcion: r.descripcion,
          cantidad: r.cantidad,
          precio_unitario: r.precio_unitario,
          porcentaje_rebaja: r.porcentaje_rebaja,
          precio_final_unitario: r.precio_final_unitario,
          importe: r.importe,
          cantidad_devuelta: 0,
        })),
      };
    };

    return ejecutarConRespaldoOffline(
      this.repos.sincronizacion,
      { tipo: 'VENTA', carga: nueva },
      nueva.sucursal_id,
      () => this.repos.ventas.registrar(nueva),
      provisional,
    );
  }
}

export class ListarVentas {
  constructor(private readonly repos: DepsVentas) {}

  ejecutar(actor: Empleado, filtro: FiltroVentas = {}): Promise<Venta[]> {
    exigirPermiso(actor, 'ventas.ver');
    return this.repos.ventas.listar({ ...filtro, sucursal_id: sucursalDeConsulta(actor, filtro.sucursal_id) });
  }
}

export class ObtenerVentaPorFolio {
  constructor(private readonly repos: DepsVentas) {}

  async ejecutar(actor: Empleado, folio: string): Promise<Venta> {
    exigirPermiso(actor, 'ventas.ver');
    const venta = await obtenerOFallar(this.repos.ventas.obtenerPorFolio(folio.trim().toUpperCase()), 'la venta con ese folio');
    exigirAccesoSucursal(actor, venta.sucursal_id);
    return venta;
  }
}

// ===========================================================================
// Devoluciones (módulo 8 · F12)
// ===========================================================================

/**
 * Vendedor: la captura en PENDIENTE (requiere autorización). Gerente/Dueño: nace AUTORIZADA.
 * Al autorizarse reintegra stock y se resta en el corte de caja del día en que ocurre.
 */
export class RegistrarDevolucion {
  constructor(private readonly repos: DepsVentas) {}

  async ejecutar(actor: Empleado, valores: ValoresDevolucion): Promise<Devolucion> {
    exigirPermiso(actor, 'devoluciones.capturar');
    const folio = (valores.folio_venta ?? '').trim().toUpperCase();
    const venta = folio ? await this.repos.ventas.obtenerPorFolio(folio) : null;
    if (folio && !venta) errorEnCampo('folio_venta', 'No existe una venta con ese folio.');
    if (venta) {
      if (!puedeOperarSucursal(actor, venta.sucursal_id)) errorEnCampo('folio_venta', 'El folio pertenece a otra sucursal.');
      if (venta.estado !== 'COMPLETADA') errorEnCampo('folio_venta', 'La venta ya fue devuelta por completo.');
    }
    const detalle = venta?.detalles.find((d) => d.id === valores.detalle_venta_id) ?? null;
    if (venta && valores.detalle_venta_id && !detalle) errorEnCampo('detalle_venta_id', 'El producto no pertenece a esta venta.');

    let devolvible: number | null = null;
    if (detalle) {
      const pendientes = await this.repos.ventas.listarDevoluciones({ sucursal_id: venta!.sucursal_id, estado: 'PENDIENTE' });
      const reservado = pendientes.filter((d) => d.detalle_venta_id === detalle.id).reduce((s, d) => s + d.cantidad, 0);
      devolvible = Math.max(0, cantidadDevolvible(detalle) - reservado);
    }
    exigirValido(ESQUEMA_DEVOLUCION, valores, { cantidad_devolvible: devolvible });

    return this.repos.ventas.registrarDevolucion({
      folio_venta: folio,
      detalle_venta_id: valores.detalle_venta_id,
      cantidad: entero(valores.cantidad_devuelta),
      motivo: valores.motivo.trim(),
      capturada_por_id: actor.id,
      autorizada_por_id: tienePermiso(actor.rol, 'devoluciones.autorizar') ? actor.id : null,
    });
  }
}

export class ResolverDevolucion {
  constructor(private readonly repos: DepsVentas) {}

  async ejecutar(actor: Empleado, devolucionId: Id, decision: 'AUTORIZADA' | 'RECHAZADA', motivoRechazo?: string): Promise<Devolucion> {
    exigirPermiso(actor, 'devoluciones.autorizar');
    const devolucion = await obtenerOFallar(this.repos.ventas.obtenerDevolucion(devolucionId), 'la devolución');
    exigirAccesoSucursal(actor, devolucion.sucursal_id);
    if (devolucion.estado !== 'PENDIENTE') throw new ErrorValidacion('Esta devolución ya fue resuelta.');
    const motivo = textoOpcional(motivoRechazo);
    if (decision === 'RECHAZADA' && (!motivo || motivo.length < 5)) {
      errorEnCampo('motivo_rechazo', 'Escribe el motivo del rechazo (mínimo 5 caracteres).');
    }
    return this.repos.ventas.resolverDevolucion({
      devolucion_id: devolucionId,
      decision,
      autorizada_por_id: actor.id,
      motivo_rechazo: decision === 'RECHAZADA' ? motivo : null,
    });
  }
}

export class ListarDevoluciones {
  constructor(private readonly repos: DepsVentas) {}

  ejecutar(actor: Empleado, filtro: FiltroDevoluciones = {}): Promise<Devolucion[]> {
    exigirPermiso(actor, 'ventas.ver');
    return this.repos.ventas.listarDevoluciones({ ...filtro, sucursal_id: sucursalDeConsulta(actor, filtro.sucursal_id) });
  }
}

// ===========================================================================
// Apartados (módulo 10 · F13, F14 y F15)
// ===========================================================================

type DepsApartados = Pick<Repositorios, 'apartados' | 'calzado' | 'sucursales' | 'clientes' | 'sincronizacion'>;

export interface DetalleApartado {
  apartado: Apartado;
  abonos: AbonoApartado[];
  cliente: Cliente | null;
  calzado: Calzado | null;
}

/** Reserva 1 par con anticipo ≥ 20 %, fecha límite a 30 días. Elegible para modo offline. */
export class AbrirApartado {
  constructor(private readonly repos: DepsApartados) {}

  async ejecutar(actor: Empleado, sucursalId: Id, valores: ValoresApartado): Promise<ResultadoOperacion<Apartado>> {
    exigirPermiso(actor, 'apartados.gestionar');
    await sucursalOperable(this.repos, actor, sucursalId);
    if (valores.cliente_id && !(await this.repos.clientes.obtenerPorId(valores.cliente_id))) {
      errorEnCampo('cliente_id', 'El cliente seleccionado no existe.');
    }
    const calzado = valores.calzado_id ? await this.repos.calzado.obtenerPorId(valores.calzado_id) : null;
    if (valores.calzado_id && (!calzado || !calzado.activo)) errorEnCampo('calzado_id', 'El calzado no existe o fue dado de baja.');
    const existencia = calzado ? ((await this.repos.calzado.obtenerExistencia(sucursalId, calzado.id))?.cantidad ?? 0) : null;
    exigirValido(ESQUEMA_APARTADO, valores, { precio_total: calzado?.precio_publico ?? null, existencia });

    const nuevo: NuevoApartado = {
      operacion_offline_uuid: generarUuid(),
      cliente_id: valores.cliente_id,
      sucursal_id: sucursalId,
      calzado_id: valores.calzado_id,
      vendedor_id: actor.id,
      anticipo: moneda(valores.anticipo),
      forma_pago: unoDeEstricto(valores.forma_pago, FORMAS_PAGO, 'forma_pago'),
      fecha: new Date().toISOString(),
    };
    const precio = calzado!.precio_publico;
    const saldo = calcularSaldoRestante(precio, nuevo.anticipo);
    return ejecutarConRespaldoOffline(
      this.repos.sincronizacion,
      { tipo: 'APARTADO', carga: nuevo },
      sucursalId,
      () => this.repos.apartados.abrir(nuevo),
      () => ({
        id: nuevo.operacion_offline_uuid,
        folio: folioProvisional(nuevo.operacion_offline_uuid),
        cliente_id: nuevo.cliente_id,
        sucursal_id: sucursalId,
        calzado_id: nuevo.calzado_id,
        vendedor_id: actor.id,
        precio_total: precio,
        anticipo_minimo: calcularAnticipoMinimo(precio),
        total_abonado: nuevo.anticipo,
        saldo_restante: saldo,
        estado: estadoSegunSaldo(saldo),
        fecha_creacion: nuevo.fecha,
        fecha_limite: calcularFechaLimite(nuevo.fecha),
        fecha_liquidacion: estadoSegunSaldo(saldo) === 'LIQUIDADO' ? nuevo.fecha : null,
        fecha_cancelacion: null,
        motivo_cancelacion: null,
        operacion_offline_uuid: nuevo.operacion_offline_uuid,
        pendiente_sincronizacion: true,
      }),
    );
  }
}

/** Abono parcial o liquidación (saldo 0 → LIQUIDADO). Elegible para modo offline. */
export class RegistrarAbonoApartado {
  constructor(private readonly repos: DepsApartados) {}

  async ejecutar(
    actor: Empleado,
    apartadoId: Id,
    valores: ValoresAbono,
  ): Promise<ResultadoOperacion<{ apartado: Apartado; abono: AbonoApartado }>> {
    exigirPermiso(actor, 'apartados.gestionar');
    const apartado = await obtenerOFallar(this.repos.apartados.obtenerPorId(apartadoId), 'el apartado');
    exigirAccesoSucursal(actor, apartado.sucursal_id);
    exigirValido(ESQUEMA_ABONO, valores, { estado: apartado.estado, saldo_restante: apartado.saldo_restante });

    const nuevo: NuevoAbono = {
      operacion_offline_uuid: generarUuid(),
      apartado_id: apartadoId,
      usuario_id: actor.id,
      monto: moneda(valores.monto_abono),
      forma_pago: unoDeEstricto(valores.forma_pago, FORMAS_PAGO, 'forma_pago'),
      fecha: new Date().toISOString(),
    };
    return ejecutarConRespaldoOffline(
      this.repos.sincronizacion,
      { tipo: 'ABONO', carga: nuevo },
      apartado.sucursal_id,
      () => this.repos.apartados.registrarAbono(nuevo),
      () => {
        const total_abonado = redondearMoneda(apartado.total_abonado + nuevo.monto);
        const saldo_restante = calcularSaldoRestante(apartado.precio_total, total_abonado);
        const estado = estadoSegunSaldo(saldo_restante);
        return {
          apartado: {
            ...apartado,
            total_abonado,
            saldo_restante,
            estado,
            fecha_liquidacion: estado === 'LIQUIDADO' ? nuevo.fecha : null,
            pendiente_sincronizacion: true,
          },
          abono: {
            id: nuevo.operacion_offline_uuid,
            apartado_id: apartadoId,
            sucursal_id: apartado.sucursal_id,
            usuario_id: actor.id,
            monto: nuevo.monto,
            forma_pago: nuevo.forma_pago,
            es_anticipo: false,
            fecha: nuevo.fecha,
            operacion_offline_uuid: nuevo.operacion_offline_uuid,
          },
        };
      },
    );
  }
}

/** Cancela (Dueño y Gerente) y reintegra la unidad al inventario de la sucursal. */
export class CancelarApartado {
  constructor(private readonly repos: DepsApartados) {}

  async ejecutar(actor: Empleado, apartadoId: Id, valores: ValoresCancelacionApartado): Promise<Apartado> {
    exigirPermiso(actor, 'apartados.cancelar');
    const apartado = await obtenerOFallar(this.repos.apartados.obtenerPorId(apartadoId), 'el apartado');
    exigirAccesoSucursal(actor, apartado.sucursal_id);
    exigirValido(ESQUEMA_CANCELACION_APARTADO, valores, { estado: apartado.estado });
    return this.repos.apartados.cancelar({ apartado_id: apartadoId, usuario_id: actor.id, motivo: valores.motivo.trim() });
  }
}

export class ListarApartados {
  constructor(private readonly repos: DepsApartados) {}

  ejecutar(actor: Empleado, filtro: FiltroApartados = {}): Promise<Apartado[]> {
    exigirPermiso(actor, 'apartados.ver');
    return this.repos.apartados.listar({ ...filtro, sucursal_id: sucursalDeConsulta(actor, filtro.sucursal_id) });
  }
}

export class ObtenerDetalleApartado {
  constructor(private readonly repos: DepsApartados) {}

  async ejecutar(actor: Empleado, apartadoId: Id): Promise<DetalleApartado> {
    exigirPermiso(actor, 'apartados.ver');
    const apartado = await obtenerOFallar(this.repos.apartados.obtenerPorId(apartadoId), 'el apartado');
    if (!puedeOperarSucursal(actor, apartado.sucursal_id)) throw new ErrorPermisos('Este apartado pertenece a otra sucursal.');
    const [abonos, cliente, calzado] = await Promise.all([
      this.repos.apartados.listarAbonos({ apartado_id: apartadoId }),
      this.repos.clientes.obtenerPorId(apartado.cliente_id),
      this.repos.calzado.obtenerPorId(apartado.calzado_id),
    ]);
    return { apartado, abonos, cliente, calzado: calzado ? sanitizarCalzado(calzado, actor.rol) : null };
  }
}
