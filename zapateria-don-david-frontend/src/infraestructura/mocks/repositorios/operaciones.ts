import {
  ErrorValidacion,
  aCentavos,
  aFechaCorta,
  calcularAnticipoMinimo,
  calcularDesgloseCaja,
  calcularDiferenciaCaja,
  calcularFechaLimite,
  calcularRenglon,
  calcularSaldoRestante,
  calcularTotalesVenta,
  cantidadDevolvible,
  construirInforme,
  describirCalzado,
  estaEnRango,
  estadoSegunSaldo,
  formatearFolio,
  montoDevolucion,
  normalizarAbonoApartado,
  normalizarApartado,
  normalizarApartadoPublico,
  normalizarCorteCaja,
  normalizarDevolucion,
  normalizarProductoCatalogo,
  normalizarSucursalPublica,
  normalizarVenta,
  redondearMoneda,
  validarAbono,
  validarAnticipo,
  validarRebaja,
  validarStockDisponible,
  type AbonoApartado,
  type Apartado,
  type ApartadoPublico,
  type Calzado,
  type CancelacionApartado,
  type CorteCaja,
  type Devolucion,
  type FechaCorta,
  type FiltroApartados,
  type FiltroDevoluciones,
  type FiltroPeriodo,
  type FiltroVentas,
  type FiltrosCatalogo,
  type FiltrosInforme,
  type Id,
  type InformeTabular,
  type NuevaDevolucion,
  type NuevaVenta,
  type NuevoAbono,
  type NuevoApartado,
  type NuevoCorte,
  type OpcionesFiltroCatalogo,
  type ProductoCatalogo,
  type RepositorioApartados,
  type RepositorioCaja,
  type RepositorioCatalogoPublico,
  type RepositorioInformes,
  type RepositorioVentas,
  type ResolucionDevolucion,
  type SucursalPublica,
  type Venta,
} from '@/dominio';
import { ajustarExistencia, buscarOFallar, existenciaDe, nuevoId, type BaseDatosMock } from '../baseDatosMock';
import { RepositorioMock, contieneTexto, normalizarBusqueda, porFechaDesc } from './base';

// ---------------------------------------------------------------------------
// Ventas y devoluciones
// ---------------------------------------------------------------------------

/** Fecha contable de una devolución: la de autorización si existe, si no la de captura. */
const fechaContable = (d: Devolucion) => d.fecha_resolucion ?? d.fecha;

/** Reintegra stock y marca el renglón como devuelto. */
function aplicarDevolucion(bd: BaseDatosMock, d: Devolucion): void {
  const venta = buscarOFallar(bd.ventas, d.venta_id, 'la venta');
  const detalle = venta.detalles.find((x) => x.id === d.detalle_venta_id);
  if (!detalle || d.cantidad > cantidadDevolvible(detalle)) {
    throw new ErrorValidacion('La cantidad a devolver supera lo vendido en ese renglón.');
  }
  ajustarExistencia(bd, venta.sucursal_id, d.calzado_id, d.cantidad);
  detalle.cantidad_devuelta += d.cantidad;
  if (venta.detalles.every((x) => cantidadDevolvible(x) === 0)) venta.estado = 'DEVUELTA';
}

