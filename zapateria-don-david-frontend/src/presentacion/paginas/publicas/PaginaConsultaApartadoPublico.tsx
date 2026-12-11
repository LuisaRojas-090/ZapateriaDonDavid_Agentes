/**
 * Consulta pública de apartado (agente 09-catalogo) · ruta `/consulta-apartado`. Sin sesión.
 *
 * El cliente escribe su folio y su teléfono registrado (`catalogo.consultarApartado`) y ve, solo lectura:
 * estado, calzado, sucursal, barra de progreso de pago, saldo restante, fecha límite e historial de abonos.
 * Para dudas se ofrece el WhatsApp de la sucursal del apartado (cruce con `catalogo.listarSucursales`).
 */
import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ETIQUETAS_FORMA_PAGO, estaVencido, soloDigitos, type AbonoPublico, type ApartadoPublico } from '@/dominio';
import { casosUso } from '@/infraestructura/contenedor';
import { DatoDetalle, mensajeDeError, useCarga } from '@/presentacion/componentes/crud';
import {
  Alerta,
  Badge,
  BadgeEstado,
  BarraProgreso,
  Boton,
  CampoTexto,
  EstadoVacio,
  Icono,
  Tabla,
  formatearFecha,
  formatearFechaHora,
  formatearMoneda,
  type ColumnaTabla,
} from '@/presentacion/componentes/ui';
import { BotonWhatsApp } from './PaginaCatalogoPublico';

const FORMATO_FOLIO = /^[A-Za-z0-9-]{4,20}$/;

const columnasAbonos: ColumnaTabla<AbonoPublico>[] = [
  { clave: 'fecha', encabezado: 'Fecha', principal: true, celda: (a) => formatearFechaHora(a.fecha) },
  {
    clave: 'tipo',
    encabezado: 'Concepto',
    celda: (a) =>
      a.es_anticipo ? (
        <Badge tono="primario" tamano="sm">
          Anticipo
        </Badge>
      ) : (
        'Abono'
      ),
  },
  { clave: 'forma', encabezado: 'Forma de pago', celda: (a) => ETIQUETAS_FORMA_PAGO[a.forma_pago] },
  { clave: 'monto', encabezado: 'Monto', numerica: true, celda: (a) => <span className="font-semibold">{formatearMoneda(a.monto, { conCodigo: false })}</span> },
];

