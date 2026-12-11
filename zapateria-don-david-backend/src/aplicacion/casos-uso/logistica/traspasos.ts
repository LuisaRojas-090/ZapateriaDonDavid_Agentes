/**
 * Traspasos entre sucursales (agente 07).
 *
 *   GET   /api/traspasos                 DUENO · GERENTE · ALMACENISTA (sucursal como origen o destino)
 *   POST  /api/traspasos                 DUENO · GERENTE · ALMACENISTA → PENDIENTE, sin mover stock (201)
 *   PATCH /api/traspasos/:id/autorizar   DUENO · GERENTE (solo de su sucursal origen)
 *   PATCH /api/traspasos/:id/rechazar    DUENO · GERENTE (solo de su sucursal origen)
 *
 * Autorizar, en UNA transacción:
 *   1. `SELECT … FOR UPDATE` del traspaso: debe seguir PENDIENTE (409 si ya se resolvió).
 *   2. `SELECT … FOR UPDATE` de la existencia en ORIGEN y en DESTINO (orden estable de
 *      sucursal_id para no interbloquear dos autorizaciones cruzadas).
 *   3. Verifica stock suficiente en origen (409), descuenta en origen y abona en destino.
 *   4. Marca AUTORIZADO con `autorizador_id` y `fecha_resolucion`.
 */
import {
  ESTADOS_TRASPASO,
  ErrorPermisos,
  ErrorValidacion,
  asegurarPermiso,
  asegurarPuedeResolverTraspaso,
  asegurarStockSuficiente,
  asegurarTransicionTraspaso,
  asegurarValido,
  describirCalzado,
  tieneAlcanceGlobal,
  validarRechazoTraspaso,
  validarSolicitudTraspaso,
  type Traspaso,
} from '../../../dominio/index.js';
import type { FiltrosTraspasos, Paginacion } from '../../puertos/index.js';
import {
  alcanceConsulta,
  enumConsulta,
  existeOFalla,
  paginado,
  texto,
  type ContextoOperacion,
  type DependenciasLogistica,
  type ListadoPaginado,
} from './dependencias.js';

export interface ConsultaTraspasos {
  sucursal_id?: string;
  estado?: string;
}

export class GestionTraspasos {
  constructor(private readonly deps: DependenciasLogistica) {}

  /**
   * Solicitud: valida origen ≠ destino, sucursales activas, calzado activo y stock suficiente
   * en origen al momento de pedir. Inserta PENDIENTE sin tocar existencias. GERENTE y
   * ALMACENISTA solo solicitan traspasos en los que participa su sucursal.
   */
  async solicitar({ actor }: ContextoOperacion, entrada: unknown): Promise<Traspaso> {
    asegurarPermiso(actor, 'traspasos.solicitar');
    asegurarValido(validarSolicitudTraspaso(entrada));
    const datos = entrada as Record<string, unknown>;
    const origenId = texto(datos['sucursal_origen_id']);
    const destinoId = texto(datos['sucursal_destino_id']);
    const calzadoId = texto(datos['calzado_id']);
    const cantidad = datos['cantidad'] as number;

    if (!tieneAlcanceGlobal(actor.rol) && actor.sucursal_id !== origenId && actor.sucursal_id !== destinoId) {
      throw new ErrorPermisos('Solo puedes solicitar traspasos en los que participe tu sucursal.');
    }

    const { logistica, uuid, reloj, transacciones } = this.deps;
    const [origenActiva, destinoActiva, calzado] = await Promise.all([
      logistica.existeSucursalActiva(origenId),
      logistica.existeSucursalActiva(destinoId),
      logistica.buscarCalzado(calzadoId),
    ]);
    const errores: Record<string, string[]> = {};
    if (!origenActiva) errores['sucursal_origen_id'] = ['La sucursal origen no existe o está inactiva.'];
    if (!destinoActiva) errores['sucursal_destino_id'] = ['La sucursal destino no existe o está inactiva.'];
    if (!calzado || !calzado.activo) errores['calzado_id'] = ['El calzado seleccionado no existe o está dado de baja.'];
    if (!calzado || Object.keys(errores).length > 0) throw new ErrorValidacion('Revisa los campos marcados.', errores);

    return transacciones.ejecutar(async (tx) => {
      // Se bloquea solo para leer un valor consistente; el stock se mueve hasta autorizar.
      const disponible = await logistica.bloquearExistencia(tx, origenId, calzadoId);
      asegurarStockSuficiente(disponible, cantidad, { campo: 'cantidad', descripcion: describirCalzado(calzado) });
      return logistica.insertarTraspaso(tx, {
        id: uuid.generar(),
        sucursal_origen_id: origenId,
        sucursal_destino_id: destinoId,
        calzado_id: calzadoId,
        cantidad,
        solicitante_id: actor.empleado_id,
        autorizador_id: null,
        estado: 'PENDIENTE',
        motivo_rechazo: null,
        fecha_solicitud: reloj.ahora(),
        fecha_resolucion: null,
      });
    });
  }