export class VentasMock extends RepositorioMock implements RepositorioVentas {
  registrar(nueva: NuevaVenta): Promise<Venta> {
    return this.escribir(() => {
      const previa = this.bd.ventas.find((v) => v.operacion_offline_uuid === nueva.operacion_offline_uuid);
      if (previa) return normalizarVenta(previa);

      const sucursal = buscarOFallar(this.bd.sucursales, nueva.sucursal_id, 'la sucursal');
      if (!sucursal.activa) throw new ErrorValidacion('La sucursal está inactiva.');
      if (nueva.renglones.length === 0) throw new ErrorValidacion('La venta no tiene productos.');

      // 1. Validar todo antes de mutar (transacción)
      const errores: Record<string, string> = {};
      const porCalzado = new Map<Id, number>();
      const calzados: Calzado[] = [];
      nueva.renglones.forEach((r, i) => {
        const c = this.bd.calzados.find((x) => x.id === r.calzado_id && x.activo);
        if (!c) {
          errores[`renglones.${i}.calzado_id`] = 'El producto no existe o fue dado de baja.';
          return;
        }
        calzados.push(c);
        porCalzado.set(c.id, (porCalzado.get(c.id) ?? 0) + r.cantidad);
        const rebaja = validarRebaja(c, r.porcentaje_rebaja, sucursal.porcentaje_maximo_rebaja);
        if (rebaja) errores[`renglones.${i}.porcentaje_rebaja`] = rebaja;
      });
      for (const [calzadoId, cantidad] of porCalzado) {
        const stock = validarStockDisponible(existenciaDe(this.bd, sucursal.id, calzadoId).cantidad, cantidad);
        if (stock) {
          const i = nueva.renglones.findIndex((r) => r.calzado_id === calzadoId);
          errores[`renglones.${i}.cantidad`] = stock;
        }
      }
      if (Object.keys(errores).length > 0) throw new ErrorValidacion('No se pudo registrar la venta.', errores);

      // 2. Calcular importes con las reglas del dominio
      const renglones = nueva.renglones.map((r) => calcularRenglon(calzados.find((c) => c.id === r.calzado_id)!, r.cantidad, r.porcentaje_rebaja));
      const totales = calcularTotalesVenta(renglones);
      if (nueva.forma_pago === 'EFECTIVO' && (nueva.monto_recibido === null || aCentavos(nueva.monto_recibido) < aCentavos(totales.total))) {
        throw new ErrorValidacion('El monto recibido no cubre el total.', { monto_recibido: 'El monto recibido no cubre el total.' });
      }

      // 3. Mutar: descontar stock y guardar
      for (const [calzadoId, cantidad] of porCalzado) ajustarExistencia(this.bd, sucursal.id, calzadoId, -cantidad);
      this.bd.folios.venta += 1;
      const id = nuevoId();
      const venta: Venta = normalizarVenta({
        id,
        folio: formatearFolio('V', this.bd.folios.venta),
        sucursal_id: nueva.sucursal_id,
        vendedor_id: nueva.vendedor_id,
        cliente_id: nueva.cliente_id,
        forma_pago: nueva.forma_pago,
        ...totales,
        monto_recibido: nueva.monto_recibido,
        cambio: nueva.monto_recibido === null ? null : redondearMoneda(nueva.monto_recibido - totales.total),
        estado: 'COMPLETADA',
        operacion_offline_uuid: nueva.operacion_offline_uuid,
        pendiente_sincronizacion: false,
        fecha: nueva.fecha,
        detalles: renglones.map((r, i) => ({ ...r, id: `${id}-${i + 1}`, venta_id: id, calzado_id: nueva.renglones[i].calzado_id, cantidad_devuelta: 0 })),
      });
      this.bd.ventas.push(venta);
      return venta;
    });
  }

  listar(filtro: FiltroVentas = {}): Promise<Venta[]> {
    return this.leer(() =>
      this.bd.ventas
        .filter(
          (v) =>
            (!filtro.sucursal_id || v.sucursal_id === filtro.sucursal_id) &&
            (!filtro.vendedor_id || v.vendedor_id === filtro.vendedor_id) &&
            (!filtro.cliente_id || v.cliente_id === filtro.cliente_id) &&
            estaEnRango(v.fecha, filtro.desde, filtro.hasta),
        )
        .map(normalizarVenta)
        .sort(porFechaDesc((v) => v.fecha)),
    );
  }

  obtenerPorId(id: Id): Promise<Venta | null> {
    return this.leer(() => {
      const v = this.bd.ventas.find((x) => x.id === id);
      return v ? normalizarVenta(v) : null;
    });
  }

  obtenerPorFolio(folio: string): Promise<Venta | null> {
    return this.leer(() => {
      const v = this.bd.ventas.find((x) => x.folio.toUpperCase() === folio.trim().toUpperCase());
      return v ? normalizarVenta(v) : null;
    });
  }