export function PaginaConsultaApartadoPublico() {
  const [parametros] = useSearchParams();
  const [folio, setFolio] = useState((parametros.get('folio') ?? '').toUpperCase());
  const [telefono, setTelefono] = useState('');
  const [errores, setErrores] = useState<{ folio?: string; telefono?: string }>({});
  const [consultando, setConsultando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [apartado, setApartado] = useState<ApartadoPublico | null>(null);

  async function consultar(e: FormEvent) {
    e.preventDefault();
    const nuevos: typeof errores = {};
    if (!FORMATO_FOLIO.test(folio.trim())) nuevos.folio = 'Escribe el folio de tu comprobante (ej. A-000123).';
    if (soloDigitos(telefono).length !== 10) nuevos.telefono = 'Escribe tu teléfono a 10 dígitos.';
    setErrores(nuevos);
    if (Object.keys(nuevos).length > 0) return;

    setConsultando(true);
    setError(null);
    try {
      setApartado(await casosUso.catalogo.consultarApartado.ejecutar(folio, telefono));
    } catch (err) {
      setApartado(null);
      setError(mensajeDeError(err, 'No pudimos consultar tu apartado. Intenta de nuevo en unos minutos.'));
    } finally {
      setConsultando(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <main className="mx-auto w-full max-w-3xl space-y-6 px-4 py-8 sm:px-6">
        <header className="text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-brand-primary-50 text-brand-primary-700">
            <Icono nombre="bookmark" tamano="lg" />
          </span>
          <h1 className="mt-3 text-2xl font-bold text-slate-900 sm:text-3xl">Consulta tu apartado</h1>
          <p className="mt-2 text-slate-600">Escribe el folio de tu comprobante y el teléfono con el que te registraste.</p>
        </header>

        <form onSubmit={consultar} noValidate aria-label="Consultar apartado" className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <CampoTexto
              etiqueta="Folio del apartado"
              obligatorio
              icono="confirmation_number"
              placeholder="Ej. A-000123"
              autoComplete="off"
              maxLength={20}
              value={folio}
              onChange={(e) => setFolio(e.target.value.toUpperCase())}
              error={errores.folio ?? null}
            />
            <CampoTexto
              etiqueta="Teléfono registrado"
              obligatorio
              icono="call"
              type="tel"
              inputMode="numeric"
              autoComplete="tel"
              placeholder="10 dígitos"
              maxLength={14}
              value={telefono}
              onChange={(e) => setTelefono(e.target.value)}
              error={errores.telefono ?? null}
            />
          </div>
          <Boton type="submit" iconoInicio="search" anchoCompleto tamano="lg" cargando={consultando} textoCargando="Consultando…">
            Consultar
          </Boton>
          <p className="text-center text-xs text-slate-500">Solo mostramos el estado de tu apartado; no se realizan pagos en línea.</p>
        </form>

        {error && (
          <Alerta tono="error" titulo="No encontramos tu apartado" alCerrar={() => setError(null)}>
            {error} Revisa que el folio y el teléfono coincidan con tu comprobante.
          </Alerta>
        )}

        {apartado && <ResultadoApartado apartado={apartado} />}

        <p className="text-center text-sm">
          <Link to="/catalogo" className="font-medium text-brand-primary-700 hover:underline">
            Ver catálogo
          </Link>
          {' · '}
          <Link to="/sucursales-horarios" className="font-medium text-brand-primary-700 hover:underline">
            Sucursales y horarios
          </Link>
        </p>
      </main>
    </div>
  );
}

function ResultadoApartado({ apartado: a }: { apartado: ApartadoPublico }) {
  const sucursales = useCarga(() => casosUso.catalogo.listarSucursales.ejecutar(), []);
  const sucursal = (sucursales.datos ?? []).find((s) => s.nombre.trim().toLowerCase() === a.sucursal_nombre.trim().toLowerCase()) ?? null;
  const vencido = estaVencido(a);
  const abonos = [...a.abonos].sort((x, y) => x.fecha.localeCompare(y.fecha));

  const mensaje =
    a.estado === 'LIQUIDADO'
      ? `Hola, mi apartado ${a.folio} ya está liquidado. ¿Cuándo puedo pasar por mi calzado (${a.descripcion_calzado})?`
      : `Hola, quisiera información sobre mi apartado ${a.folio} (${a.descripcion_calzado}). Mi saldo es de ${formatearMoneda(a.saldo_restante, { conCodigo: false })}.`;

  return (
    <section aria-label="Estado del apartado" className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-mono text-lg font-bold text-slate-900">{a.folio}</p>
          <p className="text-slate-700">{a.descripcion_calzado}</p>
          <p className="text-sm text-slate-500">Sucursal {a.sucursal_nombre}</p>
        </div>
        <BadgeEstado estado={vencido ? 'VENCIDO' : a.estado} />
      </div>

      <BarraProgreso
        tamano="lg"
        etiqueta="Avance de pago"
        valor={a.total_abonado}
        maximo={a.precio_total}
        tono={a.estado === 'CANCELADO' ? 'neutro' : undefined}
        detalle={`${formatearMoneda(a.total_abonado, { conCodigo: false })} de ${formatearMoneda(a.precio_total, { conCodigo: false })}`}
      />

      <dl className="grid grid-cols-2 gap-4 rounded-lg bg-slate-50 p-4 sm:grid-cols-4">
        <DatoDetalle etiqueta="Precio">{formatearMoneda(a.precio_total)}</DatoDetalle>
        <DatoDetalle etiqueta="Total abonado">{formatearMoneda(a.total_abonado)}</DatoDetalle>
        <DatoDetalle etiqueta="Saldo restante">
          <span className={a.estado === 'VIGENTE' && a.saldo_restante > 0 ? 'text-lg font-bold text-amber-700' : 'font-semibold'}>
            {formatearMoneda(a.saldo_restante)}
          </span>
        </DatoDetalle>
        <DatoDetalle etiqueta="Fecha límite">{formatearFecha(a.fecha_limite)}</DatoDetalle>
      </dl>

      {a.estado === 'LIQUIDADO' && (
        <Alerta tono="exito" titulo="¡Apartado liquidado!">
          Ya puedes recoger tu calzado en la sucursal {a.sucursal_nombre} presentando tu comprobante.
        </Alerta>
      )}
      {a.estado === 'CANCELADO' && (
        <Alerta tono="info" titulo="Apartado cancelado">
          Este apartado fue cancelado. Si tienes dudas, comunícate con la sucursal.
        </Alerta>
      )}
      {a.estado === 'VIGENTE' && vencido && (
        <Alerta tono="advertencia" titulo="La fecha límite ya pasó">
          Comunícate con la sucursal para conocer las opciones de tu apartado.
        </Alerta>
      )}
      {a.estado === 'VIGENTE' && !vencido && (
        <Alerta tono="info">
          Liquida tu saldo en la sucursal {a.sucursal_nombre} antes del {formatearFecha(a.fecha_limite)}. Los abonos se hacen en tienda.
        </Alerta>
      )}

      <div>
        <h2 className="mb-2 text-sm font-semibold text-slate-900">Historial de abonos</h2>
        <Tabla
          titulo="Historial de abonos"
          tamano="SMALL"
          puntoQuiebre="md"
          columnas={columnasAbonos}
          filas={abonos}
          obtenerClave={(x, i) => `${x.fecha}-${i}`}
          vacio={<EstadoVacio compacto icono="receipt_long" titulo="Sin abonos registrados" />}
        />
      </div>

      {sucursal && (
        <div className="flex flex-col gap-3 border-t border-slate-200 pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-sm text-slate-600">
            <p className="font-medium text-slate-900">{sucursal.nombre}</p>
            <p>{sucursal.domicilio}</p>
            <p>{sucursal.horario_atencion}</p>
          </div>
          <BotonWhatsApp whatsapp={sucursal.whatsapp} mensaje={mensaje}>
            Escribir a la sucursal
          </BotonWhatsApp>
        </div>
      )}
    </section>
  );
}
