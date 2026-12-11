/**
 * Panel principal (agente 05-dashboard) · ruta `/panel-principal`.
 *
 * Indicadores, barras de progreso lineales y tablas de pendientes adaptados al rol y a la sucursal activa.
 * Por requerimiento del cliente NO se usa ninguna gráfica estadística: solo `TarjetaKpi`, `BarraProgreso` y `Tabla`.
 * Vendedor y Almacenista nunca reciben datos financieros restringidos (caja, costos, consolidados).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { ArticuloInventario } from '@/aplicacion';
import {
  ETIQUETAS_ROL,
  ETIQUETAS_TIPO_MOVIMIENTO,
  REGLAS_NEGOCIO,
  describirCalzado,
  hoy,
  tieneAccesoGlobal,
  type Apartado,
  type DesgloseCaja,
  type Empleado,
  type Id,
  type MovimientoAlmacen,
  type RolUsuario,
  type Traspaso,
  type ValoresResolucionTraspaso,
  type Venta,
} from '@/dominio';
import { casosUso } from '@/infraestructura/contenedor';
import {
  Alerta,
  Badge,
  BadgeEstado,
  BarraProgreso,
  Boton,
  EstadoVacio,
  ModalConfirmacionDestructiva,
  Selector,
  SkeletonLoader,
  Tabla,
  Tarjeta,
  TarjetaKpi,
  formatearFechaHora,
  formatearMoneda,
  formatearNumero,
  useToast,
  type ColumnaTabla,
} from '@/presentacion/componentes/ui';
import { useSesionActiva } from '@/presentacion/contexto/ContextoAutenticacion';

const TODAS = '__todas__';

// ---------------------------------------------------------------------------
// Matriz de visibilidad por rol
// ---------------------------------------------------------------------------

interface AccesoDirecto {
  etiqueta: string;
  ruta: string;
  icono: string;
}

const ACCESOS_VENTA: AccesoDirecto[] = [
  { etiqueta: '+ Nuevo Cobro', ruta: '/punto-venta', icono: 'point_of_sale' },
  { etiqueta: '+ Nuevo Apartado', ruta: '/gestion-apartados', icono: 'bookmark_add' },
  { etiqueta: 'Consultar Inventario', ruta: '/inventario-precios', icono: 'inventory_2' },
];

const ACCESOS_DIRECTOS: Record<RolUsuario, AccesoDirecto[]> = {
  DUENO: [
    { etiqueta: 'Corte de Caja e Informes', ruta: '/caja-informes', icono: 'receipt_long' },
    { etiqueta: 'Gestionar Sucursales', ruta: '/gestion-sucursales', icono: 'storefront' },
    { etiqueta: 'Administrar Empleados', ruta: '/gestion-empleados', icono: 'badge' },
  ],
  GERENTE: ACCESOS_VENTA,
  VENDEDOR: ACCESOS_VENTA,
  ALMACENISTA: [
    { etiqueta: '+ Registrar Movimiento', ruta: '/movimientos-almacen', icono: 'swap_vert' },
    { etiqueta: '+ Solicitar Traspaso', ruta: '/traspasos-sucursales', icono: 'local_shipping' },
    // El catálogo se mantiene desde el inventario privado (visibilidad, ofertas e imágenes); `/catalogo` es la vista pública.
    { etiqueta: 'Actualizar Catálogo', ruta: '/inventario-precios', icono: 'inventory' },
  ],
};

/** Qué bloques del panel puede ver cada rol. */
const VISIBILIDAD: Record<RolUsuario, { finanzas: boolean; apartados: boolean; traspasosAutorizar: boolean; ventas: boolean; almacen: boolean }> = {
  DUENO: { finanzas: true, apartados: true, traspasosAutorizar: true, ventas: true, almacen: false },
  GERENTE: { finanzas: true, apartados: true, traspasosAutorizar: true, ventas: true, almacen: false },
  VENDEDOR: { finanzas: false, apartados: true, traspasosAutorizar: false, ventas: true, almacen: false },
  ALMACENISTA: { finanzas: false, apartados: false, traspasosAutorizar: false, ventas: false, almacen: true },
};

