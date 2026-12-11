/**
 * Corte de Caja e Informes (agente 08-logistica) · ruta `/caja-informes`.
 *
 * - Corte diario por sucursal (`caja.obtenerPreCorte` / `caja.cerrarCorte`): desglose tabular por forma
 *   de pago (ventas, abonos de apartados y devoluciones), conteo de efectivo y comprobante imprimible.
 *   El Gerente ve solo su tienda; el Dueño elige una sucursal o el consolidado (solo lectura).
 * - Informes operativos con `caja.generarInforme`: SIEMPRE en tablas (sin gráficas web),
 *   exportables a CSV e imprimibles.
 *
 * Este archivo también expone utilidades compartidas por las pantallas del agente 08
 * (exportación CSV y nombres de empleados), porque no existe un exportador CSV en la librería UI.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { PreCorte } from '@/aplicacion';
import {
  ESQUEMA_CORTE_CAJA,
  ESQUEMA_FILTROS_INFORME,
  ETIQUETAS_INFORME,
  REGLAS_NEGOCIO,
  aCentavos,
  calcularDiferenciaCaja,
  hoy,
  numero,
  tieneAccesoGlobal,
  tienePermiso as rolTienePermiso,
  type ColumnaInforme,
  type CorteCaja,
  type DesgloseCaja,
  type Empleado,
  type FechaCorta,
  type FilaInforme,
  type Id,
  type InformeTabular,
  type Sucursal,
  type TipoColumnaInforme,
  type TipoInforme,
} from '@/dominio';
import { casosUso } from '@/infraestructura/contenedor';
import {
  ContenedorModulo,
  DatoDetalle,
  EncabezadoModulo,
  mensajeDeError,
  notificarErrorCasoUso,
  useCarga,
} from '@/presentacion/componentes/crud';
import {
  Alerta,
  Badge,
  BarraAccionesFormulario,
  Boton,
  CampoTexto,
  EstadoError,
  EstadoVacio,
  Formulario,
  Icono,
  Selector,
  SkeletonLoader,
  Tabla,
  Tarjeta,
  TarjetaKpi,
  ZonaImpresion,
  cx,
  formatearFecha,
  formatearFechaHora,
  formatearMoneda,
  formatearNumero,
  formatearPorcentaje,
  useFormularioReglas,
  useToast,
  type ColumnaTabla,
  type TicketImprimibleProps,
} from '@/presentacion/componentes/ui';
import { useSesionActiva } from '@/presentacion/contexto/ContextoAutenticacion';
import { ModalTicket } from './PaginaPuntoVenta';

// ===========================================================================
// Utilidades compartidas del agente 08: CSV y nombres de empleados
// ===========================================================================

export type ValorCsv = string | number | boolean | null | undefined;

/** Escapa un valor según RFC 4180: comillas dobles si contiene separador, comillas o saltos de línea. */
function celdaCsv(valor: ValorCsv): string {
  if (valor === null || valor === undefined) return '';
  const texto = typeof valor === 'number' ? (Number.isFinite(valor) ? String(valor) : '') : String(valor);
  // Evita inyección de fórmulas al abrir el archivo en hojas de cálculo.
  const seguro = /^[=+\-@\t\r]/.test(texto) && typeof valor !== 'number' ? `'${texto}` : texto;
  return /[",\r\n]/.test(seguro) ? `"${seguro.replace(/"/g, '""')}"` : seguro;
}

/** Construye el contenido CSV (separador coma, fin de línea CRLF). */
export function construirCsv(encabezados: readonly string[], filas: readonly (readonly ValorCsv[])[]): string {
  return [encabezados, ...filas].map((fila) => fila.map(celdaCsv).join(',')).join('\r\n');
}

/**
 * Descarga un CSV en UTF-8 con BOM (para que Excel respete acentos y ñ).
 * El nombre se normaliza a minúsculas sin espacios ni acentos.
 */
export function descargarCsv(nombreArchivo: string, encabezados: readonly string[], filas: readonly (readonly ValorCsv[])[]): void {
  const contenido = '﻿' + construirCsv(encabezados, filas);
  const blob = new Blob([contenido], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement('a');
  const base = nombreArchivo
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  enlace.href = url;
  enlace.download = `${base || 'informe'}.csv`;
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Botón estándar «Exportar CSV». Se deshabilita si no hay filas. */
export function BotonExportarCsv({
  nombreArchivo,
  encabezados,
  filas,
  className,
}: {
  nombreArchivo: string;
  encabezados: readonly string[];
  filas: readonly (readonly ValorCsv[])[];
  className?: string;
}) {
  return (
    <Boton
      variante="secundario"
      tamano="sm"
      iconoInicio="download"
      className={className}
      disabled={filas.length === 0}
      onClick={() => descargarCsv(nombreArchivo, encabezados, filas)}
    >
      Exportar CSV
    </Boton>
  );
}

/**
 * Nombres de empleados para mostrar responsables en historiales.
 * Solo quien gestiona empleados puede listarlos; para el resto se muestra «Tú» o un identificador corto.
 */
export function useNombresEmpleados(): { nombre: (id: Id | null | undefined) => string; empleados: Empleado[] } {
  const { empleado: actor, rol } = useSesionActiva();
  const puedeListar = rolTienePermiso(rol, 'empleados.gestionar');
  const carga = useCarga(async () => (puedeListar ? casosUso.empleados.listar.ejecutar(actor) : []), [actor.id, puedeListar]);
  const empleados = useMemo(() => carga.datos ?? [], [carga.datos]);
  const mapa = useMemo(() => new Map(empleados.map((e) => [e.id, e.nombre_completo])), [empleados]);
  const nombre = (id: Id | null | undefined) => {
    if (!id) return '—';
    if (id === actor.id) return `${actor.nombre_completo} (tú)`;
    return mapa.get(id) ?? `Usuario ${id.slice(0, 6).toUpperCase()}`;
  };
  return { nombre, empleados };
}

/** Valor del selector de sucursal que representa el consolidado (solo Dueño). */
const CONSOLIDADO = '__consolidado__';

// ===========================================================================
// Página
// ===========================================================================

type Pestana = 'CORTE' | 'INFORMES';

export function PaginaCajaInformes() {
  const { tienePermiso } = useSesionActiva();
  const puedeCorte = tienePermiso('caja.corte');
  const puedeInformes = tienePermiso('informes.ver');
  const [pestana, setPestana] = useState<Pestana>(puedeCorte ? 'CORTE' : 'INFORMES');

  return (
    <ContenedorModulo>
      <EncabezadoModulo
        seccion="Administración"
        titulo="Caja e informes"
        icono="request_quote"
        descripcion="Corte de caja diario por sucursal e informes operativos. Toda la información se presenta en tablas exportables."
      />

      <Pestanas
        valor={pestana}
        onCambio={setPestana}
        opciones={[
          ...(puedeCorte ? [{ valor: 'CORTE' as const, etiqueta: 'Corte de caja', icono: 'point_of_sale' }] : []),
          ...(puedeInformes ? [{ valor: 'INFORMES' as const, etiqueta: 'Informes', icono: 'table_view' }] : []),
        ]}
      />

      {pestana === 'CORTE' && puedeCorte && <SeccionCorte />}
      {pestana === 'INFORMES' && puedeInformes && <SeccionInformes />}
      {!puedeCorte && !puedeInformes && (
        <EstadoVacio icono="lock" titulo="Sin acceso" subtitulo="Tu rol no tiene acceso a caja ni a informes." />
      )}
    </ContenedorModulo>
  );
}

/** Pestañas accesibles (role=tablist) sin dependencias externas. */
function Pestanas<T extends string>({
  valor,
  onCambio,
  opciones,
}: {
  valor: T;
  onCambio: (v: T) => void;
  opciones: { valor: T; etiqueta: string; icono?: string }[];
}) {
  return (
    <div role="tablist" aria-label="Secciones" className="flex gap-1 overflow-x-auto border-b border-slate-200 print:hidden">
      {opciones.map((o) => {
        const activa = o.valor === valor;
        return (
          <button
            key={o.valor}
            type="button"
            role="tab"
            aria-selected={activa}
            onClick={() => onCambio(o.valor)}
            className={cx(
              '-mb-px flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium transition-colors',
              activa ? 'border-brand-primary-600 text-brand-primary-700' : 'border-transparent text-slate-500 hover:text-slate-800',
            )}
          >
            {o.icono && <Icono nombre={o.icono} tamano="sm" />}
            {o.etiqueta}
          </button>
        );
      })}
    </div>
  );
}

// ===========================================================================
// Corte de caja (F16)
// ===========================================================================

interface RenglonDesglose {
  concepto: string;
  efectivo: number;
  transferencia: number;
  terminal: number;
  total: number;
  signo?: 'negativo' | 'total';
}

const suma = (...montos: number[]) => montos.reduce((s, m) => s + aCentavos(m), 0) / 100;

function renglonesDesglose(d: DesgloseCaja): RenglonDesglose[] {
  const totalVentas = suma(d.ventas_efectivo, d.ventas_transferencia, d.ventas_terminal);
  return [
    {
      concepto: `Ventas (${d.numero_ventas})`,
      efectivo: d.ventas_efectivo,
      transferencia: d.ventas_transferencia,
      terminal: d.ventas_terminal,
      total: totalVentas,
    },
    {
      concepto: 'Abonos de apartados',
      efectivo: d.abonos_efectivo,
      transferencia: d.abonos_transferencia,
      terminal: d.abonos_terminal,
      total: d.total_abonos,
    },
    { concepto: 'Devoluciones (reembolso en efectivo)', efectivo: -d.total_devoluciones, transferencia: 0, terminal: 0, total: -d.total_devoluciones, signo: 'negativo' },
    {
      concepto: 'Total neto',
      efectivo: d.efectivo_esperado,
      transferencia: suma(d.ventas_transferencia, d.abonos_transferencia),
      terminal: suma(d.ventas_terminal, d.abonos_terminal),
      total: d.total_neto,
      signo: 'total',
    },
  ];
}

function sumarDesgloses(lista: DesgloseCaja[]): DesgloseCaja {
  const s = (k: keyof DesgloseCaja) => suma(...lista.map((d) => d[k]));
  return {
    numero_ventas: lista.reduce((t, d) => t + d.numero_ventas, 0),
    ventas_efectivo: s('ventas_efectivo'),
    ventas_transferencia: s('ventas_transferencia'),
    ventas_terminal: s('ventas_terminal'),
    abonos_efectivo: s('abonos_efectivo'),
    abonos_transferencia: s('abonos_transferencia'),
    abonos_terminal: s('abonos_terminal'),
    total_abonos: s('total_abonos'),
    total_devoluciones: s('total_devoluciones'),
    efectivo_esperado: s('efectivo_esperado'),
    total_neto: s('total_neto'),
  };
}

const COLUMNAS_DESGLOSE: ColumnaTabla<RenglonDesglose>[] = [
  {
    clave: 'concepto',
    encabezado: 'Concepto',
    principal: true,
    celda: (r) => <span className={r.signo === 'total' ? 'font-bold text-slate-900' : undefined}>{r.concepto}</span>,
  },
  ...(['efectivo', 'transferencia', 'terminal', 'total'] as const).map(
    (k): ColumnaTabla<RenglonDesglose> => ({
      clave: k,
      encabezado: k === 'efectivo' ? 'Efectivo' : k === 'transferencia' ? 'Transferencia' : k === 'terminal' ? 'Tarjeta (terminal)' : 'Total',
      numerica: true,
      celda: (r) => (
        <span className={cx(r.signo === 'total' && 'font-bold text-slate-900', r[k] < 0 && 'text-rose-700', k === 'total' && 'font-semibold')}>
          {formatearMoneda(r[k], { conCodigo: false })}
        </span>
      ),
    }),
  ),
];

function csvDesglose(renglones: RenglonDesglose[]) {
  return {
    encabezados: ['Concepto', 'Efectivo', 'Transferencia', 'Tarjeta (terminal)', 'Total'],
    filas: renglones.map((r) => [r.concepto, r.efectivo.toFixed(2), r.transferencia.toFixed(2), r.terminal.toFixed(2), r.total.toFixed(2)]),
  };
}

function SeccionCorte() {
  const { empleado: actor, rol, sucursales, sucursalActivaId } = useSesionActiva();
  const esGlobal = tieneAccesoGlobal(rol);
  const activas = useMemo(() => sucursales.filter((s) => s.activa), [sucursales]);
  const [fecha, setFecha] = useState<FechaCorta>(hoy());
  const [sucursal, setSucursal] = useState<string>(esGlobal ? (sucursalActivaId ?? CONSOLIDADO) : (actor.sucursal_id ?? ''));
  const consolidado = esGlobal && sucursal === CONSOLIDADO;
  const fechaValida = /^\d{4}-\d{2}-\d{2}$/.test(fecha) && fecha <= hoy();

  return (
    <div className="space-y-6">
      <Tarjeta titulo="Corte de caja diario" icono="point_of_sale" subtitulo="Selecciona la fecha y la sucursal.">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <CampoTexto
            etiqueta="Fecha del corte"
            type="date"
            max={hoy()}
            value={fecha}
            onChange={(e) => setFecha(e.target.value)}
            error={fechaValida ? null : 'Elige una fecha válida que no sea futura.'}
            reservarEspacioMensaje={false}
          />
          {esGlobal ? (
            <Selector
              etiqueta="Sucursal"
              valor={sucursal}
              onCambio={(v) => setSucursal(v ?? CONSOLIDADO)}
              opciones={[
                { valor: CONSOLIDADO, etiqueta: 'Consolidado (todas las sucursales)' },
                ...activas.map((s) => ({ valor: s.id, etiqueta: s.nombre })),
              ]}
              reservarEspacioMensaje={false}
            />
          ) : (
            <div>
              <p className="mb-1.5 text-sm font-medium text-slate-700">Sucursal</p>
              <p className="flex h-10 items-center rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-700">
                {sucursales.find((s) => s.id === actor.sucursal_id)?.nombre ?? 'Tu sucursal'}
              </p>
            </div>
          )}
        </div>
      </Tarjeta>

      {!fechaValida ? null : consolidado ? (
        <CorteConsolidado key={fecha} fecha={fecha} sucursales={activas} />
      ) : sucursal ? (
        <CorteSucursal key={`${sucursal}-${fecha}`} sucursal={sucursales.find((s) => s.id === sucursal) ?? null} sucursalId={sucursal} fecha={fecha} />
      ) : (
        <EstadoVacio compacto icono="store" titulo="Sin sucursal asignada" />
      )}
    </div>
  );
}

function CorteSucursal({ sucursalId, sucursal, fecha }: { sucursalId: Id; sucursal: Sucursal | null; fecha: FechaCorta }) {
  const { empleado: actor } = useSesionActiva();
  const { nombre } = useNombresEmpleados();
  const pre = useCarga(() => casosUso.caja.obtenerPreCorte.ejecutar(actor, sucursalId, fecha), [actor.id, sucursalId, fecha]);
  const [ticket, setTicket] = useState<TicketImprimibleProps | null>(null);

  if (pre.cargando && !pre.datos) return <SkeletonLoader variante="tabla" columnas={5} filas={4} />;
  if (!pre.datos) return <EstadoError mensaje={pre.error ?? undefined} alReintentar={() => pre.recargar()} />;

  const { desglose, corte_cerrado } = pre.datos;
  const renglones = renglonesDesglose(desglose);
  const csv = csvDesglose(renglones);
  const nombreSucursal = sucursal?.nombre ?? 'Sucursal';

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <TarjetaKpi etiqueta="Ventas del día" valor={formatearNumero(desglose.numero_ventas)} icono="receipt_long" />
        <TarjetaKpi etiqueta="Efectivo esperado en caja" valor={formatearMoneda(desglose.efectivo_esperado)} icono="payments" tono="acento" />
        <TarjetaKpi etiqueta="Total neto del día" valor={formatearMoneda(desglose.total_neto)} icono="account_balance_wallet" tono="exito" />
      </div>

      <Tarjeta
        titulo={`Desglose por forma de pago · ${formatearFecha(fecha)}`}
        subtitulo={nombreSucursal}
        icono="table_view"
        acciones={<BotonExportarCsv nombreArchivo={`corte-${nombreSucursal}-${fecha}`} {...csv} />}
        sinRelleno
      >
        <Tabla tamano="MD" puntoQuiebre="nunca" titulo="Desglose del corte" columnas={COLUMNAS_DESGLOSE} filas={renglones} obtenerClave={(r) => r.concepto} />
      </Tarjeta>

      {corte_cerrado ? (
        <CorteCerradoVista
          corte={corte_cerrado}
          responsable={nombre(corte_cerrado.usuario_id)}
          alImprimir={() => setTicket(ticketCorte(corte_cerrado, desglose, nombreSucursal, nombre(corte_cerrado.usuario_id)))}
        />
      ) : (
        <FormularioCierre
          pre={pre.datos}
          nombreSucursal={nombreSucursal}
          alCerrar={async (corte) => {
            setTicket(ticketCorte(corte, desglose, nombreSucursal, actor.nombre_completo));
            await pre.recargar(true);
          }}
        />
      )}

      <ModalTicket abierto={ticket !== null} alCerrar={() => setTicket(null)} titulo="Corte de caja" ticket={ticket} />
    </div>
  );
}

function CorteCerradoVista({ corte, responsable, alImprimir }: { corte: CorteCaja; responsable: string; alImprimir: () => void }) {
  return (
    <Tarjeta
      titulo="Corte cerrado"
      icono="lock"
      subtitulo={`Cerrado el ${formatearFechaHora(corte.cerrado_en)}`}
      acciones={
        <Boton variante="secundario" tamano="sm" iconoInicio="print" onClick={alImprimir}>
          Imprimir comprobante
        </Boton>
      }
    >
      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <DatoDetalle etiqueta="Responsable">{responsable}</DatoDetalle>
        <DatoDetalle etiqueta="Efectivo esperado">{formatearMoneda(corte.efectivo_esperado)}</DatoDetalle>
        <DatoDetalle etiqueta="Efectivo contado">{formatearMoneda(corte.efectivo_contado)}</DatoDetalle>
        <DatoDetalle etiqueta="Diferencia">
          <span className={cx('font-semibold', corte.diferencia < 0 ? 'text-rose-700' : corte.diferencia > 0 ? 'text-amber-700' : 'text-emerald-700')}>
            {formatearMoneda(corte.diferencia)}
          </span>
        </DatoDetalle>
        {corte.observaciones && (
          <DatoDetalle etiqueta="Observaciones" className="col-span-2 sm:col-span-4">
            {corte.observaciones}
          </DatoDetalle>
        )}
      </dl>
    </Tarjeta>
  );
}

function FormularioCierre({
  pre,
  nombreSucursal,
  alCerrar,
}: {
  pre: PreCorte;
  nombreSucursal: string;
  alCerrar: (corte: CorteCaja) => Promise<void>;
}) {
  const { empleado: actor } = useSesionActiva();
  const toast = useToast();
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const esperado = pre.desglose.efectivo_esperado;
  const f = useFormularioReglas({
    esquema: ESQUEMA_CORTE_CAJA,
    valoresIniciales: { sucursal_id: pre.sucursal_id, fecha_corte: pre.fecha_corte, efectivo_contado: '', observaciones: '' },
    contexto: { hoy: hoy(), efectivo_esperado: esperado, corte_existente: pre.corte_cerrado !== null },
  });
  const contado = numero(f.valores.efectivo_contado, NaN);
  const diferencia = Number.isFinite(contado) ? calcularDiferenciaCaja(contado, esperado) : null;

  const cerrar = f.enviar(async (valores) => {
    setErrorGeneral(null);
    try {
      const corte = await casosUso.caja.cerrarCorte.ejecutar(actor, valores);
      toast.exito('Corte cerrado', `${nombreSucursal} · ${formatearFecha(corte.fecha_corte)}`);
      await alCerrar(corte);
    } catch (e) {
      setErrorGeneral(mensajeDeError(e));
      notificarErrorCasoUso(e, toast, 'No se pudo cerrar el corte', f.asignarErrores);
    }
  });

  return (
    <Tarjeta titulo="Cierre del corte" icono="calculate" subtitulo="Cuenta el efectivo físico de la caja. Solo hay un corte por sucursal y día.">
      <Formulario onSubmit={cerrar} columnas={2} aria-label="Cierre de corte de caja">
        {errorGeneral && (
          <Alerta tono="error" className="md:col-span-2" alCerrar={() => setErrorGeneral(null)}>
            {errorGeneral}
          </Alerta>
        )}
        <CampoTexto {...f.campo('efectivo_contado')} />
        <div>
          <p className="mb-1.5 text-sm font-medium text-slate-700">Diferencia contra lo esperado ({formatearMoneda(esperado, { conCodigo: false })})</p>
          <p
            className={cx(
              'flex h-10 items-center rounded-lg border px-3 text-lg font-bold tabular-nums',
              diferencia === null
                ? 'border-slate-200 bg-slate-50 text-slate-400'
                : diferencia === 0
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : diferencia < 0
                    ? 'border-rose-200 bg-rose-50 text-rose-800'
                    : 'border-amber-200 bg-amber-50 text-amber-900',
            )}
          >
            {diferencia === null ? '—' : `${diferencia > 0 ? '+' : ''}${formatearMoneda(diferencia, { conCodigo: false })}`}
            {diferencia !== null && diferencia !== 0 && <span className="ml-2 text-xs font-medium">{diferencia < 0 ? 'Faltante' : 'Sobrante'}</span>}
          </p>
        </div>
        <div className="md:col-span-2">
          <CampoTexto {...f.campo('observaciones')} mostrarContador />
        </div>
        <BarraAccionesFormulario>
          <Boton type="submit" iconoInicio="lock" cargando={f.enviando} textoCargando="Cerrando corte…">
            Cerrar corte de caja
          </Boton>
        </BarraAccionesFormulario>
      </Formulario>
    </Tarjeta>
  );
}

function TablaDesgloseTicket({ desglose }: { desglose: DesgloseCaja }) {
  return (
    <table className="w-full">
      <thead>
        <tr className="text-left">
          <th className="pb-1 font-semibold">Concepto</th>
          <th className="pb-1 text-right font-semibold">Importe</th>
        </tr>
      </thead>
      <tbody>
        {[
          ['Ventas efectivo', desglose.ventas_efectivo],
          ['Ventas transferencia', desglose.ventas_transferencia],
          ['Ventas terminal', desglose.ventas_terminal],
          ['Abonos efectivo', desglose.abonos_efectivo],
          ['Abonos transferencia', desglose.abonos_transferencia],
          ['Abonos terminal', desglose.abonos_terminal],
          ['Devoluciones', -desglose.total_devoluciones],
        ].map(([c, m]) => (
          <tr key={c as string}>
            <td className="py-0.5">{c}</td>
            <td className="py-0.5 text-right">{formatearMoneda(m as number, { conCodigo: false })}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ticketCorte(corte: CorteCaja, desglose: DesgloseCaja, sucursal: string, responsable: string): TicketImprimibleProps {
  return {
    titulo: 'Corte de caja',
    fecha: corte.cerrado_en,
    sucursal,
    datos: [
      { etiqueta: 'Fecha del corte', valor: formatearFecha(corte.fecha_corte) },
      { etiqueta: 'Responsable', valor: responsable },
      { etiqueta: 'Número de ventas', valor: corte.numero_ventas },
    ],
    children: <TablaDesgloseTicket desglose={desglose} />,
    totales: [
      { etiqueta: 'Total neto', importe: corte.total_neto },
      { etiqueta: 'Efectivo esperado', importe: corte.efectivo_esperado },
      { etiqueta: 'Efectivo contado', importe: corte.efectivo_contado },
      { etiqueta: 'DIFERENCIA', importe: corte.diferencia, destacado: true },
    ],
    pie: corte.observaciones ? `Observaciones: ${corte.observaciones}. Documento interno sin validez fiscal.` : 'Documento interno sin validez fiscal.',
  };
}

interface FilaConsolidado {
  sucursal: Sucursal;
  desglose: DesgloseCaja;
  cerrado: boolean;
}

function CorteConsolidado({ fecha, sucursales }: { fecha: FechaCorta; sucursales: Sucursal[] }) {
  const { empleado: actor } = useSesionActiva();
  const ids = sucursales.map((s) => s.id).join(',');
  const carga = useCarga<FilaConsolidado[]>(
    async () =>
      Promise.all(
        sucursales.map(async (s) => {
          const pre = await casosUso.caja.obtenerPreCorte.ejecutar(actor, s.id, fecha);
          return { sucursal: s, desglose: pre.desglose, cerrado: pre.corte_cerrado !== null };
        }),
      ),
    [actor.id, fecha, ids],
  );

  if (carga.cargando && !carga.datos) return <SkeletonLoader variante="tabla" columnas={8} filas={3} />;
  if (!carga.datos) return <EstadoError mensaje={carga.error ?? undefined} alReintentar={() => carga.recargar()} />;

  const filas = carga.datos;
  const total = sumarDesgloses(filas.map((f) => f.desglose));
  const ventas = (d: DesgloseCaja) => suma(d.ventas_efectivo, d.ventas_transferencia, d.ventas_terminal);

  const columnas: ColumnaTabla<FilaConsolidado>[] = [
    { clave: 'sucursal', encabezado: 'Sucursal', principal: true, celda: (f) => <span className="font-semibold">{f.sucursal.nombre}</span> },
    { clave: 'num', encabezado: 'Ventas', numerica: true, celda: (f) => f.desglose.numero_ventas },
    { clave: 'efe', encabezado: 'Efectivo', numerica: true, celda: (f) => formatearMoneda(f.desglose.ventas_efectivo, { conCodigo: false }) },
    { clave: 'tra', encabezado: 'Transferencia', numerica: true, celda: (f) => formatearMoneda(f.desglose.ventas_transferencia, { conCodigo: false }) },
    { clave: 'ter', encabezado: 'Terminal', numerica: true, celda: (f) => formatearMoneda(f.desglose.ventas_terminal, { conCodigo: false }) },
    { clave: 'abo', encabezado: 'Abonos', numerica: true, celda: (f) => formatearMoneda(f.desglose.total_abonos, { conCodigo: false }) },
    { clave: 'dev', encabezado: 'Devoluciones', numerica: true, celda: (f) => <span className="text-rose-700">{formatearMoneda(-f.desglose.total_devoluciones, { conCodigo: false })}</span> },
    { clave: 'esp', encabezado: 'Efectivo esperado', numerica: true, celda: (f) => formatearMoneda(f.desglose.efectivo_esperado, { conCodigo: false }) },
    { clave: 'neto', encabezado: 'Total neto', numerica: true, celda: (f) => <span className="font-semibold">{formatearMoneda(f.desglose.total_neto, { conCodigo: false })}</span> },
    {
      clave: 'estado',
      encabezado: 'Corte',
      celda: (f) => (f.cerrado ? <Badge tono="neutro" icono="lock" tamano="sm">Cerrado</Badge> : <Badge tono="info" icono="lock_open" tamano="sm">Abierto</Badge>),
    },
  ];

  const celdaPie = (contenido: ReactNode, izquierda = false) => (
    <td className={cx('px-4 py-3 text-sm font-bold text-slate-900 tabular-nums', izquierda ? 'text-left' : 'text-right')}>{contenido}</td>
  );
  const encabezadosCsv = ['Sucursal', 'Ventas', 'Efectivo', 'Transferencia', 'Terminal', 'Abonos', 'Devoluciones', 'Efectivo esperado', 'Total neto', 'Corte'];
  const filaCsv = (nombre: string, d: DesgloseCaja, corte: string) => [
    nombre,
    d.numero_ventas,
    d.ventas_efectivo.toFixed(2),
    d.ventas_transferencia.toFixed(2),
    d.ventas_terminal.toFixed(2),
    d.total_abonos.toFixed(2),
    (-d.total_devoluciones).toFixed(2),
    d.efectivo_esperado.toFixed(2),
    d.total_neto.toFixed(2),
    corte,
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <TarjetaKpi etiqueta="Ventas (todas las sucursales)" valor={formatearMoneda(ventas(total))} icono="receipt_long" />
        <TarjetaKpi etiqueta="Abonos de apartados" valor={formatearMoneda(total.total_abonos)} icono="savings" tono="acento" />
        <TarjetaKpi etiqueta="Total neto consolidado" valor={formatearMoneda(total.total_neto)} icono="account_balance_wallet" tono="exito" />
      </div>
      <Tarjeta
        titulo={`Consolidado · ${formatearFecha(fecha)}`}
        subtitulo="Solo lectura: cada sucursal cierra su propio corte."
        icono="table_view"
        sinRelleno
        acciones={
          <BotonExportarCsv
            nombreArchivo={`corte-consolidado-${fecha}`}
            encabezados={encabezadosCsv}
            filas={[...filas.map((f) => filaCsv(f.sucursal.nombre, f.desglose, f.cerrado ? 'Cerrado' : 'Abierto')), filaCsv('Total', total, '')]}
          />
        }
      >
        <Tabla
          tamano="MD"
          puntoQuiebre="lg"
          titulo="Corte consolidado por sucursal"
          columnas={columnas}
          filas={filas}
          obtenerClave={(f) => f.sucursal.id}
          vacio={<EstadoVacio compacto icono="store" titulo="No hay sucursales activas" />}
          pie={
            <tr>
              {celdaPie('Total', true)}
              {celdaPie(total.numero_ventas)}
              {celdaPie(formatearMoneda(total.ventas_efectivo, { conCodigo: false }))}
              {celdaPie(formatearMoneda(total.ventas_transferencia, { conCodigo: false }))}
              {celdaPie(formatearMoneda(total.ventas_terminal, { conCodigo: false }))}
              {celdaPie(formatearMoneda(total.total_abonos, { conCodigo: false }))}
              {celdaPie(formatearMoneda(-total.total_devoluciones, { conCodigo: false }))}
              {celdaPie(formatearMoneda(total.efectivo_esperado, { conCodigo: false }))}
              {celdaPie(formatearMoneda(total.total_neto, { conCodigo: false }))}
              {celdaPie('')}
            </tr>
          }
        />
      </Tarjeta>
    </div>
  );
}

// ===========================================================================
// Informes operativos (F17) — estrictamente tabulares
// ===========================================================================

type PestanaInforme = TipoInforme;

const PESTANAS_INFORME: { valor: PestanaInforme; etiqueta: string; icono: string }[] = [
  { valor: 'VENTAS_PERIODO', etiqueta: 'Ventas por periodo', icono: 'calendar_month' },
  { valor: 'VENTAS_SUCURSAL', etiqueta: 'Ventas por sucursal', icono: 'store' },
  { valor: 'VENTAS_VENDEDOR', etiqueta: 'Ventas por vendedor', icono: 'badge' },
  { valor: 'VENTAS_PRODUCTO', etiqueta: 'Ventas por producto', icono: 'steps' },
  { valor: 'ROTACION', etiqueta: 'Rotación de inventario', icono: 'swap_vert' },
];

function primerDiaMes(): FechaCorta {
  return `${hoy().slice(0, 8)}01`;
}

/** Valor de celda legible según el tipo de columna del informe. */
function formatearCelda(valor: string | number | undefined, tipo: TipoColumnaInforme): string {
  if (valor === undefined || valor === '') return '';
  switch (tipo) {
    case 'moneda':
      return formatearMoneda(Number(valor), { conCodigo: false });
    case 'entero':
      return formatearNumero(Number(valor));
    case 'porcentaje':
      return formatearPorcentaje(Number(valor) / 100);
    case 'fecha':
      return formatearFecha(String(valor));
    default:
      return String(valor);
  }
}

/** Valor crudo para CSV: montos con 2 decimales y sin símbolo, para poder sumarlos en hoja de cálculo. */
function valorCsvInforme(valor: string | number | undefined, tipo: TipoColumnaInforme): ValorCsv {
  if (valor === undefined) return '';
  if (tipo === 'moneda') return Number(valor).toFixed(2);
  return valor;
}

function SeccionInformes() {
  const { empleado: actor, rol, sucursales, sucursalActivaId } = useSesionActiva();
  const toast = useToast();
  const esGlobal = tieneAccesoGlobal(rol);
  const { empleados } = useNombresEmpleados();
  const vendedores = useMemo(() => empleados.filter((e) => e.rol === 'VENDEDOR' || e.rol === 'GERENTE'), [empleados]);
  const [tipo, setTipo] = useState<PestanaInforme>('VENTAS_PERIODO');
  const [informe, setInforme] = useState<InformeTabular | null>(null);
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [imprimiendo, setImprimiendo] = useState(false);

  const f = useFormularioReglas({
    esquema: ESQUEMA_FILTROS_INFORME,
    valoresIniciales: {
      tipo_informe: 'VENTAS_PERIODO',
      fecha_inicio: primerDiaMes(),
      fecha_fin: hoy(),
      sucursal_id: esGlobal ? (sucursalActivaId ?? '') : (actor.sucursal_id ?? ''),
      vendedor_id: '',
    },
    contexto: { hoy: hoy() },
  });

  const generar = f.enviar(async (valores) => {
    setErrorGeneral(null);
    try {
      setInforme(await casosUso.caja.generarInforme.ejecutar(actor, { ...valores, tipo_informe: tipo }));
    } catch (e) {
      setInforme(null);
      setErrorGeneral(mensajeDeError(e));
      notificarErrorCasoUso(e, toast, 'No se pudo generar el informe', f.asignarErrores);
    }
  });

  // Imprime solo el informe: la zona de impresión existe únicamente mientras se imprime.
  useEffect(() => {
    if (!imprimiendo) return;
    const t = window.setTimeout(() => {
      window.print();
      setImprimiendo(false);
    }, 50);
    return () => window.clearTimeout(t);
  }, [imprimiendo]);

  function cambiarTipo(nuevo: PestanaInforme) {
    setTipo(nuevo);
    setInforme(null);
    f.asignar('tipo_informe', nuevo);
  }

  const nombreSucursalFiltro = informe?.filtros.sucursal_id
    ? (sucursales.find((s) => s.id === informe.filtros.sucursal_id)?.nombre ?? 'Sucursal')
    : 'Todas las sucursales';

  return (
    <div className="space-y-6">
      <Pestanas valor={tipo} onCambio={cambiarTipo} opciones={PESTANAS_INFORME} />

      <Tarjeta titulo={ETIQUETAS_INFORME[tipo]} icono="filter_alt" subtitulo="Define el periodo y genera la tabla. No se usan gráficas: todo es tabular y exportable.">
        <Formulario onSubmit={generar} columnas={3} aria-label="Filtros del informe">
          {errorGeneral && (
            <Alerta tono="error" className="col-span-full" alCerrar={() => setErrorGeneral(null)}>
              {errorGeneral}
            </Alerta>
          )}
          <CampoTexto {...f.campo('fecha_inicio')} max={hoy()} />
          <CampoTexto {...f.campo('fecha_fin')} max={hoy()} />
          {esGlobal ? (
            <Selector
              {...f.selector('sucursal_id')}
              limpiable
              opciones={sucursales.map((s) => ({ valor: s.id, etiqueta: s.activa ? s.nombre : `${s.nombre} (inactiva)` }))}
            />
          ) : (
            <div>
              <p className="mb-1.5 text-sm font-medium text-slate-700">Sucursal</p>
              <p className="flex h-10 items-center rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-700">
                {sucursales.find((s) => s.id === actor.sucursal_id)?.nombre ?? 'Tu sucursal'}
              </p>
              <p className="mt-1 text-xs text-slate-500">Solo ves los informes de tu sucursal.</p>
            </div>
          )}
          {tipo !== 'ROTACION' && vendedores.length > 0 && (
            <Selector
              {...f.selector('vendedor_id')}
              limpiable
              buscable
              opciones={vendedores.map((e) => ({ valor: e.id, etiqueta: e.nombre_completo }))}
            />
          )}
          <BarraAccionesFormulario>
            <p className="text-xs text-slate-500">Periodo máximo: {REGLAS_NEGOCIO.DIAS_MAX_RANGO_INFORME} días.</p>
            <Boton type="submit" iconoInicio="table_view" cargando={f.enviando} textoCargando="Generando…">
              Generar informe
            </Boton>
          </BarraAccionesFormulario>
        </Formulario>
      </Tarjeta>

      {f.enviando && !informe && <SkeletonLoader variante="tabla" columnas={5} filas={5} />}

      {informe && (
        <ResultadoInforme
          informe={informe}
          nombreSucursal={nombreSucursalFiltro}
          alImprimir={() => setImprimiendo(true)}
        />
      )}

      {informe && imprimiendo && (
        <ZonaImpresion className="hidden print:block">
          <InformeImprimible informe={informe} nombreSucursal={nombreSucursalFiltro} />
        </ZonaImpresion>
      )}
    </div>
  );
}

function ResultadoInforme({ informe, nombreSucursal, alImprimir }: { informe: InformeTabular; nombreSucursal: string; alImprimir: () => void }) {
  const periodo = `${formatearFecha(informe.filtros.fecha_inicio)} – ${formatearFecha(informe.filtros.fecha_fin)}`;
  const nombreArchivo = `${informe.titulo}-${informe.filtros.fecha_inicio}-${informe.filtros.fecha_fin}`;
  const acciones = (filas: FilaInforme[], sufijo = '', totales: FilaInforme | null = informe.totales) => (
    <div className="flex gap-2">
      <BotonExportarCsv
        nombreArchivo={`${nombreArchivo}${sufijo}`}
        encabezados={informe.columnas.map((c) => c.etiqueta)}
        filas={[...filas, ...(totales ? [totales] : [])].map((fila) => informe.columnas.map((c) => valorCsvInforme(fila[c.clave], c.tipo)))}
      />
      <Boton variante="secundario" tamano="sm" iconoInicio="print" onClick={alImprimir} disabled={informe.filas.length === 0}>
        Imprimir
      </Boton>
    </div>
  );
  const subtitulo = `${nombreSucursal} · ${periodo} · generado ${formatearFechaHora(informe.generado_en)}`;

  if (informe.tipo === 'ROTACION') {
    return <InformeRotacion informe={informe} subtitulo={subtitulo} acciones={acciones} />;
  }

  return (
    <Tarjeta titulo={informe.titulo} subtitulo={subtitulo} icono="table_view" acciones={acciones(informe.filas)} sinRelleno>
      <TablaInforme columnas={informe.columnas} filas={informe.filas} totales={informe.totales} titulo={informe.titulo} />
    </Tarjeta>
  );
}

function TablaInforme({
  columnas,
  filas,
  totales,
  titulo,
}: {
  columnas: ColumnaInforme[];
  filas: FilaInforme[];
  totales: FilaInforme | null;
  titulo: string;
}) {
  const numerica = (t: TipoColumnaInforme) => t === 'moneda' || t === 'entero' || t === 'porcentaje';
  const columnasTabla: ColumnaTabla<FilaInforme>[] = columnas.map((c, i) => ({
    clave: c.clave,
    encabezado: c.etiqueta,
    numerica: numerica(c.tipo),
    principal: i === 0 || (columnas[0]?.clave === 'posicion' && i === 1),
    celda: (fila) => {
      const valor = fila[c.clave];
      if (c.clave === 'rotacion') {
        const tono = valor === 'Alta' ? 'exito' : valor === 'Media' ? 'info' : valor === 'Baja' ? 'advertencia' : 'neutro';
        return (
          <Badge tono={tono} tamano="sm">
            {String(valor)}
          </Badge>
        );
      }
      return formatearCelda(valor, c.tipo);
    },
  }));

  return (
    <Tabla
      tamano="MD"
      puntoQuiebre="md"
      titulo={titulo}
      columnas={columnasTabla}
      filas={filas}
      obtenerClave={(_f, i) => i}
      vacio={<EstadoVacio compacto icono="table_view" titulo="Sin datos en el periodo" subtitulo="No hay ventas registradas con estos filtros." />}
      pie={
        totales && filas.length > 0 ? (
          <tr>
            {columnas.map((c, i) => (
              <td key={c.clave} className={cx('px-4 py-3 text-sm font-bold text-slate-900 tabular-nums', i === 0 || !numerica(c.tipo) ? 'text-left' : 'text-right')}>
                {formatearCelda(totales[c.clave], c.tipo)}
              </td>
            ))}
          </tr>
        ) : undefined
      }
    />
  );
}

const OPCIONES_LIMITE = [
  { valor: '10', etiqueta: '10 artículos' },
  { valor: '25', etiqueta: '25 artículos' },
  { valor: '50', etiqueta: '50 artículos' },
];

/** Rotación: dos tablas ordenadas (mayor y menor rotación) a partir del mismo informe. */
function InformeRotacion({
  informe,
  subtitulo,
  acciones,
}: {
  informe: InformeTabular;
  subtitulo: string;
  acciones: (filas: FilaInforme[], sufijo?: string, totales?: FilaInforme | null) => ReactNode;
}) {
  const [limite, setLimite] = useState('10');
  const n = Number(limite);
  const mayor = informe.filas.filter((f) => Number(f.pares_vendidos) > 0).slice(0, n);
  const menor = [...informe.filas]
    .sort((a, b) => Number(a.pares_vendidos) - Number(b.pares_vendidos) || Number(b.existencia_actual) - Number(a.existencia_actual))
    .slice(0, n)
    .map((f, i) => ({ ...f, posicion: i + 1 }));
  const sinMovimiento = informe.filas.filter((f) => Number(f.pares_vendidos) === 0).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="grid flex-1 grid-cols-1 gap-4 sm:grid-cols-3">
          <TarjetaKpi etiqueta="Artículos analizados" valor={formatearNumero(informe.filas.length)} icono="inventory_2" />
          <TarjetaKpi etiqueta="Con ventas en el periodo" valor={formatearNumero(informe.filas.length - sinMovimiento)} icono="trending_up" tono="exito" />
          <TarjetaKpi etiqueta="Sin movimiento" valor={formatearNumero(sinMovimiento)} icono="hourglass_empty" tono="advertencia" />
        </div>
        <Selector className="sm:w-48" etiqueta="Mostrar" valor={limite} onCambio={(v) => setLimite(v ?? '10')} opciones={OPCIONES_LIMITE} reservarEspacioMensaje={false} />
      </div>

      <Tarjeta titulo="Artículos de mayor rotación" subtitulo={subtitulo} icono="trending_up" acciones={acciones(informe.filas, '-completo', null)} sinRelleno>
        <TablaInforme columnas={informe.columnas} filas={mayor} totales={null} titulo="Mayor rotación" />
      </Tarjeta>
      <Tarjeta titulo="Artículos de menor rotación" subtitulo="Menos pares vendidos primero; a igualdad, mayor existencia inmovilizada." icono="trending_down" acciones={acciones(menor, '-menor', null)} sinRelleno>
        <TablaInforme columnas={informe.columnas} filas={menor} totales={null} titulo="Menor rotación" />
      </Tarjeta>
    </div>
  );
}

/** Versión para impresión (tabla simple en blanco y negro). */
function InformeImprimible({ informe, nombreSucursal }: { informe: InformeTabular; nombreSucursal: string }) {
  const filas = informe.totales ? [...informe.filas, informe.totales] : informe.filas;
  return (
    <article className="font-sans text-[11px] text-black">
      <header className="mb-3">
        <p className="text-sm font-bold uppercase">Zapatería Don David</p>
        <p className="text-base font-semibold">{informe.titulo}</p>
        <p>
          {nombreSucursal} · {formatearFecha(informe.filtros.fecha_inicio)} – {formatearFecha(informe.filtros.fecha_fin)} · generado{' '}
          {formatearFechaHora(informe.generado_en)}
        </p>
      </header>
      <table className="w-full border-collapse">
        <thead>
          <tr>
            {informe.columnas.map((c) => (
              <th key={c.clave} className="border-b border-black px-1 py-1 text-left font-semibold">
                {c.etiqueta}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {filas.map((fila, i) => (
            <tr key={i} className={i === informe.filas.length ? 'font-bold' : undefined}>
              {informe.columnas.map((c) => (
                <td key={c.clave} className="border-b border-slate-300 px-1 py-0.5">
                  {formatearCelda(fila[c.clave], c.tipo)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </article>
  );
}