  registrarDevolucion(n: NuevaDevolucion): Promise<Devolucion> {
    return this.escribir(() => {
      const venta = this.bd.ventas.find((v) => v.folio.toUpperCase() === n.folio_venta.toUpperCase());
      if (!venta) throw new ErrorValidacion('No existe una venta con ese folio.', { folio_venta: 'No existe una venta con ese folio.' });
      const detalle = venta.detalles.find((d) => d.id === n.detalle_venta_id);
      if (!detalle) throw new ErrorValidacion('El producto no pertenece a esta venta.', { detalle_venta_id: 'El producto no pertenece a esta venta.' });
      const reservado = this.bd.devoluciones
        .filter((d) => d.detalle_venta_id === detalle.id && d.estado === 'PENDIENTE')
        .reduce((s, d) => s + d.cantidad, 0);
      if (n.cantidad > cantidadDevolvible(detalle) - reservado) {
        const m = 'La cantidad a devolver supera lo vendido y no devuelto en ese renglón.';
        throw new ErrorValidacion(m, { cantidad_devuelta: m });
      }
      const ahora = new Date().toISOString();
      const devolucion = normalizarDevolucion({
        id: nuevoId(),
        venta_id: venta.id,
        folio_venta: venta.folio,
        detalle_venta_id: detalle.id,
        calzado_id: detalle.calzado_id,
        sucursal_id: venta.sucursal_id,
        cantidad: n.cantidad,
        monto: montoDevolucion(detalle, n.cantidad),
        motivo: n.motivo,
        capturada_por_id: n.capturada_por_id,
        autorizada_por_id: n.autorizada_por_id,
        estado: n.autorizada_por_id ? 'AUTORIZADA' : 'PENDIENTE',
        fecha: ahora,
        fecha_resolucion: n.autorizada_por_id ? ahora : null,
      });
      if (devolucion.estado === 'AUTORIZADA') aplicarDevolucion(this.bd, devolucion);
      this.bd.devoluciones.push(devolucion);
      return devolucion;
    });
  }

  resolverDevolucion(r: ResolucionDevolucion): Promise<Devolucion> {
    return this.escribir(() => {
      const d = buscarOFallar(this.bd.devoluciones, r.devolucion_id, 'la devolución');
      if (d.estado !== 'PENDIENTE') throw new ErrorValidacion('Esta devolución ya fue resuelta.');
      const resuelta: Devolucion = {
        ...d,
        estado: r.decision,
        autorizada_por_id: r.autorizada_por_id,
        motivo_rechazo: r.decision === 'RECHAZADA' ? r.motivo_rechazo : null,
        fecha_resolucion: new Date().toISOString(),
      };
      if (resuelta.estado === 'AUTORIZADA') aplicarDevolucion(this.bd, resuelta);
      Object.assign(d, resuelta);
      return normalizarDevolucion(d);
    });
  }

  obtenerDevolucion(id: Id): Promise<Devolucion | null> {
    return this.leer(() => {
      const d = this.bd.devoluciones.find((x) => x.id === id);
      return d ? normalizarDevolucion(d) : null;
    });
  }

  listarDevoluciones(filtro: FiltroDevoluciones = {}): Promise<Devolucion[]> {
    return this.leer(() =>
      this.bd.devoluciones
        .filter(
          (d) =>
            (!filtro.sucursal_id || d.sucursal_id === filtro.sucursal_id) &&
            (!filtro.estado || d.estado === filtro.estado) &&
            estaEnRango(d.estado === 'AUTORIZADA' ? fechaContable(d) : d.fecha, filtro.desde, filtro.hasta),
        )
        .map(normalizarDevolucion)
        .sort(porFechaDesc((d) => d.fecha)),
    );
  }
}

// ---------------------------------------------------------------------------
// Apartados y abonos
// ---------------------------------------------------------------------------

