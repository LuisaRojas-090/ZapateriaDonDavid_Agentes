/**
 * Casos de uso de apartados y abonos (agente 06). DUENO, GERENTE y VENDEDOR.
 *
 *   GET   /api/apartados              por estado, cliente o folio (sucursal activa)
 *   GET   /api/apartados/:id          detalle con abonos
 *   POST  /api/apartados              abre un apartado de 1 unidad (201)
 *   POST  /api/apartados/:id/abonos   abono; con el saldo exacto pasa a LIQUIDADO (201)
 *   PATCH /api/apartados/:id/cancelar cancela y reintegra la unidad al stock
 *
 * Todo lo que mueve stock o dinero ocurre en UNA transacción con bloqueo de filas.
 */
import {
  ErrorValidacion,
  ESTADOS_APARTADO,
  UNIDADES_POR_APARTADO,
  asegurarAccesoSucursal,
  asegurarPermiso,
  asegurarStockSuficiente,
  asegurarTransicionApartado,
  asegurarValido,
  aplicarAbono,
  calcularAnticipoMinimo,
  calcularSaldoRestante,
  centavosAPesos,
  describirCalzado,
  tieneAlcanceGlobal,
  pesosACentavos,
  validarAbono,
  validarAnticipoInicial,
  validarApartado,
  validarCancelacionApartado,
  type AbonoApartado,
  type Apartado,
  type EstadoApartado,
  type MetodoPago,
} from '../../../dominio/index.js';
import type { AbonoConContexto, FiltrosAbonos, FiltrosApartados, Paginacion } from '../../puertos/index.js';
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
import { apartadoADto, type ApartadoDto } from './dtos.js';

export interface ConsultaApartados {
  folio?: string;
  cliente_id?: string;
  estado?: string;
}

/** Fecha límite "AAAA-MM-DD" → fin de ese día en America/Mexico_City (UTC−6, sin horario de verano). */
function finDelDiaNegocio(fecha: string): Date {
  return new Date(`${fecha.slice(0, 10)}T23:59:59.999-06:00`);
}

/** Filtro de fecha: `AAAA-MM-DD` → inicio o fin de ese día del negocio; instante ISO tal cual. */
function limiteDelDia(valor: string | undefined, extremo: 'inicio' | 'fin', campo: string): Date | undefined {
  if (valor === undefined) return undefined;
  const fecha = /^\d{4}-\d{2}-\d{2}$/.test(valor)
    ? new Date(`${valor}T${extremo === 'inicio' ? '00:00:00.000' : '23:59:59.999'}-06:00`)
    : new Date(valor);
  if (Number.isNaN(fecha.getTime())) {
    throw new ErrorValidacion('Revisa los filtros.', { [campo]: ['Debe ser una fecha válida (AAAA-MM-DD).'] });
  }
  return fecha;
}

export type AbonoConContextoDto = Omit<AbonoConContexto, 'monto'> & { monto: number };

export class GestionApartados {
  constructor(private readonly deps: DependenciasPos) {}

