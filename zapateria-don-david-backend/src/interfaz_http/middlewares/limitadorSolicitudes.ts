/**
 * `limitadorSolicitudes`: rate limiting en memoria por IP con ventana fija (agente 09).
 *
 * Se implementa sin librerías porque el stack aprobado no incluye una (hallazgo 7.13). Es
 * suficiente para un solo proceso Node; con varias réplicas detrás de un balanceador cada
 * una lleva su propia cuenta (límite efectivo = límite × réplicas).
 *
 * Al superar el límite responde 429 con el mismo envoltorio de error del contrato y las
 * cabeceras `Retry-After` y `RateLimit-*` (borrador IETF), para que el frontend muestre
 * un mensaje claro en vez de un error genérico.
 *
 * Detrás de un proxy inverso hay que configurar `TRUST_PROXY` para que `req.ip` sea la IP
 * real del visitante (ver `aplicacion.ts`).
 */
import type { RequestHandler } from 'express';

export interface OpcionesLimitador {
  /** Duración de la ventana en milisegundos. */
  ventanaMs: number;
  /** Solicitudes permitidas por IP dentro de la ventana. */
  maximo: number;
  /** Prefijo para separar contadores de distintos limitadores. */
  nombre: string;
  /** Mensaje en español para el 429. */
  mensaje?: string;
}

interface Contador {
  solicitudes: number;
  reiniciaEn: number;
}

/** Cuerpo del 429: mismo envoltorio `{ exito: false, codigo, mensaje }` del contrato. */
interface RespuestaLimite {
  exito: false;
  codigo: 'DEMASIADAS_SOLICITUDES';
  mensaje: string;
}

const MENSAJE_POR_DEFECTO = 'Hiciste demasiadas solicitudes en poco tiempo. Espera un momento e inténtalo de nuevo.';

export function limitadorSolicitudes(opciones: OpcionesLimitador): RequestHandler {
  const { ventanaMs, maximo, nombre } = opciones;
  if (!Number.isInteger(maximo) || maximo < 1 || !Number.isInteger(ventanaMs) || ventanaMs < 1000) {
    throw new Error(`Configuración inválida del limitador "${nombre}".`);
  }
  const contadores = new Map<string, Contador>();

  // Limpieza periódica de ventanas vencidas para no acumular memoria; no retiene el proceso.
  const limpieza = setInterval(() => {
    const ahora = Date.now();
    for (const [clave, contador] of contadores) {
      if (contador.reiniciaEn <= ahora) contadores.delete(clave);
    }
  }, ventanaMs);
  limpieza.unref();

  return (req, res, next) => {
    const ahora = Date.now();
    const clave = `${nombre}:${req.ip ?? req.socket.remoteAddress ?? 'desconocida'}`;
    let contador = contadores.get(clave);
    if (!contador || contador.reiniciaEn <= ahora) {
      contador = { solicitudes: 0, reiniciaEn: ahora + ventanaMs };
      contadores.set(clave, contador);
    }
    contador.solicitudes += 1;

    const segundosRestantes = Math.max(1, Math.ceil((contador.reiniciaEn - ahora) / 1000));
    res.setHeader('RateLimit-Limit', String(maximo));
    res.setHeader('RateLimit-Remaining', String(Math.max(0, maximo - contador.solicitudes)));
    res.setHeader('RateLimit-Reset', String(segundosRestantes));

    if (contador.solicitudes > maximo) {
      res.setHeader('Retry-After', String(segundosRestantes));
      const cuerpo: RespuestaLimite = {
        exito: false,
        codigo: 'DEMASIADAS_SOLICITUDES',
        mensaje: opciones.mensaje ?? MENSAJE_POR_DEFECTO,
      };
      res.status(429).json(cuerpo);
      return;
    }
    next();
  };
}
