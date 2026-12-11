import { REGLAS_NEGOCIO } from '@/dominio';
import { cx, Icono } from '@/presentacion/componentes/ui';

interface Requisito {
  etiqueta: string;
  cumple: (t: string) => boolean;
}

/** Requisitos mínimos de SUP-06 (los mismos que valida `esContrasenaSegura`). */
const REQUISITOS: Requisito[] = [
  { etiqueta: `${REGLAS_NEGOCIO.CONTRASENA_MIN} caracteres o más`, cumple: (t) => t.length >= REGLAS_NEGOCIO.CONTRASENA_MIN },
  { etiqueta: 'Una mayúscula', cumple: (t) => /[A-ZÁÉÍÓÚÑ]/.test(t) },
  { etiqueta: 'Una minúscula', cumple: (t) => /[a-záéíóúñ]/.test(t) },
  { etiqueta: 'Un número', cumple: (t) => /\d/.test(t) },
];

const NIVELES = [
  { etiqueta: 'Muy débil', color: 'bg-rose-500', texto: 'text-rose-600' },
  { etiqueta: 'Débil', color: 'bg-rose-500', texto: 'text-rose-600' },
  { etiqueta: 'Aceptable', color: 'bg-amber-500', texto: 'text-amber-700' },
  { etiqueta: 'Buena', color: 'bg-emerald-500', texto: 'text-emerald-700' },
  { etiqueta: 'Fuerte', color: 'bg-emerald-600', texto: 'text-emerald-700' },
] as const;

/** Puntaje 0–4: requisitos mínimos + extras (12+ caracteres, símbolo). */
export function calcularFortaleza(contrasena: string): number {
  if (!contrasena) return 0;
  const minimos = REQUISITOS.filter((r) => r.cumple(contrasena)).length;
  if (minimos < REQUISITOS.length) return Math.min(minimos, 2);
  const extras = Number(contrasena.length >= 12) + Number(/[^A-Za-z0-9ÁÉÍÓÚÑáéíóúñ]/.test(contrasena));
  return 2 + Math.min(extras, 2);
}

/** Indicador visual de fortaleza con la lista de requisitos de la política de contraseñas. */
export function IndicadorFortaleza({ contrasena }: { contrasena: string }) {
  const puntaje = calcularFortaleza(contrasena);
  const nivel = NIVELES[puntaje];

  return (
    <div className="mt-2 space-y-2" aria-live="polite">
      <div className="flex items-center gap-3">
        <div className="flex flex-1 gap-1" aria-hidden>
          {[1, 2, 3, 4].map((i) => (
            <span key={i} className={cx('h-1.5 flex-1 rounded-full transition-colors', contrasena && i <= Math.max(puntaje, 1) ? nivel.color : 'bg-slate-200')} />
          ))}
        </div>
        <span className={cx('w-20 text-right text-xs font-semibold', contrasena ? nivel.texto : 'text-slate-400')}>
          {contrasena ? nivel.etiqueta : 'Sin capturar'}
        </span>
      </div>
      <ul className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
        {REQUISITOS.map((r) => {
          const ok = r.cumple(contrasena);
          return (
            <li key={r.etiqueta} className={cx('flex items-center gap-1', ok ? 'text-emerald-700' : 'text-slate-500')}>
              <Icono nombre={ok ? 'check_circle' : 'radio_button_unchecked'} tamano="sm" relleno={ok} />
              <span>
                {r.etiqueta}
                <span className="sr-only">{ok ? ' (cumplido)' : ' (pendiente)'}</span>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
