import {
  ErrorValidacion,
  claveCalzado,
  estaEnRango,
  formatearFolio,
  normalizarCalzado,
  normalizarExistenciaSucursal,
  normalizarHistorialPrecio,
  normalizarMovimientoAlmacen,
  normalizarTraspaso,
  validarRelacionPrecios,
  type CambioPrecio,
  type CambiosCalzado,
  type Calzado,
  type DatosCalzado,
  type ExistenciaSucursal,
  type FiltroCalzado,
  type FiltroExistencias,
  type FiltroMovimientos,
  type FiltroPeriodo,
  type FiltroTraspasos,
  type HistorialPrecio,
  type Id,
  type MovimientoAlmacen,
  type NuevoMovimiento,
  type NuevoTraspaso,
  type RepositorioCalzado,
  type RepositorioMovimientos,
  type RepositorioPrecios,
  type RepositorioTraspasos,
  type ResolucionTraspaso,
  type Traspaso,
} from '@/dominio';
import { ajustarExistencia, buscarOFallar, existenciaDe, nuevoId } from '../baseDatosMock';
import { RepositorioMock, contieneTexto, normalizarBusqueda, porFechaDesc } from './base';

const errorDuplicado = () =>
  new ErrorValidacion('Ya existe un calzado con la misma marca, modelo, color y talla.', {
    modelo: 'Ya existe un calzado con la misma marca, modelo, color y talla.',
  });

// ---------------------------------------------------------------------------
// Calzado y existencias
// ---------------------------------------------------------------------------

export class CalzadoMock extends RepositorioMock implements RepositorioCalzado {
  listar(filtro: FiltroCalzado = {}): Promise<Calzado[]> {
    return this.leer(() =>
      this.bd.calzados
        .filter((c) => filtro.incluir_inactivos || c.activo)
        .filter((c) => !filtro.busqueda || contieneTexto([c.marca, c.modelo, c.color, c.talla], filtro.busqueda))
        .filter((c) => !filtro.marca || normalizarBusqueda(c.marca) === normalizarBusqueda(filtro.marca))
        .filter((c) => !filtro.color || normalizarBusqueda(c.color) === normalizarBusqueda(filtro.color))
        .filter((c) => filtro.talla === undefined || c.talla === filtro.talla)
        .filter((c) => !filtro.con_existencia_en || existenciaDe(this.bd, filtro.con_existencia_en, c.id).cantidad > 0)
        .map(normalizarCalzado)
        .sort((a, b) => a.marca.localeCompare(b.marca) || a.modelo.localeCompare(b.modelo) || a.talla - b.talla),
    );
  }

  obtenerPorId(id: Id): Promise<Calzado | null> {
    return this.leer(() => {
      const c = this.bd.calzados.find((x) => x.id === id);
      return c ? normalizarCalzado(c) : null;
    });
  }

  buscarPorClave(clave: Pick<Calzado, 'marca' | 'modelo' | 'color' | 'talla'>): Promise<Calzado | null> {
    return this.leer(() => {
      const c = this.bd.calzados.find((x) => claveCalzado(x) === claveCalzado(clave));
      return c ? normalizarCalzado(c) : null;
    });
  }

  crear(datos: DatosCalzado): Promise<Calzado> {
    return this.escribir(() => {
      if (this.bd.calzados.some((c) => claveCalzado(c) === claveCalzado(datos))) throw errorDuplicado();
      const error = validarRelacionPrecios(datos.precio_publico, datos.precio_minimo);
      if (error) throw new ErrorValidacion(error, { precio_minimo: error });
      const calzado = normalizarCalzado({ ...datos, id: nuevoId(), activo: true, creado_en: new Date().toISOString() });
      this.bd.calzados.push(calzado);
      for (const s of this.bd.sucursales.filter((x) => x.activa)) existenciaDe(this.bd, s.id, calzado.id);
      return calzado;
    });
  }