export class ApartadosMock extends RepositorioMock implements RepositorioApartados {
  abrir(n: NuevoApartado): Promise<Apartado> {
    return this.escribir(() => {
      const previo = this.bd.apartados.find((a) => a.operacion_offline_uuid === n.operacion_offline_uuid);
      if (previo) return normalizarApartado(previo);
      buscarOFallar(this.bd.clientes, n.cliente_id, 'el cliente');
      const calzado = buscarOFallar(this.bd.calzados, n.calzado_id, 'el calzado');
      const precio = calzado.precio_publico;
      const errorAnticipo = validarAnticipo(n.anticipo, precio);
      if (errorAnticipo) throw new ErrorValidacion(errorAnticipo, { anticipo: errorAnticipo });

      ajustarExistencia(this.bd, n.sucursal_id, n.calzado_id, -1);
      const saldo = calcularSaldoRestante(precio, n.anticipo);
      const estado = estadoSegunSaldo(saldo);
      // Si nace liquidado, la unidad sale directamente como venta; si no, queda reservada
      if (estado === 'VIGENTE') ajustarExistencia(this.bd, n.sucursal_id, n.calzado_id, 1, 'cantidad_apartada');

      this.bd.folios.apartado += 1;
      const apartado = normalizarApartado({
        id: nuevoId(),
        folio: formatearFolio('A', this.bd.folios.apartado),
        cliente_id: n.cliente_id,
        sucursal_id: n.sucursal_id,
        calzado_id: n.calzado_id,
        vendedor_id: n.vendedor_id,
        precio_total: precio,
        anticipo_minimo: calcularAnticipoMinimo(precio),
        total_abonado: n.anticipo,
        saldo_restante: saldo,
        estado,
        fecha_creacion: n.fecha,
        fecha_limite: calcularFechaLimite(n.fecha),
        fecha_liquidacion: estado === 'LIQUIDADO' ? n.fecha : null,
        operacion_offline_uuid: n.operacion_offline_uuid,
      });
      this.bd.apartados.push(apartado);
      this.bd.abonos.push(
        normalizarAbonoApartado({
          id: nuevoId(),
          apartado_id: apartado.id,
          sucursal_id: n.sucursal_id,
          usuario_id: n.vendedor_id,
          monto: n.anticipo,
          forma_pago: n.forma_pago,
          es_anticipo: true,
          fecha: n.fecha,
          operacion_offline_uuid: n.operacion_offline_uuid,
        }),
      );
      return apartado;
    });
  }

  registrarAbono(n: NuevoAbono): Promise<{ apartado: Apartado; abono: AbonoApartado }> {
    return this.escribir(() => {
      const previo = this.bd.abonos.find((a) => a.operacion_offline_uuid === n.operacion_offline_uuid);
      if (previo) {
        return { apartado: normalizarApartado(buscarOFallar(this.bd.apartados, previo.apartado_id, 'el apartado')), abono: normalizarAbonoApartado(previo) };
      }
      const apartado = buscarOFallar(this.bd.apartados, n.apartado_id, 'el apartado');
      const error = validarAbono(apartado, n.monto);
      if (error) throw new ErrorValidacion(error, { monto_abono: error });

      apartado.total_abonado = redondearMoneda(apartado.total_abonado + n.monto);
      apartado.saldo_restante = calcularSaldoRestante(apartado.precio_total, apartado.total_abonado);
      apartado.estado = estadoSegunSaldo(apartado.saldo_restante);
      if (apartado.estado === 'LIQUIDADO') {
        apartado.fecha_liquidacion = n.fecha;
        ajustarExistencia(this.bd, apartado.sucursal_id, apartado.calzado_id, -1, 'cantidad_apartada');
      }
      const abono = normalizarAbonoApartado({ ...n, id: nuevoId(), sucursal_id: apartado.sucursal_id, es_anticipo: false });
      this.bd.abonos.push(abono);
      return { apartado: normalizarApartado(apartado), abono };
    });
  }

  cancelar(c: CancelacionApartado): Promise<Apartado> {
    return this.escribir(() => {
      const apartado = buscarOFallar(this.bd.apartados, c.apartado_id, 'el apartado');
      if (apartado.estado !== 'VIGENTE') throw new ErrorValidacion('Solo se pueden cancelar apartados vigentes.');
      ajustarExistencia(this.bd, apartado.sucursal_id, apartado.calzado_id, -1, 'cantidad_apartada');
      ajustarExistencia(this.bd, apartado.sucursal_id, apartado.calzado_id, 1);
      Object.assign(apartado, { estado: 'CANCELADO', motivo_cancelacion: c.motivo, fecha_cancelacion: new Date().toISOString() });
      return normalizarApartado(apartado);
    });
  }

  listar(filtro: FiltroApartados = {}): Promise<Apartado[]> {
    return this.leer(() =>
      this.bd.apartados
        .filter(
          (a) =>
            (!filtro.sucursal_id || a.sucursal_id === filtro.sucursal_id) &&
            (!filtro.cliente_id || a.cliente_id === filtro.cliente_id) &&
            (!filtro.estado || a.estado === filtro.estado),
        )
        .map(normalizarApartado)
        .sort(porFechaDesc((a) => a.fecha_creacion)),
    );
  }

  obtenerPorId(id: Id): Promise<Apartado | null> {
    return this.leer(() => {
      const a = this.bd.apartados.find((x) => x.id === id);
      return a ? normalizarApartado(a) : null;
    });
  }

