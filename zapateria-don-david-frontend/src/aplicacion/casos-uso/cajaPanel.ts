import {
  ESQUEMA_CORTE_CAJA,
  ESQUEMA_FILTROS_INFORME,
  REGLAS_NEGOCIO,
  TIPOS_INFORME,
  aCentavos,
  calcularDesgloseCaja,
  exigirAccesoSucursal,
  exigirPermiso,
  hoy,
  moneda,
  sucursalDeConsulta,
  tieneAccesoGlobal,
  tienePermiso,
  unoDeEstricto,
  type CorteCaja,
  type DesgloseCaja,
  type Empleado,
  type FechaCorta,
  type Id,
  type InformeTabular,
  type Repositorios,
  type ValoresCorteCaja,
  type ValoresFiltrosInforme,
} from '@/dominio';
import { exigirValido, textoOpcional } from '../comun';

type DepsCaja = Pick<Repositorios, 'caja' | 'ventas' | 'apartados' | 'informes' | 'sucursales'>;

export interface PreCorte {
  sucursal_id: Id;
  fecha_corte: FechaCorta;
  desglose: DesgloseCaja;
  /** Corte ya cerrado para esa sucursal y fecha, si existe. */
  corte_cerrado: CorteCaja | null;
}

async function calcularPreCorte(repos: DepsCaja, sucursalId: Id, fecha: FechaCorta): Promise<PreCorte> {
  const periodo = { sucursal_id: sucursalId, desde: fecha, hasta: fecha };
  const [ventas, abonos, devoluciones, corte] = await Promise.all([
    repos.ventas.listar(periodo),
    repos.apartados.listarAbonos(periodo),
    repos.ventas.listarDevoluciones({ ...periodo, estado: 'AUTORIZADA' }),
    repos.caja.obtenerCorte(sucursalId, fecha),
  ]);
  return { sucursal_id: sucursalId, fecha_corte: fecha, desglose: calcularDesgloseCaja(ventas, abonos, devoluciones), corte_cerrado: corte };
}

/** Desglose calculado del día por forma de pago, antes de contar el efectivo. */
export class ObtenerPreCorte {
  constructor(private readonly repos: DepsCaja) {}

  ejecutar(actor: Empleado, sucursalId: Id, fecha: FechaCorta = hoy()): Promise<PreCorte> {
    exigirPermiso(actor, 'caja.corte');
    exigirAccesoSucursal(actor, sucursalId);
    return calcularPreCorte(this.repos, sucursalId, fecha);
  }
}

/** F16 · Cierra el corte de caja del día (uno por sucursal y fecha). */
export class CerrarCorteCaja {
  constructor(private readonly repos: DepsCaja) {}

  async ejecutar(actor: Empleado, valores: ValoresCorteCaja): Promise<CorteCaja> {
    exigirPermiso(actor, 'caja.corte');
    if (valores.sucursal_id) exigirAccesoSucursal(actor, valores.sucursal_id);
    const fecha = valores.fecha_corte || hoy();
    const pre = valores.sucursal_id ? await calcularPreCorte(this.repos, valores.sucursal_id, fecha) : null;
    exigirValido(ESQUEMA_CORTE_CAJA, valores, {
      hoy: hoy(),
      efectivo_esperado: pre?.desglose.efectivo_esperado ?? 0,
      corte_existente: pre?.corte_cerrado !== null && pre?.corte_cerrado !== undefined,
    });
    return this.repos.caja.cerrarCorte({
      sucursal_id: valores.sucursal_id,
      usuario_id: actor.id,
      fecha_corte: fecha,
      efectivo_contado: moneda(valores.efectivo_contado),
      observaciones: textoOpcional(valores.observaciones),
    });
  }
}

export class ListarCortesCaja {
  constructor(private readonly repos: DepsCaja) {}

  ejecutar(actor: Empleado, filtro: { sucursal_id?: Id | null; desde?: FechaCorta; hasta?: FechaCorta } = {}): Promise<CorteCaja[]> {
    exigirPermiso(actor, 'caja.corte');
    return this.repos.caja.listarCortes({ ...filtro, sucursal_id: sucursalDeConsulta(actor, filtro.sucursal_id) });
  }
}

