import { useCallback, useEffect, useRef, useState } from 'react';

/** Eventos que cuentan como actividad del usuario. */
export const EVENTOS_ACTIVIDAD = ['mousemove', 'keydown', 'click', 'touchstart'] as const;

export interface OpcionesMonitorInactividad {
  /** Solo vigila mientras haya sesión. */
  activo: boolean;
  /** Tiempo total sin actividad antes de cerrar la sesión. */
  limiteMs: number;
  /** Anticipación del aviso previo al cierre. */
  avisoMs: number;
  /** Se ejecuta una sola vez al agotarse el tiempo. */
  alExpirar: () => void;
}

export interface EstadoMonitorInactividad {
  /** `true` mientras se muestra el aviso previo. */
  mostrandoAviso: boolean;
  /** Segundos que faltan para el cierre automático (solo relevante con el aviso visible). */
  segundosRestantes: number;
  /** Reinicia el contador (botón «Seguir conectado»). */
  continuar: () => void;
}

const INTERVALO_REVISION_MS = 1000;

/**
 * Monitor global de inactividad basado en marcas de tiempo (no en un solo `setTimeout`),
 * así sigue siendo exacto aunque el navegador ralentice los temporizadores de pestañas ocultas.
 * Mientras el aviso está visible, mover el ratón ya no cuenta: el usuario debe confirmar.
 */
export function useMonitorInactividad({ activo, limiteMs, avisoMs, alExpirar }: OpcionesMonitorInactividad): EstadoMonitorInactividad {
  const ultimaActividad = useRef(Date.now());
  const avisoVisible = useRef(false);
  const expirado = useRef(false);
  const alExpirarRef = useRef(alExpirar);
  alExpirarRef.current = alExpirar;

  const [mostrandoAviso, setMostrandoAviso] = useState(false);
  const [segundosRestantes, setSegundosRestantes] = useState(Math.ceil(avisoMs / 1000));

  const continuar = useCallback(() => {
    ultimaActividad.current = Date.now();
    avisoVisible.current = false;
    setMostrandoAviso(false);
  }, []);

  useEffect(() => {
    if (!activo) {
      avisoVisible.current = false;
      setMostrandoAviso(false);
      return;
    }

    ultimaActividad.current = Date.now();
    expirado.current = false;

    const registrarActividad = () => {
      if (!avisoVisible.current) ultimaActividad.current = Date.now();
    };

    const revisar = () => {
      if (expirado.current) return;
      const restante = limiteMs - (Date.now() - ultimaActividad.current);
      if (restante <= 0) {
        expirado.current = true;
        avisoVisible.current = false;
        setMostrandoAviso(false);
        alExpirarRef.current();
        return;
      }
      if (restante <= avisoMs) {
        avisoVisible.current = true;
        setMostrandoAviso(true);
        setSegundosRestantes(Math.ceil(restante / 1000));
      }
    };

    for (const evento of EVENTOS_ACTIVIDAD) window.addEventListener(evento, registrarActividad, { passive: true });
    // Al volver a la pestaña se revisa de inmediato (el intervalo pudo estar congelado).
    document.addEventListener('visibilitychange', revisar);
    const intervalo = window.setInterval(revisar, INTERVALO_REVISION_MS);

    return () => {
      for (const evento of EVENTOS_ACTIVIDAD) window.removeEventListener(evento, registrarActividad);
      document.removeEventListener('visibilitychange', revisar);
      window.clearInterval(intervalo);
    };
  }, [activo, limiteMs, avisoMs]);

  return { mostrandoAviso, segundosRestantes, continuar };
}
