import { clonar, simularLatencia, verificarConexion, type BaseDatosMock } from '../baseDatosMock';

/**
 * Base de los repositorios simulados:
 * - `leer`: simula latencia y devuelve copias (las lecturas funcionan sin red, como la caché local).
 * - `escribir`: además exige conexión; sin red lanza ErrorSinConexion para activar la cola offline.
 * Cada `escribir` valida todo antes de mutar, para comportarse como una transacción.
 */
export abstract class RepositorioMock {
  protected readonly bd: BaseDatosMock;
  private readonly latenciaMs: number;

  constructor(bd: BaseDatosMock, latenciaMs: number) {
    this.bd = bd;
    this.latenciaMs = latenciaMs;
  }

  protected async leer<T>(consulta: () => T): Promise<T> {
    await simularLatencia(this.latenciaMs);
    return clonar(consulta());
  }

  protected async escribir<T>(operacion: () => T): Promise<T> {
    await simularLatencia(this.latenciaMs);
    verificarConexion();
    return clonar(operacion());
  }
}

/** Compara textos sin distinguir mayúsculas ni acentos. */
export function normalizarBusqueda(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

export function contieneTexto(campos: (string | number | null | undefined)[], busqueda: string): boolean {
  const b = normalizarBusqueda(busqueda);
  return campos.some((c) => c !== null && c !== undefined && normalizarBusqueda(String(c)).includes(b));
}

export const porFechaDesc = <T>(campo: (x: T) => string) => (a: T, b: T) => campo(b).localeCompare(campo(a));
