/**
 * Casos de uso de Punto de Venta y devoluciones (agente 06). DUENO, GERENTE y VENDEDOR.
 *
 *   POST /api/ventas                   venta atómica (201; 200 si el UUID offline ya existía)
 *   GET  /api/ventas                   búsqueda por folio, estado, vendedor o fechas
 *   GET  /api/ventas/:id               detalle con líneas
 *   POST /api/ventas/:id/devoluciones  devolución total con reintegro de stock (201)
 *
 * Venta, en UNA transacción:
 *   1. (offline) bloquea el UUID y, si ya se procesó, devuelve la venta original.
 *   2. `SELECT … FOR UPDATE` sobre `existencias_sucursal` de los SKU vendidos.
 *   3. Verifica stock suficiente (409 si no alcanza).
 *   4. Genera el folio consecutivo, descuenta stock e inserta venta + detalle.
 * Las rebajas (precio fijo, precio mínimo y % máximo de la sucursal) se validan antes.
 */
import {
  ErrorValidacion,
  asegurarAccesoSucursal,
  asegurarPermiso,
  asegurarStockSuficiente,
  asegurarValido,
  asegurarVentaDevolvible,
  calcularTotalesVenta,
  cantidadesPorCalzado,
  describirCalzado,
  ESTADOS_VENTA,
  pesosACentavos,
  validarDevolucion,
  validarRebajasVenta,
  validarVenta,
  type Calzado,
  type DetalleVenta,
  type EstadoVenta,
  type MetodoPago,
  type Venta,
} from '../../../dominio/index.js';
import type { FiltrosVentas, Paginacion, RangoFechas } from '../../puertos/index.js';
import {
  configuracionDe,
  existeOFalla,
  instanteOperacion,
  operacionPrevia,
  paginado,
  sucursalOperativa,
  texto,
  textoOpcional,
  type ContextoOperacion,
  type DependenciasPos,
  type ListadoPaginado,
  type OpcionesOperacion,
  type ResultadoRegistro,
} from './dependencias.js';
import { ventaADto, ventaConTicket, type VentaConTicket } from './dtos.js';

export interface ConsultaVentas {
  folio?: string;
  estado?: string;
  vendedor_id?: string;
  desde?: Date;
  hasta?: Date;
}

interface LineaEntrada {
  calzado_id: string;
  cantidad: number;
  precio_final: number;
}

export class GestionVentas {
  constructor(private readonly deps: DependenciasPos) {}