  /**
   * Abre un apartado. Valida que el anticipo cubra el % mínimo de la sucursal y, en una
   * transacción: bloquea la existencia, descuenta 1 unidad, genera el folio, crea el
   * apartado y registra el anticipo como su primer abono.
   */
  async crear(
    contexto: ContextoOperacion,
    entrada: unknown,
    opciones: OpcionesOperacion = {},
  ): Promise<ResultadoRegistro<ApartadoDto>> {
    const { actor } = contexto;
    asegurarPermiso(actor, 'apartados.gestionar');
    const datos = (typeof entrada === 'object' && entrada !== null ? entrada : {}) as Record<string, unknown>;
    const operacionUuid = textoOpcional(datos['operacion_offline_uuid']);
    const repetida = await this.#siYaExiste(contexto, operacionUuid, 'APARTADO');
    if (repetida) return repetida;

    const { pos, folios, uuid, transacciones } = this.deps;
    const instante = instanteOperacion(this.deps, opciones);
    asegurarValido(validarApartado(entrada, instante));
    const sucursal = await sucursalOperativa(this.deps, contexto);

    const clienteId = texto(datos['cliente_id']);
    const calzadoId = texto(datos['calzado_id']);
    const errores: Record<string, string[]> = {};
    const [cliente, calzados] = await Promise.all([
      this.deps.clientes.buscarClientePorId(clienteId),
      pos.buscarCalzados([calzadoId]),
    ]);
    const calzado = calzados[0];
    if (!cliente) errores['cliente_id'] = ['El cliente seleccionado no existe.'];
    if (!calzado) errores['calzado_id'] = ['El calzado seleccionado no existe o está dado de baja.'];
    if (!cliente || !calzado) throw new ErrorValidacion('Revisa los campos marcados.', errores);

    // El apartado se pacta al precio al público vigente.
    const precioTotal = calzado.precio_publico;
    const anticipo = pesosACentavos(datos['anticipo'] as number);
    const { pct_anticipo_minimo } = await configuracionDe(this.deps, sucursal.id);
    const errorAnticipo = validarAnticipoInicial(precioTotal, anticipo, pct_anticipo_minimo);
    if (errorAnticipo) throw new ErrorValidacion('Revisa los campos marcados.', { anticipo: [errorAnticipo] });

    const fechaLimite = textoOpcional(datos['fecha_limite']);
    const metodoPago = datos['metodo_pago'] as MetodoPago;

    const resultado = await transacciones.ejecutar(async (tx): Promise<{ apartado: Apartado; duplicada: boolean }> => {
      const previa = await operacionPrevia(this.deps, tx, operacionUuid, 'APARTADO');
      if (previa) {
        const original = existeOFalla(await pos.buscarApartadoParaActualizar(tx, previa.entidad_id), 'El apartado no existe.');
        return { apartado: original, duplicada: true };
      }

      const existencias = await pos.bloquearExistencias(tx, sucursal.id, [calzado.id]);
      asegurarStockSuficiente(existencias.get(calzado.id) ?? 0, UNIDADES_POR_APARTADO, {
        campo: 'calzado_id',
        descripcion: describirCalzado(calzado),
      });

      const apartadoId = uuid.generar();
      const saldo = calcularSaldoRestante(precioTotal, anticipo);
      const folio = await folios.siguienteFolio(tx, 'APARTADO', sucursal, instante);
      await pos.ajustarExistencia(tx, sucursal.id, calzado.id, -UNIDADES_POR_APARTADO);

      const primerAbono: AbonoApartado = {
        id: uuid.generar(),
        apartado_id: apartadoId,
        monto: anticipo,
        metodo_pago: metodoPago,
        usuario_id: actor.empleado_id,
        fecha: instante,
        operacion_offline_uuid: null,
      };
      const apartado = await pos.insertarApartado(
        tx,
        {
          id: apartadoId,
          folio,
          cliente_id: cliente.id,
          sucursal_id: sucursal.id,
          calzado_id: calzado.id,
          vendedor_id: actor.empleado_id,
          precio_total: precioTotal,
          anticipo_minimo: calcularAnticipoMinimo(precioTotal, pct_anticipo_minimo),
          total_abonado: anticipo,
          saldo_restante: saldo,
          // Un anticipo por el total liquida el apartado desde el inicio.
          estado: saldo === 0 ? 'LIQUIDADO' : 'VIGENTE',
          fecha_creacion: instante,
          fecha_limite: fechaLimite ? finDelDiaNegocio(fechaLimite) : null,
          cancelado_en: null,
          motivo_cancelacion: null,
          operacion_offline_uuid: operacionUuid,
          abonos: [],
        },
        primerAbono,
      );
      return { apartado, duplicada: false };
    });
    return { datos: apartadoADto(resultado.apartado), duplicada: resultado.duplicada };
  }