// ---------------------------------------------------------------------------
// Carga de datos
// ---------------------------------------------------------------------------

interface DatosPanel {
  ventas: Venta[];
  caja: DesgloseCaja | null;
  apartados: Apartado[];
  traspasos: Traspaso[];
  movimientos: MovimientoAlmacen[];
  inventario: ArticuloInventario[];
  nombresClientes: Map<Id, string>;
}

const VACIO: DatosPanel = {
  ventas: [],
  caja: null,
  apartados: [],
  traspasos: [],
  movimientos: [],
  inventario: [],
  nombresClientes: new Map(),
};

function sumarDesgloses(lista: DesgloseCaja[]): DesgloseCaja | null {
  if (lista.length === 0) return null;
  return lista.reduce((a, d) => {
    const r = { ...a };
    for (const k of Object.keys(d) as (keyof DesgloseCaja)[]) r[k] = Math.round((a[k] + d[k]) * 100) / 100;
    return r;
  });
}

async function cargarPanel(actor: Empleado, sucursalId: Id | null, sucursalesIds: Id[]): Promise<DatosPanel> {
  const v = VISIBILIDAD[actor.rol];
  const fecha = hoy();
  const sucursalesCaja = sucursalId ? [sucursalId] : sucursalesIds;

  const [ventas, caja, apartados, traspasos, movimientos, inventario, clientes] = await Promise.all([
    v.ventas
      ? casosUso.ventas.listar.ejecutar(actor, {
          sucursal_id: sucursalId,
          desde: fecha,
          hasta: fecha,
          vendedor_id: actor.rol === 'VENDEDOR' ? actor.id : null,
        })
      : [],
    v.finanzas
      ? Promise.all(sucursalesCaja.map((s) => casosUso.caja.obtenerPreCorte.ejecutar(actor, s, fecha))).then((pre) => sumarDesgloses(pre.map((p) => p.desglose)))
      : null,
    v.apartados ? casosUso.apartados.listar.ejecutar(actor, { sucursal_id: sucursalId, estado: 'VIGENTE' }) : [],
    v.traspasosAutorizar || v.almacen ? casosUso.traspasos.listar.ejecutar(actor, { sucursal_id: sucursalId, estado: 'PENDIENTE' }) : [],
    v.almacen ? casosUso.movimientos.listar.ejecutar(actor, { sucursal_id: sucursalId, desde: fecha, hasta: fecha }) : [],
    casosUso.inventario.listar.ejecutar(actor),
    v.apartados ? casosUso.clientes.listar.ejecutar(actor) : [],
  ]);

  return {
    ventas,
    caja,
    apartados,
    traspasos,
    movimientos,
    inventario,
    nombresClientes: new Map(clientes.map((c) => [c.id, c.nombre_completo] as const)),
  };
}

// ---------------------------------------------------------------------------
// Pantalla
// ---------------------------------------------------------------------------