  actualizar(id: Id, cambios: CambiosCalzado): Promise<Calzado> {
    return this.escribir(() => {
      const actual = buscarOFallar(this.bd.calzados, id, 'el calzado');
      const nuevo = normalizarCalzado({ ...actual, ...cambios });
      if (this.bd.calzados.some((c) => c.id !== id && claveCalzado(c) === claveCalzado(nuevo))) throw errorDuplicado();
      Object.assign(actual, nuevo);
      return normalizarCalzado(actual);
    });
  }

  listarExistencias(filtro: FiltroExistencias = {}): Promise<ExistenciaSucursal[]> {
    return this.leer(() =>
      this.bd.existencias
        .filter((e) => (!filtro.sucursal_id || e.sucursal_id === filtro.sucursal_id) && (!filtro.calzado_id || e.calzado_id === filtro.calzado_id))
        .map(normalizarExistenciaSucursal),
    );
  }

  obtenerExistencia(sucursalId: Id, calzadoId: Id): Promise<ExistenciaSucursal | null> {
    return this.leer(() => {
      const e = this.bd.existencias.find((x) => x.sucursal_id === sucursalId && x.calzado_id === calzadoId);
      return e ? normalizarExistenciaSucursal(e) : null;
    });
  }
}

// ---------------------------------------------------------------------------
// Precios y bitácora
// ---------------------------------------------------------------------------

export class PreciosMock extends RepositorioMock implements RepositorioPrecios {
  registrarCambio(cambio: CambioPrecio): Promise<{ calzado: Calzado; historial: HistorialPrecio }> {
    return this.escribir(() => {
      const calzado = buscarOFallar(this.bd.calzados, cambio.calzado_id, 'el calzado');
      const error = validarRelacionPrecios(cambio.precio_publico, cambio.precio_minimo);
      if (error) throw new ErrorValidacion(error, { precio_minimo: error });
      const historial = normalizarHistorialPrecio({
        id: nuevoId(),
        calzado_id: calzado.id,
        usuario_id: cambio.usuario_id,
        precio_publico_anterior: calzado.precio_publico,
        precio_publico_nuevo: cambio.precio_publico,
        precio_minimo_anterior: calzado.precio_minimo,
        precio_minimo_nuevo: cambio.precio_minimo,
        precio_fijo_anterior: calzado.precio_fijo,
        precio_fijo_nuevo: cambio.precio_fijo,
        motivo: cambio.motivo,
        fecha: new Date().toISOString(),
      });
      calzado.precio_publico = cambio.precio_publico;
      calzado.precio_minimo = cambio.precio_minimo;
      calzado.precio_fijo = cambio.precio_fijo;
      this.bd.historialPrecios.push(historial);
      return { calzado: normalizarCalzado(calzado), historial };
    });
  }

  listarHistorial(filtro: { calzado_id?: Id } & FiltroPeriodo = {}): Promise<HistorialPrecio[]> {
    return this.leer(() =>
      this.bd.historialPrecios
        .filter((h) => (!filtro.calzado_id || h.calzado_id === filtro.calzado_id) && estaEnRango(h.fecha, filtro.desde, filtro.hasta))
        .map(normalizarHistorialPrecio)
        .sort(porFechaDesc((h) => h.fecha)),
    );
  }
}

// ---------------------------------------------------------------------------
// Movimientos de almacén
// ---------------------------------------------------------------------------