/** F17 · Informes tabulares. El Gerente queda fijo en su sucursal; el Dueño puede ver todas. */
export class GenerarInforme {
  constructor(private readonly repos: DepsCaja) {}

  async ejecutar(actor: Empleado, valores: ValoresFiltrosInforme): Promise<InformeTabular> {
    exigirPermiso(actor, 'informes.ver');
    const sucursal = tieneAccesoGlobal(actor.rol) ? textoOpcional(valores.sucursal_id) : actor.sucursal_id;
    exigirValido(ESQUEMA_FILTROS_INFORME, valores, { hoy: hoy() });
    return this.repos.informes.generar({
      tipo_informe: unoDeEstricto(valores.tipo_informe, TIPOS_INFORME, 'tipo_informe'),
      fecha_inicio: valores.fecha_inicio,
      fecha_fin: valores.fecha_fin,
      sucursal_id: sucursal,
      vendedor_id: textoOpcional(valores.vendedor_id),
    });
  }
}

// ===========================================================================
// Panel principal (resumen por rol para el agente 05-dashboard)
// ===========================================================================

type DepsPanel = Pick<Repositorios, 'ventas' | 'apartados' | 'traspasos' | 'calzado' | 'sincronizacion'>;

export interface ResumenPanel {
  /** Sucursal del resumen; `null` = todas (Dueño). */
  sucursal_id: Id | null;
  ventas_hoy: { numero: number; total: number; pares: number } | null;
  apartados_vigentes: number | null;
  apartados_por_vencer: number | null;
  traspasos_pendientes: number | null;
  devoluciones_pendientes: number | null;
  existencias_bajas: number | null;
  operaciones_sin_sincronizar: number;
}

/** Indicadores del panel. Cada dato es `null` si el rol no tiene permiso de verlo. */
export class ObtenerResumenPanel {
  constructor(private readonly repos: DepsPanel) {}

  async ejecutar(actor: Empleado): Promise<ResumenPanel> {
    exigirPermiso(actor, 'panel.ver');
    const sucursal = sucursalDeConsulta(actor);
    const fecha = hoy();
    const puede = (p: Parameters<typeof tienePermiso>[1]) => tienePermiso(actor.rol, p);

    const [ventas, apartados, traspasos, devoluciones, existencias, pendientes] = await Promise.all([
      puede('ventas.ver') ? this.repos.ventas.listar({ sucursal_id: sucursal, desde: fecha, hasta: fecha }) : null,
      puede('apartados.ver') ? this.repos.apartados.listar({ sucursal_id: sucursal, estado: 'VIGENTE' }) : null,
      puede('traspasos.ver') ? this.repos.traspasos.listar({ sucursal_id: sucursal, estado: 'PENDIENTE' }) : null,
      puede('devoluciones.autorizar') ? this.repos.ventas.listarDevoluciones({ sucursal_id: sucursal, estado: 'PENDIENTE' }) : null,
      puede('inventario.ver') ? this.repos.calzado.listarExistencias(sucursal ? { sucursal_id: sucursal } : undefined) : null,
      this.repos.sincronizacion.listarPendientes(),
    ]);

    const limite = Date.now() + 3 * 86_400_000;
    return {
      sucursal_id: sucursal,
      ventas_hoy: ventas
        ? {
            numero: ventas.length,
            total: ventas.reduce((s, v) => s + aCentavos(v.total), 0) / 100,
            pares: ventas.reduce((s, v) => s + v.detalles.reduce((p, d) => p + d.cantidad, 0), 0),
          }
        : null,
      apartados_vigentes: apartados ? apartados.length : null,
      apartados_por_vencer: apartados ? apartados.filter((a) => new Date(a.fecha_limite).getTime() <= limite).length : null,
      traspasos_pendientes: traspasos ? traspasos.length : null,
      devoluciones_pendientes: devoluciones ? devoluciones.length : null,
      existencias_bajas: existencias ? existencias.filter((e) => e.cantidad <= REGLAS_NEGOCIO.EXISTENCIA_BAJA).length : null,
      operaciones_sin_sincronizar: pendientes.length,
    };
  }
}
