import { Boton, Modal } from '@/presentacion/componentes/ui';

export interface ModalAvisoInactividadProps {
  abierto: boolean;
  segundosRestantes: number;
  alContinuar: () => void;
  alCerrarSesion: () => void;
}

/** Aviso previo al cierre automático por inactividad. Cerrar el modal equivale a seguir conectado. */
export function ModalAvisoInactividad({ abierto, segundosRestantes, alContinuar, alCerrarSesion }: ModalAvisoInactividadProps) {
  return (
    <Modal
      abierto={abierto}
      alCerrar={alContinuar}
      cerrarConFondo={false}
      tamano="sm"
      icono="timer"
      claseIcono="bg-amber-50 text-amber-600"
      titulo="¿Sigues ahí?"
      descripcion="Por seguridad, tu sesión se cerrará por inactividad."
      acciones={
        <>
          <Boton variante="secundario" onClick={alCerrarSesion} iconoInicio="logout">
            Cerrar sesión
          </Boton>
          <Boton onClick={alContinuar} iconoInicio="check" autoFocus>
            Seguir conectado
          </Boton>
        </>
      }
    >
      <p className="text-sm text-slate-600" aria-live="polite">
        La sesión se cerrará en{' '}
        <strong className="tabular-nums text-slate-900">
          {segundosRestantes} {segundosRestantes === 1 ? 'segundo' : 'segundos'}
        </strong>
        . Los datos que no hayas guardado se perderán.
      </p>
    </Modal>
  );
}
