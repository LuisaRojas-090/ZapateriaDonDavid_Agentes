import { useEffect, useRef, type RefObject } from 'react';

const ENFOCABLES =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Comportamiento accesible común a modales y cajones:
 * cierre con Escape, bloqueo del scroll del fondo, trampa de foco y devolución del foco al cerrar.
 */
export function useDialogo(abierto: boolean, alCerrar: () => void, panel: RefObject<HTMLElement | null>) {
  const cerrarRef = useRef(alCerrar);
  cerrarRef.current = alCerrar;

  useEffect(() => {
    if (!abierto) return;
    const previo = document.activeElement as HTMLElement | null;
    const overflowPrevio = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const enfocarInicial = window.setTimeout(() => {
      const nodo = panel.current;
      if (!nodo) return;
      const preferido = nodo.querySelector<HTMLElement>('[data-autofoco]');
      (preferido ?? nodo.querySelector<HTMLElement>(ENFOCABLES) ?? nodo).focus();
    }, 0);

    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        cerrarRef.current();
        return;
      }
      if (e.key !== 'Tab' || !panel.current) return;
      const elementos = Array.from(panel.current.querySelectorAll<HTMLElement>(ENFOCABLES));
      if (!elementos.length) return;
      const primero = elementos[0];
      const ultimo = elementos[elementos.length - 1];
      if (e.shiftKey && document.activeElement === primero) {
        e.preventDefault();
        ultimo.focus();
      } else if (!e.shiftKey && document.activeElement === ultimo) {
        e.preventDefault();
        primero.focus();
      }
    };
    document.addEventListener('keydown', alTeclear);

    return () => {
      window.clearTimeout(enfocarInicial);
      document.removeEventListener('keydown', alTeclear);
      document.body.style.overflow = overflowPrevio;
      previo?.focus?.();
    };
  }, [abierto, panel]);
}