  obtenerPorFolio(folio: string): Promise<Apartado | null> {
    return this.leer(() => {
      const a = this.bd.apartados.find((x) => x.folio.toUpperCase() === folio.trim().toUpperCase());
      return a ? normalizarApartado(a) : null;
    });
  }

  listarAbonos(filtro: { apartado_id?: Id; sucursal_id?: Id | null } & FiltroPeriodo = {}): Promise<AbonoApartado[]> {
    return this.leer(() =>
      this.bd.abonos
        .filter(
          (a) =>
            (!filtro.apartado_id || a.apartado_id === filtro.apartado_id) &&
            (!filtro.sucursal_id || a.sucursal_id === filtro.sucursal_id) &&
            estaEnRango(a.fecha, filtro.desde, filtro.hasta),
        )
        .map(normalizarAbonoApartado)
        .sort(porFechaDesc((a) => a.fecha)),
    );
  }
}

// ---------------------------------------------------------------------------
// Caja
// ---------------------------------------------------------------------------

export class CajaMock extends RepositorioMock implements RepositorioCaja {
  cerrarCorte(n: NuevoCorte): Promise<CorteCaja> {
    return this.escribir(() => {
      if (this.bd.cortes.some((c) => c.sucursal_id === n.sucursal_id && c.fecha_corte === n.fecha_corte)) {
        const m = 'Ya existe un corte cerrado para esta sucursal en esa fecha.';
        throw new ErrorValidacion(m, { fecha_corte: m });
      }
      const delDia = (fecha: string) => aFechaCorta(fecha) === n.fecha_corte;
      const desglose = calcularDesgloseCaja(
        this.bd.ventas.filter((v) => v.sucursal_id === n.sucursal_id && delDia(v.fecha)),
        this.bd.abonos.filter((a) => a.sucursal_id === n.sucursal_id && delDia(a.fecha)),
        this.bd.devoluciones.filter((d) => d.sucursal_id === n.sucursal_id && d.estado === 'AUTORIZADA' && delDia(fechaContable(d))),
      );
      const corte = normalizarCorteCaja({
        id: nuevoId(),
        sucursal_id: n.sucursal_id,
        usuario_id: n.usuario_id,
        fecha_corte: n.fecha_corte,
        numero_ventas: desglose.numero_ventas,
        total_efectivo: desglose.ventas_efectivo,
        total_transferencia: desglose.ventas_transferencia,
        total_terminal: desglose.ventas_terminal,
        total_abonos: desglose.total_abonos,
        total_devoluciones: desglose.total_devoluciones,
        total_neto: desglose.total_neto,
        efectivo_esperado: desglose.efectivo_esperado,
        efectivo_contado: n.efectivo_contado,
        diferencia: calcularDiferenciaCaja(n.efectivo_contado, desglose.efectivo_esperado),
        observaciones: n.observaciones,
        cerrado_en: new Date().toISOString(),
      });
      this.bd.cortes.push(corte);
      return corte;
    });
  }

  obtenerCorte(sucursalId: Id, fecha: FechaCorta): Promise<CorteCaja | null> {
    return this.leer(() => {
      const c = this.bd.cortes.find((x) => x.sucursal_id === sucursalId && x.fecha_corte === fecha);
      return c ? normalizarCorteCaja(c) : null;
    });
  }

  listarCortes(filtro: { sucursal_id?: Id | null } & FiltroPeriodo = {}): Promise<CorteCaja[]> {
    return this.leer(() =>
      this.bd.cortes
        .filter(
          (c) =>
            (!filtro.sucursal_id || c.sucursal_id === filtro.sucursal_id) &&
            (!filtro.desde || c.fecha_corte >= filtro.desde) &&
            (!filtro.hasta || c.fecha_corte <= filtro.hasta),
        )
        .map(normalizarCorteCaja)
        .sort(porFechaDesc((c) => c.fecha_corte)),
    );
  }
}

// ---------------------------------------------------------------------------
// Informes (se calculan con la función pura del dominio)
// ---------------------------------------------------------------------------

export class InformesMock extends RepositorioMock implements RepositorioInformes {
  generar(filtros: FiltrosInforme): Promise<InformeTabular> {
    return this.leer(() =>
      construirInforme(filtros, {
        ventas: this.bd.ventas,
        sucursales: this.bd.sucursales,
        empleados: this.bd.empleados,
        calzados: this.bd.calzados,
        existencias: this.bd.existencias,
      }),
    );
  }
}

