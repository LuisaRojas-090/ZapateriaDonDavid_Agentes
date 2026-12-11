/**
 * Movimientos de almacén (agente 07). DUENO, GERENTE y ALMACENISTA.
 *
 *   GET  /api/movimientos-almacen   bitácora por sucursal, tipo, calzado y fechas
 *   POST /api/movimientos-almacen   ENTRADA | MERMA | DANADO | CAMBIO_TALLA (201; 200 si el
 *                                   UUID offline ya existía)
 *
 * Registro, en UNA transacción:
 *   1. (offline) bloquea el UUID y, si ya se procesó, devuelve el movimiento original.
 *   2. `SELECT … FOR UPDATE` de las existencias afectadas (orden estable de calzado_id).
 *   3. MERMA / DANADO / CAMBIO_TALLA: verifica stock suficiente en origen (409 si no alcanza).
 *   4. Ajusta existencias (origen y, en CAMBIO_TALLA, destino) e inserta el movimiento con
 *      el usuario responsable y la marca de tiempo.
 */
import {
  ErrorConflictoNegocio,
  ErrorValidacion,
  TIPOS_MOVIMIENTO,
  asegurarAccesoSucursal,
  asegurarPermiso,
  asegurarStockSuficiente,
  asegurarValido,
  describirCalzado,
  efectoMovimientoEnStock,
  movimientoRestaStock,
  tieneAlcanceGlobal,
  validarCambioTalla,
  validarMovimientoAlmacen,
  type Calzado,
  type MovimientoAlmacen,
  type TipoMovimiento,
} from '../../../dominio/index.js';
import type { FiltrosMovimientos, Paginacion } from '../../puertos/index.js';
import {
  alcanceConsulta,
  enumConsulta,
  existeOFalla,
  instanteOperacion,
  paginado,
  rangoConsulta,
  texto,
  textoOpcional,
  type ContextoOperacion,
  type DependenciasLogistica,
  type ListadoPaginado,
  type OpcionesMovimiento,
} from './dependencias.js';

export interface ConsultaMovimientos {
  sucursal_id?: string;
  tipo?: string;
  calzado_id?: string;
  desde?: Date;
  hasta?: Date;
}

/** Resultado de un registro idempotente: `duplicada` si el UUID offline ya existía. */
export interface ResultadoMovimiento {
  datos: MovimientoAlmacen;
  duplicada: boolean;
}

export class GestionMovimientos {
  constructor(private readonly deps: DependenciasLogistica) {}