  /**
   * Abono: exige VIGENTE y `monto <= saldo_restante`. Con el saldo exacto el apartado pasa
   * a LIQUIDADO en la misma transacción (hallazgo 7.7).
   */
  async abonar(
    contexto: ContextoOperacion,
    apartadoId: string,
    entrada: unknown,
    opciones: OpcionesOperacion = {},
  ): Promise<ResultadoRegistro<ApartadoDto>> {
    const { actor } = contexto;
    asegurarPermiso(actor, 'apartados.gestionar');
    const datos = (typeof entrada === 'object' && entrada !== null ? entrada : {}) as Record<string, unknown>;
    const operacionUuid = textoOpcional(datos['operacion_offline_uuid']);
    const repetida = await this.#siYaExiste(contexto, operacionUuid, 'ABONO_APARTADO');
    if (repetida) return repetida;

    asegurarValido(validarAbono(entrada));
    const monto = pesosACentavos(datos['monto'] as number);
    const { pos, uuid, transacciones } = this.deps;
    const instante = instanteOperacion(this.deps, opciones);

    const resultado = await transacciones.ejecutar(async (tx): Promise<{ apartado: Apartado; duplicada: boolean }> => {
      const previa = await operacionPrevia(this.deps, tx, operacionUuid, 'ABONO_APARTADO');
      if (previa) {
        const original = await this.#apartadoDelAbono(previa.folio);
        return { apartado: original, duplicada: true };
      }
      const apartado = existeOFalla(await pos.buscarApartadoParaActualizar(tx, apartadoId), 'El apartado no existe.');
      asegurarAccesoSucursal(actor, apartado.sucursal_id);
      const efecto = aplicarAbono(apartado, monto);
      const abono: AbonoApartado = {
        id: uuid.generar(),
        apartado_id: apartado.id,
        monto,
        metodo_pago: datos['metodo_pago'] as MetodoPago,
        usuario_id: actor.empleado_id,
        fecha: instante,
        operacion_offline_uuid: operacionUuid,
      };
      return { apartado: await pos.registrarAbono(tx, abono, efecto), duplicada: false };
    });
    return { datos: apartadoADto(resultado.apartado), duplicada: resultado.duplicada };
  }

  /** Cancela un apartado VIGENTE y reintegra la unidad reservada en la MISMA transacción. */
  async cancelar({ actor }: ContextoOperacion, apartadoId: string, entrada: unknown): Promise<ApartadoDto> {
    asegurarPermiso(actor, 'apartados.gestionar');
    asegurarValido(validarCancelacionApartado(entrada));
    const motivo = texto((entrada as Record<string, unknown>)['motivo']);
    const { pos, reloj, transacciones } = this.deps;

    const cancelado = await transacciones.ejecutar(async (tx) => {
      const apartado = existeOFalla(await pos.buscarApartadoParaActualizar(tx, apartadoId), 'El apartado no existe.');
      asegurarAccesoSucursal(actor, apartado.sucursal_id);
      asegurarTransicionApartado(apartado, 'CANCELADO');
      await pos.bloquearExistencias(tx, apartado.sucursal_id, [apartado.calzado_id]);
      await pos.ajustarExistencia(tx, apartado.sucursal_id, apartado.calzado_id, UNIDADES_POR_APARTADO);
      return pos.cancelarApartado(tx, apartadoId, { cancelado_en: reloj.ahora(), motivo_cancelacion: motivo });
    });
    return apartadoADto(cancelado);
  }