export function PaginaPanelPrincipal() {
  const navegar = useNavigate();
  const toast = useToast();
  const { empleado, rol, sucursales, sucursalActivaId, sucursalActiva, cambiarSucursalActiva, tienePermiso } = useSesionActiva();
  const vis = VISIBILIDAD[rol];
  const esDueno = tieneAccesoGlobal(rol);
  const sucursalConsulta = esDueno ? sucursalActivaId : empleado.sucursal_id;

  const [datos, setDatos] = useState<DatosPanel>(VACIO);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [aRechazar, setARechazar] = useState<Traspaso | null>(null);
  const [motivoRechazo, setMotivoRechazo] = useState('');

  const idsSucursales = useMemo(() => sucursales.filter((s) => s.activa !== false).map((s) => s.id), [sucursales]);

  const recargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      setDatos(await cargarPanel(empleado, sucursalConsulta, idsSucursales));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo cargar el panel.');
    } finally {
      setCargando(false);
    }
  }, [empleado, sucursalConsulta, idsSucursales]);

  useEffect(() => {
    void recargar();
  }, [recargar]);

  // Datos derivados -------------------------------------------------------
  const nombreSucursal = useCallback((id: Id) => sucursales.find((s) => s.id === id)?.nombre ?? id, [sucursales]);
  const calzadoPorId = useMemo(() => new Map(datos.inventario.map((a) => [a.calzado.id, a] as const)), [datos.inventario]);
  const describir = useCallback((id: Id) => {
    const a = calzadoPorId.get(id);
    return a ? describirCalzado(a.calzado) : id;
  }, [calzadoPorId]);

  const totalVentas = datos.ventas.reduce((s, v) => s + v.total, 0);
  const paresVendidos = datos.ventas.reduce((s, v) => s + v.detalles.reduce((p, d) => p + d.cantidad, 0), 0);
  const saldoPorCobrar = datos.apartados.reduce((s, a) => s + a.saldo_restante, 0);
  const totalAbonado = datos.apartados.reduce((s, a) => s + a.total_abonado, 0);
  const totalApartado = datos.apartados.reduce((s, a) => s + a.precio_total, 0);

  /** Existencias de la sucursal consultada (o todas para el consolidado del Dueño). */
  const existencias = useMemo(
    () => datos.inventario.flatMap((a) => a.existencias.filter((e) => !sucursalConsulta || e.sucursal_id === sucursalConsulta)),
    [datos.inventario, sucursalConsulta],
  );
  const paresDisponibles = existencias.reduce((s, e) => s + e.cantidad, 0);
  const paresApartados = existencias.reduce((s, e) => s + e.cantidad_apartada, 0);
  const modelosConExistencia = new Set(existencias.filter((e) => e.cantidad > 0).map((e) => e.calzado_id)).size;

  const disponibilidadPorSucursal = useMemo(() => {
    const ids = sucursalConsulta ? [sucursalConsulta] : idsSucursales;
    return ids.map((id) => {
      const propias = datos.inventario.flatMap((a) => a.existencias.filter((e) => e.sucursal_id === id));
      const optimo = propias.filter((e) => e.cantidad > REGLAS_NEGOCIO.EXISTENCIA_BAJA).length;
      const bajo = propias.filter((e) => e.cantidad > 0 && e.cantidad <= REGLAS_NEGOCIO.EXISTENCIA_BAJA).length;
      const agotado = propias.filter((e) => e.cantidad === 0).length;
      return { id, total: propias.length, optimo, bajo, agotado };
    });
  }, [datos.inventario, sucursalConsulta, idsSucursales]);

  const traspasosEntrantes = datos.traspasos.filter((t) => sucursalConsulta && t.sucursal_destino_id === sucursalConsulta).length;
  const traspasosSalientes = datos.traspasos.length - traspasosEntrantes;

  // Acciones ----------------------------------------------------------------
  async function resolver(t: Traspaso, decision: 'AUTORIZADO' | 'RECHAZADO', motivo = '') {
    try {
      await casosUso.traspasos.resolver.ejecutar(empleado, t.id, { decision, motivo_rechazo: motivo } as ValoresResolucionTraspaso);
      toast.exito(decision === 'AUTORIZADO' ? 'Traspaso autorizado' : 'Traspaso rechazado', t.folio);
      await recargar();
    } catch (e) {
      toast.error('No se pudo resolver el traspaso', e instanceof Error ? e.message : undefined);
    }
  }

  // Columnas ----------------------------------------------------------------
  const colTraspasos: ColumnaTabla<Traspaso>[] = [
    { clave: 'folio', encabezado: 'Folio', celda: (t) => t.folio, principal: true },
    { clave: 'origen', encabezado: 'Origen', celda: (t) => nombreSucursal(t.sucursal_origen_id) },
    { clave: 'destino', encabezado: 'Destino', celda: (t) => nombreSucursal(t.sucursal_destino_id) },
    { clave: 'calzado', encabezado: 'Modelo / talla', celda: (t) => describir(t.calzado_id) },
    { clave: 'cantidad', encabezado: 'Cantidad', numerica: true, celda: (t) => formatearNumero(t.cantidad) },
    { clave: 'solicitante', encabezado: 'Solicitante', celda: (t) => (t.solicitante_id === empleado.id ? 'Tú' : t.solicitante_id) },
    { clave: 'fecha', encabezado: 'Solicitado', celda: (t) => formatearFechaHora(t.fecha_solicitud), ocultarEnMovil: true },
  ];

  const colApartados: ColumnaTabla<Apartado>[] = [
    { clave: 'folio', encabezado: 'Folio', celda: (a) => a.folio, principal: true },
    { clave: 'cliente', encabezado: 'Cliente', celda: (a) => datos.nombresClientes.get(a.cliente_id) ?? '—' },
    { clave: 'calzado', encabezado: 'Calzado reservado', celda: (a) => describir(a.calzado_id) },
    { clave: 'abonado', encabezado: 'Abonado', numerica: true, celda: (a) => formatearMoneda(a.total_abonado, { conCodigo: false }) },
    { clave: 'saldo', encabezado: 'Saldo restante', numerica: true, celda: (a) => formatearMoneda(a.saldo_restante, { conCodigo: false }) },
    {
      clave: 'avance',
      encabezado: 'Avance',
      ancho: 'w-40',
      celda: (a) => <BarraProgreso valor={a.total_abonado} maximo={a.precio_total} tamano="sm" />,
    },
  ];

  const colVentas: ColumnaTabla<Venta>[] = [
    { clave: 'folio', encabezado: 'Folio', celda: (v) => v.folio, principal: true },
    { clave: 'hora', encabezado: 'Fecha y hora', celda: (v) => formatearFechaHora(v.fecha) },
    ...(esDueno && !sucursalConsulta ? [{ clave: 'sucursal', encabezado: 'Sucursal', celda: (v: Venta) => nombreSucursal(v.sucursal_id) }] : []),
    { clave: 'pares', encabezado: 'Pares', numerica: true, celda: (v) => formatearNumero(v.detalles.reduce((p, d) => p + d.cantidad, 0)) },
    { clave: 'total', encabezado: 'Total', numerica: true, celda: (v) => formatearMoneda(v.total, { conCodigo: false }) },
    {
      clave: 'estado',
      encabezado: 'Estado',
      celda: (v) => (v.pendiente_sincronizacion ? <BadgeEstado estado="PENDIENTE_SINCRONIZACION" tamano="sm" /> : <Badge tono="exito" tamano="sm">Registrada</Badge>),
    },
  ];

  const colMovimientos: ColumnaTabla<MovimientoAlmacen>[] = [
    { clave: 'hora', encabezado: 'Fecha y hora', celda: (m) => formatearFechaHora(m.fecha), principal: true },
    { clave: 'tipo', encabezado: 'Tipo', celda: (m) => ETIQUETAS_TIPO_MOVIMIENTO[m.tipo] },
    { clave: 'calzado', encabezado: 'Calzado', celda: (m) => describir(m.calzado_id) },
    { clave: 'cantidad', encabezado: 'Cantidad', numerica: true, celda: (m) => formatearNumero(m.cantidad) },
    { clave: 'motivo', encabezado: 'Motivo', celda: (m) => m.motivo, ocultarEnMovil: true },
    { clave: 'usuario', encabezado: 'Responsable', celda: (m) => (m.usuario_id === empleado.id ? 'Tú' : m.usuario_id) },
  ];

  const ultimasVentas = [...datos.ventas].sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, 8);
  const ultimosMovimientos = [...datos.movimientos].sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, 8);
  const apartadosRecientes = [...datos.apartados].sort((a, b) => b.fecha_creacion.localeCompare(a.fecha_creacion)).slice(0, 6);

  // KPIs por rol ---------------------------------------------------------------
  function renderKpis() {
    if (rol === 'DUENO' || rol === 'GERENTE') {
      return (
        <>
          <TarjetaKpi etiqueta="Ventas del día" icono="payments" valor={formatearMoneda(totalVentas, { conCodigo: false })} detalle={`${datos.ventas.length} ventas · ${paresVendidos} pares`} />
          <TarjetaKpi
            etiqueta="Corte de caja acumulado"
            icono="point_of_sale"
            tono="exito"
            valor={formatearMoneda(datos.caja?.total_neto ?? 0, { conCodigo: false })}
            detalle={
              datos.caja
                ? `Efectivo ${formatearMoneda(datos.caja.efectivo_esperado, { conCodigo: false })} · Transf./otros ${formatearMoneda(
                    datos.caja.total_neto - datos.caja.efectivo_esperado,
                    { conCodigo: false },
                  )}`
                : 'Sin movimientos de caja'
            }
          />
          <TarjetaKpi
            etiqueta="Apartados activos"
            icono="bookmark"
            tono="acento"
            valor={formatearNumero(datos.apartados.length)}
            detalle={`Saldo por cobrar ${formatearMoneda(saldoPorCobrar, { conCodigo: false })}`}
          />
          <TarjetaKpi
            etiqueta="Traspasos por autorizar"
            icono="local_shipping"
            tono={datos.traspasos.length > 0 ? 'advertencia' : 'primario'}
            valor={
              <span className="flex items-center gap-2">
                {formatearNumero(datos.traspasos.length)}
                {datos.traspasos.length > 0 && <Badge tono="advertencia" punto>Requiere atención</Badge>}
              </span>
            }
          />
        </>
      );
    }
    if (rol === 'VENDEDOR') {
      return (
        <>
          <TarjetaKpi etiqueta="Mis ventas del turno" icono="payments" valor={formatearMoneda(totalVentas, { conCodigo: false })} detalle={`${datos.ventas.length} ventas · ${paresVendidos} pares`} />
          <TarjetaKpi etiqueta="Apartados vigentes en tienda" icono="bookmark" tono="acento" valor={formatearNumero(datos.apartados.length)} detalle="Listos para abono o liquidación" />
          <TarjetaKpi etiqueta="Modelos disponibles en sucursal" icono="inventory_2" tono="exito" valor={formatearNumero(paresDisponibles)} detalle={`${modelosConExistencia} artículos con existencia`} />
        </>
      );
    }
    return (
      <>
        <TarjetaKpi etiqueta="Existencia física total" icono="warehouse" valor={formatearNumero(paresDisponibles + paresApartados)} detalle={`${paresDisponibles} disponibles · ${paresApartados} apartados`} />
        <TarjetaKpi
          etiqueta="Traspasos pendientes"
          icono="local_shipping"
          tono={datos.traspasos.length > 0 ? 'advertencia' : 'primario'}
          valor={formatearNumero(datos.traspasos.length)}
          detalle={`${traspasosEntrantes} entrantes · ${traspasosSalientes} salientes`}
        />
        <TarjetaKpi
          etiqueta="Movimientos registrados hoy"
          icono="swap_vert"
          tono="acento"
          valor={formatearNumero(datos.movimientos.length)}
          detalle={`${datos.movimientos.filter((m) => m.tipo === 'ENTRADA').length} entradas · ${datos.movimientos.filter((m) => m.tipo !== 'ENTRADA').length} mermas/ajustes`}
        />
      </>
    );
  }

  return (
    <main className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6">
      {/* Cabecera con accesos directos */}
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-sm text-slate-500">Hola, {empleado.nombre_completo}</p>
          <h1 className="text-2xl font-bold text-slate-900">Panel principal</h1>
          <div className="mt-2 flex flex-wrap gap-2">
            <Badge tono="primario">{ETIQUETAS_ROL[rol]}</Badge>
            <Badge tono="neutro" icono="storefront">
              {sucursalActiva?.nombre ?? (sucursalConsulta ? nombreSucursal(sucursalConsulta) : 'Consolidado de todas las sucursales')}
            </Badge>
          </div>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          {esDueno && (
            <Selector
              className="sm:w-64"
              etiqueta="Vista"
              valor={sucursalActivaId ?? TODAS}
              onCambio={(v) => cambiarSucursalActiva(!v || v === TODAS ? null : v)}
              opciones={[{ valor: TODAS, etiqueta: 'Consolidado (todas)' }, ...sucursales.map((s) => ({ valor: s.id, etiqueta: s.nombre }))]}
            />
          )}
          <nav aria-label="Accesos directos" className="flex flex-wrap gap-2">
            {ACCESOS_DIRECTOS[rol].map((a, i) => (
              <Boton key={a.ruta} variante={i === 0 ? 'primario' : 'secundario'} iconoInicio={a.icono} onClick={() => navegar(a.ruta)}>
                {a.etiqueta}
              </Boton>
            ))}
          </nav>
        </div>
      </header>

      {error && (
        <Alerta tono="error" titulo="No pudimos cargar el panel" acciones={<Boton variante="secundario" iconoInicio="refresh" onClick={recargar}>Reintentar</Boton>}>
          {error}
        </Alerta>
      )}

      {/* KPIs */}
      {cargando ? (
        <SkeletonLoader variante="kpi" filas={rol === 'DUENO' || rol === 'GERENTE' ? 4 : 3} etiqueta="Cargando indicadores…" />
      ) : (
        <section aria-label="Indicadores" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {renderKpis()}
        </section>
      )}

      {/* Barras de progreso (sin gráficas estadísticas) */}
      <div className="grid gap-6 lg:grid-cols-2">
        {vis.apartados && (
          <Tarjeta titulo="Liquidación de apartados vigentes" subtitulo="Abonado contra precio total" icono="savings">
            {cargando ? (
              <SkeletonLoader variante="lista" filas={2} />
            ) : datos.apartados.length === 0 ? (
              <EstadoVacio compacto icono="bookmark_border" titulo="Sin apartados vigentes" />
            ) : (
              <div className="space-y-4">
                <BarraProgreso
                  etiqueta="Avance global"
                  valor={totalAbonado}
                  maximo={totalApartado}
                  tamano="lg"
                  detalle={`${formatearMoneda(totalAbonado, { conCodigo: false })} de ${formatearMoneda(totalApartado, { conCodigo: false })}`}
                />
                {apartadosRecientes.slice(0, 4).map((a) => (
                  <BarraProgreso key={a.id} etiqueta={`${a.folio} · ${datos.nombresClientes.get(a.cliente_id) ?? 'Cliente'}`} valor={a.total_abonado} maximo={a.precio_total} tamano="sm" />
                ))}
              </div>
            )}
          </Tarjeta>
        )}

        <Tarjeta titulo="Disponibilidad de inventario" subtitulo={`Stock bajo: ${REGLAS_NEGOCIO.EXISTENCIA_BAJA} pares o menos`} icono="inventory">
          {cargando ? (
            <SkeletonLoader variante="lista" filas={2} />
          ) : disponibilidadPorSucursal.every((d) => d.total === 0) ? (
            <EstadoVacio compacto icono="inventory_2" titulo="Sin existencias registradas" />
          ) : (
            <div className="space-y-5">
              {disponibilidadPorSucursal.map((d) => (
                <div key={d.id}>
                  <BarraProgreso etiqueta={nombreSucursal(d.id)} valor={d.optimo} maximo={d.total} umbrales="stock" />
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Badge tono="exito" tamano="sm">Óptimo {d.optimo}</Badge>
                    <BadgeEstado estado="STOCK_BAJO" etiqueta={`Stock bajo ${d.bajo}`} tamano="sm" />
                    <BadgeEstado estado="AGOTADO" etiqueta={`Agotado ${d.agotado}`} tamano="sm" />
                  </div>
                </div>
              ))}
            </div>
          )}
        </Tarjeta>
      </div>

      {/* Traspasos pendientes */}
      {(vis.traspasosAutorizar || vis.almacen) && (
        <Tarjeta sinRelleno titulo={vis.traspasosAutorizar ? 'Traspasos pendientes de autorización' : 'Traspasos pendientes'} icono="local_shipping">
          <div className="p-4">
            <Tabla
              titulo="Traspasos pendientes"
              columnas={colTraspasos}
              filas={datos.traspasos}
              obtenerClave={(t) => t.id}
              cargando={cargando}
              vacio={<EstadoVacio compacto icono="task_alt" titulo="No hay traspasos pendientes" subtitulo="Todas las solicitudes están resueltas." />}
              acciones={
                vis.traspasosAutorizar && tienePermiso('traspasos.resolver')
                  ? (t) => (
                      <>
                        <Boton tamano="sm" iconoInicio="check" onClick={() => resolver(t, 'AUTORIZADO')}>
                          Aprobar
                        </Boton>
                        <Boton
                          tamano="sm"
                          variante="peligro"
                          iconoInicio="close"
                          onClick={() => {
                            setMotivoRechazo('');
                            setARechazar(t);
                          }}
                        >
                          Rechazar
                        </Boton>
                      </>
                    )
                  : undefined
              }
            />
          </div>
        </Tarjeta>
      )}

      {/* Apartados con saldo pendiente */}
      {vis.apartados && (
        <Tarjeta
          sinRelleno
          titulo="Apartados con saldo pendiente"
          icono="bookmark"
          acciones={
            <Boton tamano="sm" variante="fantasma" iconoFin="arrow_forward" onClick={() => navegar('/gestion-apartados')}>
              Ver todos
            </Boton>
          }
        >
          <div className="p-4">
            <Tabla
              titulo="Apartados recientes"
              columnas={colApartados}
              filas={apartadosRecientes}
              obtenerClave={(a) => a.id}
              cargando={cargando}
              alSeleccionarFila={() => navegar('/gestion-apartados')}
              vacio={<EstadoVacio compacto icono="bookmark_border" titulo="Sin apartados con saldo" subtitulo="No hay reservas vigentes en este momento." />}
            />
          </div>
        </Tarjeta>
      )}

      {/* Bitácora del día */}
      <Tarjeta sinRelleno titulo={vis.almacen ? 'Últimos movimientos de inventario' : rol === 'VENDEDOR' ? 'Mis ventas del turno' : 'Ventas del día'} icono="history">
        <div className="p-4">
          {vis.almacen ? (
            <Tabla
              titulo="Movimientos de hoy"
              columnas={colMovimientos}
              filas={ultimosMovimientos}
              obtenerClave={(m) => m.id}
              cargando={cargando}
              vacio={<EstadoVacio compacto icono="swap_vert" titulo="Sin movimientos hoy" subtitulo="Aún no se registran entradas, mermas ni ajustes." />}
            />
          ) : (
            <Tabla
              titulo="Ventas de hoy"
              columnas={colVentas}
              filas={ultimasVentas}
              obtenerClave={(v) => v.id}
              cargando={cargando}
              vacio={<EstadoVacio compacto icono="receipt_long" titulo="Sin ventas hoy" subtitulo="Las ventas del turno aparecerán aquí." />}
            />
          )}
        </div>
      </Tarjeta>

      <ModalConfirmacionDestructiva
        abierto={aRechazar !== null}
        alCerrar={() => setARechazar(null)}
        titulo="Rechazar traspaso"
        descripcion={aRechazar ? `El traspaso ${aRechazar.folio} quedará rechazado y no moverá inventario.` : ''}
        textoConfirmar="Rechazar"
        confirmacionDeshabilitada={motivoRechazo.trim().length < 5}
        alConfirmar={async () => {
          if (!aRechazar) return;
          await resolver(aRechazar, 'RECHAZADO', motivoRechazo.trim());
          setARechazar(null);
        }}
      >
        <label className="block text-sm font-medium text-slate-700">
          Motivo del rechazo
          <textarea
            className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-sm focus:border-brand-primary-500 focus:outline-none focus:ring-2 focus:ring-brand-primary-200"
            rows={3}
            value={motivoRechazo}
            onChange={(e) => setMotivoRechazo(e.target.value)}
            placeholder="Mínimo 5 caracteres"
          />
        </label>
      </ModalConfirmacionDestructiva>
    </main>
  );
}
