/**
 * Corte de caja diario (agente 08).
 *
 *   GET  /api/caja/corte?fecha=&sucursal_id=   DUENO · GERENTE → vista previa en tiempo real
 *   POST /api/caja/corte/cerrar                DUENO · GERENTE → instantánea auditada (201)
 *
 * Alcance: el Gerente solo ve y cierra su sucursal (403 si pide otra). El Dueño elige con
 * `sucursal_id` o `X-Sucursal-Activa`; sin ninguna obtiene el CONSOLIDADO (una fila por
 * sucursal + totales). Cerrar siempre exige una sucursal concreta: `cortes_caja` guarda un
 * corte por sucursal y día (`uq_cortes_sucursal_dia`, duplicado → 409).
 *
 * El día es el de negocio en America/Mexico_City (por omisión, hoy) y no puede ser futuro.
 */
import {
  ErrorConflictoNegocio,
  ErrorRecursoNoEncontrado,
  ErrorValidacion,
  FORMATOS,
  asegurarPermiso,
  asegurarValido,
  validarConsultaCorte,
  type FechaCalendario,
} from '../../../dominio/index.js';
import {
  alcanceConsulta,
  fechaCalendarioConsulta,
  hoy,
  type ContextoOperacion,
  type DependenciasReportes,
} from './dependencias.js';
import {
  consolidarMovimientos,
  corteSucursalADto,
  totalesADto,
  totalesCorte,
  type CorteCajaRespuesta,
  type CorteSucursalDto,
} from './dtos.js';

export interface ConsultaCorte {
  fecha?: string;
  sucursal_id?: string;
}

export class GestionCaja {
  constructor(private readonly deps: DependenciasReportes) {}

  /** Día del corte: el pedido (válido y no futuro) o el de hoy. */
  #diaCorte(fecha: unknown): FechaCalendario {
    asegurarValido(validarConsultaCorte(fecha === undefined || fecha === null || fecha === '' ? {} : { fecha }));
    const dia = fechaCalendarioConsulta(fecha, 'fecha');
    const diaActual = hoy(this.deps);
    if (!dia) return diaActual;
    if (dia > diaActual) {
      throw new ErrorValidacion('Revisa los campos marcados.', { fecha: ['No se puede consultar ni cerrar un día futuro.'] });
    }
    return dia;
  }

  async #asegurarSucursal(sucursalId: string): Promise<void> {
    if (!(await this.deps.reportes.existeSucursal(sucursalId))) {
      throw new ErrorRecursoNoEncontrado('La sucursal no existe.');
    }
  }

  async consultar(contexto: ContextoOperacion, consulta: ConsultaCorte): Promise<CorteCajaRespuesta> {
    asegurarPermiso(contexto.actor, 'caja.corte');
    const dia = this.#diaCorte(consulta.fecha);
    const alcance = alcanceConsulta(contexto, consulta.sucursal_id);
    if (alcance) await this.#asegurarSucursal(alcance);

    const { reportes } = this.deps;
    const [movimientos, cerrados] = await Promise.all([
      reportes.calcularMovimientosCaja(alcance, dia),
      reportes.listarCortesCerrados(alcance, dia),
    ]);
    const cerradosPorSucursal = new Map(cerrados.map((corte) => [corte.sucursal_id, corte]));
    const sucursales: CorteSucursalDto[] = movimientos.map((m) =>
      corteSucursalADto(m, cerradosPorSucursal.get(m.sucursal_id) ?? null),
    );
    const sucursalesCerradas = sucursales.filter((s) => s.estado === 'CERRADO').length;

    return {
      fecha: dia,
      vista: alcance ? 'SUCURSAL' : 'CONSOLIDADO',
      sucursal_id: alcance,
      sucursales,
      totales: {
        ...totalesADto(consolidarMovimientos(dia, movimientos)),
        sucursales_cerradas: sucursalesCerradas,
        sucursales_abiertas: sucursales.length - sucursalesCerradas,
      },
    };
  }

  /**
   * Cierre en UNA transacción: recalcula los movimientos con el cliente de la transacción y
   * guarda la instantánea. Si otro cierre de la misma sucursal y día gana la carrera, la
   * restricción única responde 409 y no queda nada a medias.
   */
  async cerrar(contexto: ContextoOperacion, entrada: unknown): Promise<CorteSucursalDto> {
    asegurarPermiso(contexto.actor, 'caja.corte');
    const datos = (typeof entrada === 'object' && entrada !== null ? entrada : {}) as Record<string, unknown>;
    const dia = this.#diaCorte(datos['fecha']);

    const solicitada = datos['sucursal_id'];
    if (solicitada !== undefined && solicitada !== null && (typeof solicitada !== 'string' || !FORMATOS.uuid.test(solicitada))) {
      throw new ErrorValidacion('Revisa los campos marcados.', { sucursal_id: ['Identificador inválido.'] });
    }
    const sucursalId = alcanceConsulta(contexto, typeof solicitada === 'string' ? solicitada : undefined);
    if (!sucursalId) {
      throw new ErrorValidacion('Elige la sucursal cuyo corte vas a cerrar.', {
        sucursal_id: ['El corte se cierra por sucursal; la vista consolidada no se puede cerrar.'],
      });
    }
    await this.#asegurarSucursal(sucursalId);

    const { reportes, uuid, reloj, transacciones } = this.deps;
    if (await reportes.buscarCorteCerrado(sucursalId, dia)) {
      throw new ErrorConflictoNegocio('El corte de caja de esta sucursal para ese día ya fue cerrado.');
    }

    return transacciones.ejecutar(async (tx) => {
      const [movimientos] = await reportes.calcularMovimientosCaja(sucursalId, dia, tx);
      if (!movimientos) throw new ErrorRecursoNoEncontrado('La sucursal no existe.');
      const corte = await reportes.guardarCorte(tx, {
        id: uuid.generar(),
        sucursal_id: sucursalId,
        usuario_id: contexto.actor.empleado_id,
        fecha_corte: dia,
        ...totalesCorte(movimientos),
        cerrado_en: reloj.ahora(),
      });
      return corteSucursalADto(movimientos, corte);
    });
  }
}