  async registrar(
    contexto: ContextoOperacion,
    entrada: unknown,
    opciones: OpcionesMovimiento = {},
  ): Promise<ResultadoMovimiento> {
    const { actor } = contexto;
    asegurarPermiso(actor, 'movimientos.registrar');
    const datos = (typeof entrada === 'object' && entrada !== null ? entrada : {}) as Record<string, unknown>;
    const operacionUuid = textoOpcional(datos['operacion_offline_uuid']);

    // Reenvío de una operación ya registrada: se devuelve la original sin volver a validarla.
    const yaRegistrada = operacionUuid ? await this.deps.sincronizacion.buscarOperacionProcesada(operacionUuid) : null;
    if (yaRegistrada) {
      if (yaRegistrada.tipo !== 'MOVIMIENTO_ALMACEN') {
        throw new ErrorConflictoNegocio('El identificador de operación offline ya se usó para otra operación.');
      }
      return { datos: await this.#movimientoExistente(contexto, yaRegistrada.entidad_id), duplicada: true };
    }

    asegurarValido(validarMovimientoAlmacen(entrada));
    const { logistica, uuid, transacciones } = this.deps;
    const tipo = datos['tipo'] as TipoMovimiento;
    const cantidad = datos['cantidad'] as number;
    const motivo = texto(datos['motivo']);
    const sucursalId = await this.#sucursalDelMovimiento(contexto, textoOpcional(datos['sucursal_id']));

    const origen = await this.#calzadoActivo(texto(datos['calzado_id']), 'calzado_id');
    let destino: Calzado | null = null;
    if (tipo === 'CAMBIO_TALLA') {
      destino = await this.#calzadoActivo(texto(datos['calzado_destino_id']), 'calzado_destino_id');
      const error = validarCambioTalla(origen, destino);
      if (error) throw new ErrorValidacion('Revisa los campos marcados.', { calzado_destino_id: [error] });
    }

    const efecto = efectoMovimientoEnStock(tipo, cantidad);
    const instante = instanteOperacion(this.deps, opciones);

    return transacciones.ejecutar(async (tx): Promise<ResultadoMovimiento> => {
      if (operacionUuid) {
        const previa = await this.deps.sincronizacion.buscarOperacionProcesadaParaActualizar(tx, operacionUuid);
        if (previa) {
          if (previa.tipo !== 'MOVIMIENTO_ALMACEN') {
            throw new ErrorConflictoNegocio('El identificador de operación offline ya se usó para otra operación.');
          }
          const original = existeOFalla(await logistica.buscarMovimientoPorId(previa.entidad_id), 'El movimiento no existe.');
          return { datos: original, duplicada: true };
        }
      }

      // Bloqueo en orden estable de calzado_id: dos movimientos cruzados no se interbloquean.
      const bloqueados = [origen.id, ...(destino ? [destino.id] : [])].sort();
      const existencias = new Map<string, number>();
      for (const calzadoId of bloqueados) {
        existencias.set(calzadoId, await logistica.bloquearExistencia(tx, sucursalId, calzadoId));
      }
      if (movimientoRestaStock(tipo)) {
        asegurarStockSuficiente(existencias.get(origen.id) ?? 0, cantidad, {
          campo: 'cantidad',
          descripcion: describirCalzado(origen),
        });
      }

      await logistica.ajustarExistencia(tx, sucursalId, origen.id, efecto.origen);
      if (destino) await logistica.ajustarExistencia(tx, sucursalId, destino.id, efecto.destino);

      const movimiento = await logistica.insertarMovimiento(tx, {
        id: uuid.generar(),
        sucursal_id: sucursalId,
        calzado_id: origen.id,
        calzado_destino_id: destino?.id ?? null,
        usuario_id: actor.empleado_id,
        tipo,
        cantidad,
        motivo,
        fecha: instante,
        operacion_offline_uuid: operacionUuid,
      });
      return { datos: movimiento, duplicada: false };
    });
  }

  async listar(
    contexto: ContextoOperacion,
    consulta: ConsultaMovimientos,
    paginacion: Paginacion,
  ): Promise<ListadoPaginado<MovimientoAlmacen>> {
    asegurarPermiso(contexto.actor, 'movimientos.registrar');
    const filtros: FiltrosMovimientos = { alcance: alcanceConsulta(contexto, consulta.sucursal_id) };
    const tipo = enumConsulta(consulta.tipo, TIPOS_MOVIMIENTO, 'tipo');
    if (tipo) filtros.tipo = tipo;
    if (consulta.calzado_id) filtros.calzado_id = consulta.calzado_id;
    const rango = rangoConsulta(this.deps, consulta.desde, consulta.hasta);
    if (rango) filtros.rango = rango;
    const resultado = await this.deps.logistica.listarMovimientos(filtros, paginacion);
    return paginado(resultado, paginacion, (movimiento) => movimiento);
  }

  /**
   * Sucursal donde se aplica el movimiento: `sucursal_id` del cuerpo (solo el Dueño puede
   * nombrar otra) o la sucursal activa de la petición. Debe existir y estar activa.
   */
  async #sucursalDelMovimiento(contexto: ContextoOperacion, solicitada: string | null): Promise<string> {
    const { actor } = contexto;
    if (solicitada) asegurarAccesoSucursal(actor, solicitada);
    const sucursalId = solicitada ?? contexto.sucursalActiva;
    if (!sucursalId) {
      throw new ErrorValidacion(
        tieneAlcanceGlobal(actor.rol)
          ? 'Selecciona la sucursal del movimiento (campo sucursal_id o cabecera X-Sucursal-Activa).'
          : 'Tu cuenta no tiene una sucursal asignada.',
      );
    }
    if (!(await this.deps.logistica.existeSucursalActiva(sucursalId))) {
      throw new ErrorValidacion('Revisa los campos marcados.', { sucursal_id: ['La sucursal no existe o está inactiva.'] });
    }
    return sucursalId;
  }

  async #calzadoActivo(calzadoId: string, campo: string): Promise<Calzado> {
    const calzado = await this.deps.logistica.buscarCalzado(calzadoId);
    if (!calzado || !calzado.activo) {
      throw new ErrorValidacion('Revisa los campos marcados.', {
        [campo]: ['El calzado seleccionado no existe o está dado de baja.'],
      });
    }
    return calzado;
  }

  async #movimientoExistente(contexto: ContextoOperacion, movimientoId: string): Promise<MovimientoAlmacen> {
    const movimiento = existeOFalla(await this.deps.logistica.buscarMovimientoPorId(movimientoId), 'El movimiento no existe.');
    asegurarAccesoSucursal(contexto.actor, movimiento.sucursal_id);
    return movimiento;
  }
}