  async listar(
    { actor, sucursalActiva }: ContextoOperacion,
    consulta: ConsultaApartados,
    paginacion: Paginacion,
  ): Promise<ListadoPaginado<ApartadoDto>> {
    asegurarPermiso(actor, 'apartados.gestionar');
    const filtros: FiltrosApartados = { alcance: sucursalActiva };
    if (consulta.folio?.trim()) filtros.folio = consulta.folio.trim();
    if (consulta.cliente_id) filtros.cliente_id = consulta.cliente_id;
    if (consulta.estado !== undefined) {
      if (!(ESTADOS_APARTADO as readonly string[]).includes(consulta.estado)) {
        throw new ErrorValidacion('Revisa los filtros.', { estado: [`Debe ser uno de: ${ESTADOS_APARTADO.join(', ')}.`] });
      }
      filtros.estado = consulta.estado as EstadoApartado;
    }
    const resultado = await this.deps.pos.listarApartados(filtros, paginacion);
    return paginado(resultado, paginacion, apartadoADto);
  }

  /**
   * Abonos (anticipos incluidos) para la caja y el detalle de apartados. El Dueño puede
   * pedir cualquier sucursal; los demás roles quedan en la suya (`sucursalActiva`).
   * `desde`/`hasta` como `AAAA-MM-DD` se interpretan como días completos del negocio.
   */
  async listarAbonos(
    { actor, sucursalActiva }: ContextoOperacion,
    consulta: { apartado_id?: string; sucursal_id?: string; desde?: string; hasta?: string },
  ): Promise<AbonoConContextoDto[]> {
    asegurarPermiso(actor, 'apartados.gestionar');
    const filtros: FiltrosAbonos = {
      alcance: tieneAlcanceGlobal(actor.rol) ? (consulta.sucursal_id ?? sucursalActiva) : sucursalActiva,
    };
    if (consulta.apartado_id) filtros.apartado_id = consulta.apartado_id;
    const desde = limiteDelDia(consulta.desde, 'inicio', 'desde');
    const hasta = limiteDelDia(consulta.hasta, 'fin', 'hasta');
    if (desde) filtros.desde = desde;
    if (hasta) filtros.hasta = hasta;
    if (desde && hasta && desde > hasta) {
      throw new ErrorValidacion('Revisa los filtros.', { desde: ['La fecha inicial debe ser anterior a la final.'] });
    }
    const abonos = await this.deps.pos.listarAbonos(filtros);
    return abonos.map((abono) => ({ ...abono, monto: centavosAPesos(abono.monto) }));
  }

  async obtener({ actor }: ContextoOperacion, apartadoId: string): Promise<ApartadoDto> {
    asegurarPermiso(actor, 'apartados.gestionar');
    const apartado = existeOFalla(await this.deps.pos.buscarApartadoPorId(apartadoId), 'El apartado no existe.');
    asegurarAccesoSucursal(actor, apartado.sucursal_id);
    return apartadoADto(apartado);
  }

  /** Reenvío de una operación ya registrada: devuelve el estado actual del apartado. */
  async #siYaExiste(
    { actor }: ContextoOperacion,
    operacionUuid: string | null,
    tipo: 'APARTADO' | 'ABONO_APARTADO',
  ): Promise<ResultadoRegistro<ApartadoDto> | null> {
    if (!operacionUuid) return null;
    const previa = await this.deps.sincronizacion.buscarOperacionProcesada(operacionUuid);
    if (!previa || previa.tipo !== tipo) return null;
    const apartado =
      tipo === 'APARTADO'
        ? existeOFalla(await this.deps.pos.buscarApartadoPorId(previa.entidad_id), 'El apartado no existe.')
        : await this.#apartadoDelAbono(previa.folio);
    asegurarAccesoSucursal(actor, apartado.sucursal_id);
    return { datos: apartadoADto(apartado), duplicada: true };
  }

  async #apartadoDelAbono(folio: string | null): Promise<Apartado> {
    const resultado = folio
      ? await this.deps.pos.listarApartados({ alcance: null, folio }, { pagina: 1, por_pagina: 1 })
      : { elementos: [] };
    return existeOFalla(resultado.elementos[0] ?? null, 'El apartado no existe.');
  }
}
