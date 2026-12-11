import { useEffect, useState } from 'react';
import { casosUso, modoDatos } from '@/infraestructura/contenedor';
import type { SucursalPublica } from '@/dominio';

/**
 * Página temporal que comprueba la conexión presentación → contenedor → casos de uso.
 * Se elimina cuando el agente 10-navegacion publique el árbol de rutas definitivo.
 */
export function PaginaInicioProvisional() {
  const [sucursales, setSucursales] = useState<SucursalPublica[]>([]);
  const [productos, setProductos] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let vigente = true;
    Promise.all([casosUso.catalogo.listarSucursales.ejecutar(), casosUso.catalogo.consultar.ejecutar()])
      .then(([s, p]) => {
        if (!vigente) return;
        setSucursales(s);
        setProductos(p.length);
      })
      .catch((e: unknown) => vigente && setError(e instanceof Error ? e.message : 'Error desconocido'));
    return () => {
      vigente = false;
    };
  }, []);

  return (
    <main className="mx-auto max-w-3xl p-6 font-sans">
      <h1 className="text-2xl font-bold">Zapatería Don David</h1>
      <p className="mt-1 text-sm text-gray-600">
        Base de arquitectura lista · fuente de datos: <strong>{modoDatos === 'mocks' ? 'datos simulados' : 'API REST'}</strong>
      </p>
      {error && <p className="mt-4 rounded bg-red-50 p-3 text-red-700">{error}</p>}
      <section className="mt-6">
        <h2 className="font-semibold">Sucursales activas ({sucursales.length})</h2>
        <ul className="mt-2 list-disc pl-5 text-sm">
          {sucursales.map((s) => (
            <li key={s.id}>
              {s.nombre} — {s.horario_atencion}
            </li>
          ))}
        </ul>
        {productos !== null && <p className="mt-4 text-sm">Productos visibles en el catálogo público: {productos}</p>}
      </section>
    </main>
  );
}
