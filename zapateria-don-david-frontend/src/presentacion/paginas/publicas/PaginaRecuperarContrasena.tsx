import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ESQUEMA_NUEVA_CONTRASENA,
  ESQUEMA_SOLICITAR_CODIGO,
  ErrorSinConexion,
  ErrorValidacion,
  REGLAS_NEGOCIO,
  type ValoresNuevaContrasena,
  type ValoresSolicitarCodigo,
} from '@/dominio';
import { casosUso } from '@/infraestructura/contenedor';
import { CampoContrasena } from '@/presentacion/componentes/autenticacion/CampoContrasena';
import { IndicadorFortaleza } from '@/presentacion/componentes/autenticacion/IndicadorFortaleza';
import { MarcoAutenticacion } from '@/presentacion/componentes/autenticacion/MarcoAutenticacion';
import { Alerta, Boton, CampoTexto, cx, Formulario, useFormularioReglas, useToast } from '@/presentacion/componentes/ui';
import { RUTAS_AUTENTICACION } from '@/presentacion/rutas/rutasAutenticacion';

const SOLICITUD_INICIAL: ValoresSolicitarCodigo = { correo: '' };
const NUEVA_INICIAL: ValoresNuevaContrasena = { codigo_verificacion: '', nueva_contrasena: '', confirmar_contrasena: '' };

function mensajeDeError(error: unknown, porDefecto: string): string {
  if (error instanceof ErrorValidacion || error instanceof ErrorSinConexion) return error.message;
  return porDefecto;
}

function Pasos({ actual }: { actual: 1 | 2 }) {
  const pasos = ['Solicitar código', 'Nueva contraseña'];
  return (
    <ol className="mb-6 flex items-center gap-3 text-xs font-medium" aria-label="Pasos">
      {pasos.map((nombre, i) => {
        const numero = i + 1;
        const activo = numero === actual;
        const hecho = numero < actual;
        return (
          <li key={nombre} className="flex flex-1 items-center gap-2" aria-current={activo ? 'step' : undefined}>
            <span
              className={cx(
                'flex h-6 w-6 shrink-0 items-center justify-center rounded-full',
                activo && 'bg-brand-primary text-white',
                hecho && 'bg-emerald-600 text-white',
                !activo && !hecho && 'bg-slate-200 text-slate-600',
              )}
            >
              {numero}
            </span>
            <span className={activo ? 'text-slate-900' : 'text-slate-500'}>{nombre}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** F03 · Recuperación de contraseña en dos pasos (`/recuperar-contrasena`). */
export function PaginaRecuperarContrasena() {
  const toast = useToast();
  const navegar = useNavigate();
  const [paso, setPaso] = useState<1 | 2>(1);
  const [correo, setCorreo] = useState('');
  const [confirmacion, setConfirmacion] = useState<string | null>(null);
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);

  const solicitud = useFormularioReglas({ esquema: ESQUEMA_SOLICITAR_CODIGO, valoresIniciales: SOLICITUD_INICIAL, contexto: undefined });
  const nueva = useFormularioReglas({ esquema: ESQUEMA_NUEVA_CONTRASENA, valoresIniciales: NUEVA_INICIAL, contexto: undefined });

  const solicitarCodigo = solicitud.enviar(async (valores) => {
    setErrorGeneral(null);
    try {
      // Respuesta neutral: el mismo mensaje exista o no el correo.
      const mensaje = await casosUso.autenticacion.solicitarRecuperacion.ejecutar(valores);
      setCorreo(valores.correo.trim().toLowerCase());
      setConfirmacion(mensaje);
      nueva.reiniciar();
      setPaso(2);
    } catch (error) {
      if (error instanceof ErrorValidacion) solicitud.asignarErrores(error.errores);
      setErrorGeneral(mensajeDeError(error, 'No pudimos procesar la solicitud. Intenta de nuevo.'));
    }
  });

  const restablecer = nueva.enviar(async (valores) => {
    setErrorGeneral(null);
    try {
      await casosUso.autenticacion.restablecerContrasena.ejecutar(correo, valores);
      toast.exito('Contraseña actualizada', 'Ya puedes iniciar sesión con tu nueva contraseña.');
      navegar(RUTAS_AUTENTICACION.iniciarSesion, { replace: true });
    } catch (error) {
      nueva.reiniciar({ ...valores, nueva_contrasena: '', confirmar_contrasena: '' });
      if (error instanceof ErrorValidacion && Object.keys(error.errores).length > 0) nueva.asignarErrores(error.errores);
      setErrorGeneral(mensajeDeError(error, 'El código no es válido o ya expiró. Solicita uno nuevo.'));
    }
  });

  return (
    <MarcoAutenticacion
      titulo="Recuperar contraseña"
      subtitulo={paso === 1 ? 'Escribe el correo con el que te registró el Dueño.' : `Restableciendo el acceso de ${correo}`}
      pie={
        <Link to={RUTAS_AUTENTICACION.iniciarSesion} className="font-medium text-brand-primary-700 hover:underline">
          Volver a iniciar sesión
        </Link>
      }
    >
      <Pasos actual={paso} />

      {paso === 1 ? (
        <Formulario onSubmit={solicitarCodigo} aria-label="Solicitar código de recuperación">
          {errorGeneral && <Alerta tono="error">{errorGeneral}</Alerta>}
          <CampoTexto {...solicitud.campo('correo')} icono="mail" autoFocus />
          <Boton type="submit" anchoCompleto tamano="lg" cargando={solicitud.enviando} textoCargando="Enviando…" iconoFin="send">
            Enviar código
          </Boton>
        </Formulario>
      ) : (
        <Formulario onSubmit={restablecer} aria-label="Establecer nueva contraseña">
          {confirmacion && (
            <Alerta tono="info" titulo="Revisa tu correo">
              {confirmacion} El código vence en {REGLAS_NEGOCIO.MINUTOS_CADUCIDAD_CODIGO} minutos.
            </Alerta>
          )}
          {errorGeneral && <Alerta tono="error">{errorGeneral}</Alerta>}
          <CampoTexto
            {...nueva.campo('codigo_verificacion')}
            icono="pin"
            inputMode="numeric"
            autoComplete="one-time-code"
            className="font-mono tracking-[0.4em]"
            autoFocus
          />
          <CampoContrasena
            {...nueva.campo('nueva_contrasena')}
            autoComplete="new-password"
            complemento={<IndicadorFortaleza contrasena={nueva.valores.nueva_contrasena} />}
          />
          <CampoContrasena {...nueva.campo('confirmar_contrasena')} autoComplete="new-password" />
          <div className="flex flex-col-reverse gap-3 sm:flex-row">
            <Boton
              variante="secundario"
              iconoInicio="arrow_back"
              onClick={() => {
                setPaso(1);
                setErrorGeneral(null);
                setConfirmacion(null);
              }}
            >
              Cambiar correo
            </Boton>
            <Boton type="submit" className="flex-1" cargando={nueva.enviando} textoCargando="Guardando…" iconoFin="check">
              Guardar contraseña
            </Boton>
          </div>
        </Formulario>
      )}
    </MarcoAutenticacion>
  );
}