export class MovimientosMock extends RepositorioMock implements RepositorioMovimientos {
  registrar(m: NuevoMovimiento): Promise<MovimientoAlmacen> {
    return this.escribir(() => {
      const previo = this.bd.movimientos.find((x) => x.operacion_offline_uuid === m.operacion_offline_uuid);
      if (previo) return normalizarMovimientoAlmacen(previo);
      buscarOFallar(this.bd.calzados, m.calzado_id, 'el calzado');
      if (m.tipo === 'ENTRADA') {
        ajustarExistencia(this.bd, m.sucursal_id, m.calzado_id, m.cantidad);
      } else if (m.tipo === 'CAMBIO_TALLA') {
        if (!m.calzado_destino_id) throw new ErrorValidacion('Falta la talla destino.', { talla_destino: 'Falta la talla destino.' });
        buscarOFallar(this.bd.calzados, m.calzado_destino_id, 'el calzado destino');
        ajustarExistencia(this.bd, m.sucursal_id, m.calzado_id, -m.cantidad);
        ajustarExistencia(this.bd, m.sucursal_id, m.calzado_destino_id, m.cantidad);
      } else {
        ajustarExistencia(this.bd, m.sucursal_id, m.calzado_id, -m.cantidad);
      }
      const movimiento = normalizarMovimientoAlmacen({ ...m, id: nuevoId(), fecha: new Date().toISOString(), pendiente_sincronizacion: false });
      this.bd.movimientos.push(movimiento);
      return movimiento;
    });
  }

  listar(filtro: FiltroMovimientos = {}): Promise<MovimientoAlmacen[]> {
    return this.leer(() =>
      this.bd.movimientos
        .filter(
          (m) =>
            (!filtro.sucursal_id || m.sucursal_id === filtro.sucursal_id) &&
            (!filtro.tipo || m.tipo === filtro.tipo) &&
            (!filtro.calzado_id || m.calzado_id === filtro.calzado_id || m.calzado_destino_id === filtro.calzado_id) &&
            estaEnRango(m.fecha, filtro.desde, filtro.hasta),
        )
        .map(normalizarMovimientoAlmacen)
        .sort(porFechaDesc((m) => m.fecha)),
    );
  }
}

// ---------------------------------------------------------------------------
// Traspasos
// ---------------------------------------------------------------------------

export class TraspasosMock extends RepositorioMock implements RepositorioTraspasos {
  solicitar(t: NuevoTraspaso): Promise<Traspaso> {
    return this.escribir(() => {
      this.bd.folios.traspaso += 1;
      const traspaso = normalizarTraspaso({
        ...t,
        id: nuevoId(),
        folio: formatearFolio('T', this.bd.folios.traspaso),
        estado: 'PENDIENTE',
        fecha_solicitud: new Date().toISOString(),
      });
      this.bd.traspasos.push(traspaso);
      return traspaso;
    });
  }

  resolver(r: ResolucionTraspaso): Promise<Traspaso> {
    return this.escribir(() => {
      const t = buscarOFallar(this.bd.traspasos, r.traspaso_id, 'el traspaso');
      if (t.estado !== 'PENDIENTE') throw new ErrorValidacion('Este traspaso ya fue resuelto.');
      if (r.decision === 'AUTORIZADO') {
        // Atómico: si falla el descuento en origen no se toca el destino
        ajustarExistencia(this.bd, t.sucursal_origen_id, t.calzado_id, -t.cantidad);
        ajustarExistencia(this.bd, t.sucursal_destino_id, t.calzado_id, t.cantidad);
      }
      Object.assign(t, {
        estado: r.decision,
        autorizador_id: r.autorizador_id,
        motivo_rechazo: r.decision === 'RECHAZADO' ? r.motivo_rechazo : null,
        fecha_resolucion: new Date().toISOString(),
      });
      return normalizarTraspaso(t);
    });
  }

  listar(filtro: FiltroTraspasos = {}): Promise<Traspaso[]> {
    return this.leer(() =>
      this.bd.traspasos
        .filter(
          (t) =>
            (!filtro.sucursal_id || t.sucursal_origen_id === filtro.sucursal_id || t.sucursal_destino_id === filtro.sucursal_id) &&
            (!filtro.estado || t.estado === filtro.estado),
        )
        .map(normalizarTraspaso)
        .sort(porFechaDesc((t) => t.fecha_solicitud)),
    );
  }

  obtenerPorId(id: Id): Promise<Traspaso | null> {
    return this.leer(() => {
      const t = this.bd.traspasos.find((x) => x.id === id);
      return t ? normalizarTraspaso(t) : null;
    });
  }
}