  async autorizar({ actor }: ContextoOperacion, traspasoId: string): Promise<Traspaso> {
    // 403 antes de revelar si el traspaso existe (p. ej. un Almacenista).
    asegurarPermiso(actor, 'traspasos.resolver');
    const { logistica, reloj, transacciones } = this.deps;

    return transacciones.ejecutar(async (tx) => {
      const traspaso = existeOFalla(await logistica.buscarTraspasoParaActualizar(tx, traspasoId), 'El traspaso no existe.');
      asegurarPuedeResolverTraspaso(actor, traspaso);
      asegurarTransicionTraspaso(traspaso, 'AUTORIZADO');
      if (!(await logistica.existeSucursalActiva(traspaso.sucursal_destino_id))) {
        throw new ErrorValidacion('La sucursal destino ya no está activa; rechaza el traspaso.');
      }

      const { sucursal_origen_id: origenId, sucursal_destino_id: destinoId, calzado_id: calzadoId, cantidad } = traspaso;
      const existencias = new Map<string, number>();
      for (const sucursalId of [origenId, destinoId].sort()) {
        existencias.set(sucursalId, await logistica.bloquearExistencia(tx, sucursalId, calzadoId));
      }
      const calzado = await logistica.buscarCalzado(calzadoId);
      asegurarStockSuficiente(existencias.get(origenId) ?? 0, cantidad, {
        campo: 'cantidad',
        ...(calzado && { descripcion: `${describirCalzado(calzado)} en la sucursal origen` }),
      });

      await logistica.ajustarExistencia(tx, origenId, calzadoId, -cantidad);
      await logistica.ajustarExistencia(tx, destinoId, calzadoId, cantidad);
      return logistica.resolverTraspaso(tx, traspasoId, {
        estado: 'AUTORIZADO',
        autorizador_id: actor.empleado_id,
        fecha_resolucion: reloj.ahora(),
        motivo_rechazo: null,
      });
    });
  }

  /** Rechazo con `motivo_rechazo` obligatorio; no altera existencias. */
  async rechazar({ actor }: ContextoOperacion, traspasoId: string, entrada: unknown): Promise<Traspaso> {
    asegurarPermiso(actor, 'traspasos.resolver');
    asegurarValido(validarRechazoTraspaso(entrada));
    const motivo = texto((entrada as Record<string, unknown>)['motivo_rechazo']);
    const { logistica, reloj, transacciones } = this.deps;

    return transacciones.ejecutar(async (tx) => {
      const traspaso = existeOFalla(await logistica.buscarTraspasoParaActualizar(tx, traspasoId), 'El traspaso no existe.');
      asegurarPuedeResolverTraspaso(actor, traspaso);
      asegurarTransicionTraspaso(traspaso, 'RECHAZADO');
      return logistica.resolverTraspaso(tx, traspasoId, {
        estado: 'RECHAZADO',
        autorizador_id: actor.empleado_id,
        fecha_resolucion: reloj.ahora(),
        motivo_rechazo: motivo,
      });
    });
  }

  /** Detalle de un traspaso. Fuera del Dueño, solo si participa la sucursal propia. */
  async obtener({ actor }: ContextoOperacion, traspasoId: string): Promise<Traspaso> {
    asegurarPermiso(actor, 'traspasos.solicitar');
    const traspaso = existeOFalla(await this.deps.logistica.buscarTraspasoPorId(traspasoId), 'El traspaso no existe.');
    if (
      !tieneAlcanceGlobal(actor.rol) &&
      traspaso.sucursal_origen_id !== actor.sucursal_id &&
      traspaso.sucursal_destino_id !== actor.sucursal_id
    ) {
      throw new ErrorPermisos('Solo puedes consultar traspasos en los que participa tu sucursal.');
    }
    return traspaso;
  }

  async listar(
    contexto: ContextoOperacion,
    consulta: ConsultaTraspasos,
    paginacion: Paginacion,
  ): Promise<ListadoPaginado<Traspaso>> {
    asegurarPermiso(contexto.actor, 'traspasos.solicitar');
    const filtros: FiltrosTraspasos = { alcance: alcanceConsulta(contexto, consulta.sucursal_id) };
    const estado = enumConsulta(consulta.estado, ESTADOS_TRASPASO, 'estado');
    if (estado) filtros.estado = estado;
    const resultado = await this.deps.logistica.listarTraspasos(filtros, paginacion);
    return paginado(resultado, paginacion, (traspaso) => traspaso);
  }
}
