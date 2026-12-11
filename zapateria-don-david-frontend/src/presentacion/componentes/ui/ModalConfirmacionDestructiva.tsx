import { useEffect, useState, type ReactNode } from 'react';
import { Boton } from './Boton';
import { CampoTexto } from './CampoTexto';
import { Modal } from './Modal';

export interface ModalConfirmacionDestructivaProps {
  abierto: boolean;
  alCerrar: () => void;
  /** Puede devolver una promesa: el botón muestra carga y el modal no se puede cerrar mientras tanto. */
  alConfirmar: () => unknown;
  titulo: ReactNode;
  /** Consecuencias de la acción (qué se pierde, si es reversible). */
  descripcion: ReactNode;
  textoConfirmar?: string;
  textoCancelar?: string;
  /**
   * Confirmación explícita: el usuario debe escribir este texto (ej. el folio del apartado
   * o el nombre del empleado) para habilitar el botón.
   */
  palabraConfirmacion?: string;
  /** Contenido adicional (resumen del registro, campo de motivo). */
  children?: ReactNode;
  /** Deshabilita la confirmación por una condición externa (ej. falta el motivo). */
  confirmacionDeshabilitada?: boolean;
}

/**
 * Alerta para acciones irreversibles o delicadas: cancelar apartados, suspender empleados,
 * dar de baja productos. Énfasis visual en `rose-600` y confirmación explícita.
 */
export function ModalConfirmacionDestructiva({
  abierto,
  alCerrar,
  alConfirmar,
  titulo,
  descripcion,
  textoConfirmar = 'Sí, continuar',
  textoCancelar = 'Cancelar',
  palabraConfirmacion,
  children,
  confirmacionDeshabilitada = false,
}: ModalConfirmacionDestructivaProps) {
  const [texto, setTexto] = useState('');
  const [procesando, setProcesando] = useState(false);

  useEffect(() => {
    if (!abierto) setTexto('');
  }, [abierto]);

  const coincide = !palabraConfirmacion || texto.trim().toUpperCase() === palabraConfirmacion.trim().toUpperCase();

  async function confirmar() {
    setProcesando(true);
    try {
      await alConfirmar();
    } finally {
      setProcesando(false);
    }
  }

  return (
    <Modal
      abierto={abierto}
      alCerrar={alCerrar}
      titulo={titulo}
      descripcion={descripcion}
      icono="warning"
      claseIcono="bg-rose-100 text-rose-600"
      tamano="sm"
      cerrarConFondo={false}
      bloqueado={procesando}
      acciones={
        <>
          <Boton variante="secundario" onClick={alCerrar} disabled={procesando} data-autofoco>
            {textoCancelar}
          </Boton>
          <Boton
            variante="peligro"
            iconoInicio="delete"
            onClick={confirmar}
            cargando={procesando}
            textoCargando="Procesando…"
            disabled={!coincide || confirmacionDeshabilitada}
          >
            {textoConfirmar}
          </Boton>
        </>
      }
    >
      {(children || palabraConfirmacion) && (
        <div className="space-y-4">
          {children}
          {palabraConfirmacion && (
            <CampoTexto
              etiqueta={
                <>
                  Para confirmar escribe <strong className="font-semibold text-rose-600">{palabraConfirmacion}</strong>
                </>
              }
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              autoComplete="off"
              disabled={procesando}
              reservarEspacioMensaje={false}
            />
          )}
        </div>
      )}
    </Modal>
  );
}