// ---------------------------------------------------------------------------
// Catálogo público (sin costos ni precio mínimo)
// ---------------------------------------------------------------------------

export class CatalogoPublicoMock extends RepositorioMock implements RepositorioCatalogoPublico {
  private productosVisibles(): ProductoCatalogo[] {
    const sucursales = this.bd.sucursales.filter((s) => s.activa);
    return this.bd.calzados
      .filter((c) => c.activo && c.visible_catalogo)
      .map((c) =>
        normalizarProductoCatalogo({
          id: c.id,
          marca: c.marca,
          modelo: c.modelo,
          color: c.color,
          talla: c.talla,
          precio_publico: c.precio_publico,
          en_oferta: c.en_oferta,
          imagen_url: c.imagen_url,
          descripcion: c.descripcion,
          disponibilidad: sucursales.map((s) => ({
            sucursal_id: s.id,
            sucursal_nombre: s.nombre,
            whatsapp: s.whatsapp,
            cantidad: existenciaDe(this.bd, s.id, c.id).cantidad,
          })),
        }),
      );
  }

  listarProductos(f: FiltrosCatalogo = {}): Promise<ProductoCatalogo[]> {
    return this.leer(() =>
      this.productosVisibles()
        .filter((p) => !f.busqueda || contieneTexto([p.marca, p.modelo, p.color], f.busqueda))
        .filter((p) => !f.marca || normalizarBusqueda(p.marca) === normalizarBusqueda(f.marca))
        .filter((p) => !f.color || normalizarBusqueda(p.color) === normalizarBusqueda(f.color))
        .filter((p) => f.talla === undefined || p.talla === f.talla)
        .filter((p) => !f.solo_ofertas || p.en_oferta)
        .filter((p) => !f.sucursal_id || p.disponibilidad.some((d) => d.sucursal_id === f.sucursal_id && d.cantidad > 0))
        .sort((a, b) => a.marca.localeCompare(b.marca) || a.modelo.localeCompare(b.modelo) || a.talla - b.talla),
    );
  }

  obtenerProducto(id: Id): Promise<ProductoCatalogo | null> {
    return this.leer(() => this.productosVisibles().find((p) => p.id === id) ?? null);
  }

  obtenerOpcionesFiltro(): Promise<OpcionesFiltroCatalogo> {
    return this.leer(() => {
      const productos = this.productosVisibles();
      const unicos = <T>(valores: T[]) => [...new Set(valores)];
      return {
        marcas: unicos(productos.map((p) => p.marca)).sort((a, b) => a.localeCompare(b)),
        colores: unicos(productos.map((p) => p.color)).sort((a, b) => a.localeCompare(b)),
        tallas: unicos(productos.map((p) => p.talla)).sort((a, b) => a - b),
      };
    });
  }

  listarSucursales(): Promise<SucursalPublica[]> {
    return this.leer(() => this.bd.sucursales.filter((s) => s.activa).map(normalizarSucursalPublica));
  }

  consultarApartado(folio: string, telefono: string): Promise<ApartadoPublico | null> {
    return this.leer(() => {
      const a = this.bd.apartados.find((x) => x.folio.toUpperCase() === folio.toUpperCase());
      const cliente = a ? this.bd.clientes.find((c) => c.id === a.cliente_id) : undefined;
      if (!a || !cliente || cliente.telefono !== telefono) return null;
      const calzado = this.bd.calzados.find((c) => c.id === a.calzado_id);
      return normalizarApartadoPublico({
        folio: a.folio,
        estado: a.estado,
        descripcion_calzado: calzado ? describirCalzado(calzado) : '',
        sucursal_nombre: this.bd.sucursales.find((s) => s.id === a.sucursal_id)?.nombre ?? '',
        precio_total: a.precio_total,
        total_abonado: a.total_abonado,
        saldo_restante: a.saldo_restante,
        fecha_limite: a.fecha_limite,
        abonos: this.bd.abonos
          .filter((x) => x.apartado_id === a.id)
          .sort((x, y) => x.fecha.localeCompare(y.fecha))
          .map((x) => ({ fecha: x.fecha, monto: x.monto, forma_pago: x.forma_pago, es_anticipo: x.es_anticipo })),
      });
    });
  }
}