  async registrar(
    contexto: ContextoOperacion,
    entrada: unknown,
    opciones: OpcionesOperacion = {},
  ): Promise<ResultadoRegistro<VentaConTicket>> {
    const { actor } = contexto;
    asegurarPermiso(actor, 'ventas.registrar');
    asegurarValido(validarVenta(entrada));
    const datos = entrada as Record<string, unknown>;
    const { pos, folios, uuid, transacciones } = this.deps;
    const operacionUuid = textoOpcional(datos['operacion_offline_uuid']);

    // Reenvío de una operación ya registrada: se devuelve la original sin volver a validarla.
    const yaRegistrada = operacionUuid ? await this.deps.sincronizacion.buscarOperacionProcesada(operacionUuid) : null;
    if (yaRegistrada && yaRegistrada.tipo === 'VENTA') {
      return { datos: await this.#ventaExistente(actor, yaRegistrada.entidad_id), duplicada: true };
    }

    const sucursal = await sucursalOperativa(this.deps, contexto);
    const lineas = (datos['detalles'] as LineaEntrada[]).map((linea) => ({
      calzado_id: linea.calzado_id,
      cantidad: linea.cantidad,
      precio_final: pesosACentavos(linea.precio_final),
    }));
    const clienteId = textoOpcional(datos['cliente_id']);
    if (clienteId && !(await this.deps.clientes.buscarClientePorId(clienteId))) {
      throw new ErrorValidacion('Revisa los campos marcados.', { cliente_id: ['El cliente seleccionado no existe.'] });
    }

    // Reglas de precio: fijo sin rebaja, nunca bajo el precio mínimo ni más allá del % de la sucursal.
    const calzados = await pos.buscarCalzados(lineas.map((linea) => linea.calzado_id));
    const calzadosPorId = new Map<string, Calzado>(calzados.map((calzado) => [calzado.id, calzado]));
    const configuracion = await configuracionDe(this.deps, sucursal.id);
    asegurarValido(validarRebajasVenta(lineas, calzadosPorId, configuracion));

    const instante = instanteOperacion(this.deps, opciones);

    const resultado = await transacciones.ejecutar(async (tx): Promise<{ venta: Venta; duplicada: boolean }> => {
      const previa = await operacionPrevia(this.deps, tx, operacionUuid, 'VENTA');
      if (previa) {
        return { venta: existeOFalla(await pos.buscarVentaParaActualizar(tx, previa.entidad_id), 'La venta no existe.'), duplicada: true };
      }

      const requeridas = cantidadesPorCalzado(lineas);
      const existencias = await pos.bloquearExistencias(tx, sucursal.id, [...requeridas.keys()]);
      lineas.forEach((linea, indice) => {
        const calzado = calzadosPorId.get(linea.calzado_id);
        asegurarStockSuficiente(existencias.get(linea.calzado_id) ?? 0, requeridas.get(linea.calzado_id) ?? 0, {
          campo: `detalles[${indice}].cantidad`,
          ...(calzado && { descripcion: describirCalzado(calzado) }),
        });
      });

      const ventaId = uuid.generar();
      const detalles: DetalleVenta[] = lineas.map((linea) => {
        const precioPublico = calzadosPorId.get(linea.calzado_id)?.precio_publico ?? linea.precio_final;
        return {
          id: uuid.generar(),
          venta_id: ventaId,
          calzado_id: linea.calzado_id,
          cantidad: linea.cantidad,
          precio_publico: precioPublico,
          precio_final: linea.precio_final,
          importe: linea.precio_final * linea.cantidad,
        };
      });
      const totales = calcularTotalesVenta(detalles);
      const folio = await folios.siguienteFolio(tx, 'VENTA', sucursal, instante);

      for (const [calzadoId, cantidad] of requeridas) {
        await pos.ajustarExistencia(tx, sucursal.id, calzadoId, -cantidad);
      }
      const venta = await pos.insertarVenta(tx, {
        id: ventaId,
        folio,
        sucursal_id: sucursal.id,
        vendedor_id: actor.empleado_id,
        cliente_id: clienteId,
        metodo_pago: datos['metodo_pago'] as MetodoPago,
        ...totales,
        estado: 'COMPLETADA',
        operacion_offline_uuid: operacionUuid,
        fecha: instante,
        devuelta_en: null,
        devuelta_por: null,
        motivo_devolucion: null,
        detalles,
      });
      return { venta, duplicada: false };
    });

    if (resultado.duplicada) {
      return { datos: await this.#ventaExistente(actor, resultado.venta.id), duplicada: true };
    }
    return { datos: ventaConTicket(resultado.venta, sucursal, calzadosPorId), duplicada: false };
  }

  /** Venta ya registrada con su ticket (reimpresión tras un reenvío offline). */
  async #ventaExistente(actor: ContextoOperacion['actor'], ventaId: string): Promise<VentaConTicket> {
    const { pos } = this.deps;
    const venta = existeOFalla(await pos.buscarVentaPorId(ventaId), 'La venta no existe.');
    asegurarAccesoSucursal(actor, venta.sucursal_id);
    const sucursal = existeOFalla(await pos.buscarSucursal(venta.sucursal_id), 'La sucursal no existe.');
    const calzados = await pos.buscarCalzados(venta.detalles.map((detalle) => detalle.calzado_id));
    return ventaConTicket(venta, sucursal, new Map(calzados.map((calzado) => [calzado.id, calzado])));
  }

  async listar(
    { actor, sucursalActiva }: ContextoOperacion,
    consulta: ConsultaVentas,
    paginacion: Paginacion,
  ): Promise<ListadoPaginado<Venta>> {
    asegurarPermiso(actor, 'ventas.consultar');
    const filtros: FiltrosVentas = { alcance: sucursalActiva };
    if (consulta.folio?.trim()) filtros.folio = consulta.folio.trim();
    if (consulta.estado !== undefined) {
      if (!(ESTADOS_VENTA as readonly string[]).includes(consulta.estado)) {
        throw new ErrorValidacion('Revisa los filtros.', { estado: [`Debe ser uno de: ${ESTADOS_VENTA.join(', ')}.`] });
      }
      filtros.estado = consulta.estado as EstadoVenta;
    }
    if (consulta.vendedor_id) filtros.vendedor_id = consulta.vendedor_id;
    if (consulta.desde || consulta.hasta) {
      const rango: RangoFechas = {
        desde: consulta.desde ?? new Date(0),
        hasta: consulta.hasta ?? this.deps.reloj.ahora(),
      };
      if (rango.desde > rango.hasta) {
        throw new ErrorValidacion('Revisa los filtros.', { desde: ['La fecha inicial debe ser anterior a la final.'] });
      }
      filtros.rango = rango;
    }
    const resultado = await this.deps.pos.listarVentas(filtros, paginacion);
    return paginado(resultado, paginacion, ventaADto);
  }

  async obtener({ actor }: ContextoOperacion, ventaId: string): Promise<Venta> {
    asegurarPermiso(actor, 'ventas.consultar');
    const venta = existeOFalla(await this.deps.pos.buscarVentaPorId(ventaId), 'La venta no existe.');
    asegurarAccesoSucursal(actor, venta.sucursal_id);
    return ventaADto(venta);
  }

  /**
   * Devolución TOTAL (v1), una sola vez. En una transacción: bloquea la venta, verifica que
   * no esté devuelta, reintegra cada unidad al stock de la sucursal de la venta y la marca
   * DEVUELTA con `devuelta_en`, que es lo que el corte de caja descuenta ese día.
   */
  async devolver({ actor }: ContextoOperacion, ventaId: string, entrada: unknown): Promise<Venta> {
    asegurarPermiso(actor, 'ventas.devolver');
    asegurarValido(validarDevolucion(entrada));
    const motivo = texto((entrada as Record<string, unknown>)['motivo']);
    const { pos, reloj, transacciones } = this.deps;

    const devuelta = await transacciones.ejecutar(async (tx) => {
      const venta = existeOFalla(await pos.buscarVentaParaActualizar(tx, ventaId), 'La venta no existe.');
      asegurarAccesoSucursal(actor, venta.sucursal_id);
      asegurarVentaDevolvible(venta);

      const unidades = cantidadesPorCalzado(venta.detalles);
      await pos.bloquearExistencias(tx, venta.sucursal_id, [...unidades.keys()]);
      for (const [calzadoId, cantidad] of unidades) {
        await pos.ajustarExistencia(tx, venta.sucursal_id, calzadoId, cantidad);
      }
      return pos.marcarVentaDevuelta(tx, ventaId, {
        devuelta_en: reloj.ahora(),
        devuelta_por: actor.empleado_id,
        motivo_devolucion: motivo,
      });
    });
    return ventaADto(devuelta);
  }
}
