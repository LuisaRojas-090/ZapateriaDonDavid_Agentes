/**
 * Validadores por formulario: esquema (pasos 1–4) + reglas cruzadas (paso 5).
 * Todos devuelven `{ esValido, erroresPorCampo }` acumulando todos los errores.
 * Las reglas que dependen de datos guardados (stock, precios del SKU, saldo del apartado)
 * viven en precios.ts, apartados.ts, inventario.ts y traspasos.ts y las aplica el caso de uso.
 */
import { pesosACentavos } from '../comunes/dinero.js';
import type { ErroresPorCampo } from '../errores/errores.js';
import {
  agregarError,
  resultadoDesdeErrores,
  tieneErrores,
  validarFormulario,
  type EsquemaFormulario,
  type ResultadoValidacion,
} from './motor_validacion.js';
import * as E from './esquemas.js';
import { validarConsistenciaPrecios } from './precios.js';

type Datos = Readonly<Record<string, unknown>>;

const comoDatos = (valor: unknown): Datos =>
  typeof valor === 'object' && valor !== null && !Array.isArray(valor) ? (valor as Datos) : {};

/** Ejecuta el esquema y luego las reglas cruzadas, que reciben los errores ya acumulados. */
function validarCon(
  esquema: EsquemaFormulario,
  entrada: unknown,
  cruzadas?: (datos: Datos, errores: ErroresPorCampo) => void,
): ResultadoValidacion {
  const { erroresPorCampo } = validarFormulario(esquema, entrada);
  cruzadas?.(comoDatos(entrada), erroresPorCampo);
  return resultadoDesdeErrores(erroresPorCampo);
}

/** Confirmación de contraseña: solo se compara si ambos campos pasaron sus reglas. */
function confirmarContrasena(datos: Datos, errores: ErroresPorCampo, campoContrasena: string): void {
  if (tieneErrores(errores, campoContrasena) || tieneErrores(errores, 'confirmacion_contrasena')) return;
  if (datos[campoContrasena] !== datos['confirmacion_contrasena']) {
    agregarError(errores, 'confirmacion_contrasena', 'Las contraseñas no coinciden.');
  }
}

/** Todo rol distinto de DUENO debe tener una sucursal asignada. */
function exigirSucursalSegunRol(datos: Datos, errores: ErroresPorCampo): void {
  if (tieneErrores(errores, 'rol') || tieneErrores(errores, 'sucursal_id')) return;
  const sinSucursal = datos['sucursal_id'] === undefined || datos['sucursal_id'] === null || datos['sucursal_id'] === '';
  if (datos['rol'] !== 'DUENO' && sinSucursal) {
    agregarError(errores, 'sucursal_id', 'Selecciona la sucursal asignada: es obligatoria para este rol.');
  }
}

function preciosCruzados(datos: Datos, errores: ErroresPorCampo): void {
  const campos = ['precio_publico', 'precio_minimo', 'costo_adquisicion'] as const;
  if (campos.some((campo) => tieneErrores(errores, campo))) return;
  validarConsistenciaPrecios(
    {
      precio_publico: pesosACentavos(datos['precio_publico'] as number),
      precio_minimo: pesosACentavos(datos['precio_minimo'] as number),
      costo_adquisicion: pesosACentavos(datos['costo_adquisicion'] as number),
    },
    errores,
  );
}

// ───────────────────────── Autenticación ─────────────────────────

export const validarLogin = (entrada: unknown) => validarCon(E.ESQUEMA_LOGIN, entrada);

export const validarRegistroEmpleado = (entrada: unknown) =>
  validarCon(E.ESQUEMA_REGISTRO_EMPLEADO, entrada, (datos, errores) => {
    confirmarContrasena(datos, errores, 'contrasena');
    exigirSucursalSegunRol(datos, errores);
  });

export const validarRecuperarContrasena = (entrada: unknown) => validarCon(E.ESQUEMA_RECUPERAR_CONTRASENA, entrada);

export const validarRestablecerContrasena = (entrada: unknown) =>
  validarCon(E.ESQUEMA_RESTABLECER_CONTRASENA, entrada, (datos, errores) =>
    confirmarContrasena(datos, errores, 'contrasena_nueva'),
  );

// ───────────────────────── Catálogos ─────────────────────────

export const validarSucursal = (entrada: unknown) => validarCon(E.ESQUEMA_SUCURSAL, entrada);

export const validarReglasComerciales = (entrada: unknown) => validarCon(E.ESQUEMA_REGLAS_COMERCIALES, entrada);

export const validarActualizacionEmpleado = (entrada: unknown) =>
  validarCon(E.ESQUEMA_ACTUALIZAR_EMPLEADO, entrada, exigirSucursalSegunRol);

export const validarEstadoEmpleado = (entrada: unknown) => validarCon(E.ESQUEMA_ESTADO_EMPLEADO, entrada);

export const validarCliente = (entrada: unknown) => validarCon(E.ESQUEMA_CLIENTE, entrada);

export const validarAltaCalzado = (entrada: unknown) =>
  validarCon(E.ESQUEMA_ALTA_CALZADO, entrada, (datos, errores) => {
    preciosCruzados(datos, errores);
    const existencias = datos['existencias_iniciales'];
    if (Array.isArray(existencias)) {
      const vistas = new Set<unknown>();
      existencias.forEach((existencia: unknown, indice) => {
        const sucursal = comoDatos(existencia)['sucursal_id'];
        if (vistas.has(sucursal)) {
          agregarError(errores, `existencias_iniciales[${indice}].sucursal_id`, 'Esta sucursal ya está en la lista.');
        }
        vistas.add(sucursal);
      });
    }
  });

export const validarEdicionCalzado = (entrada: unknown) => validarCon(E.ESQUEMA_EDICION_CALZADO, entrada);

export const validarCambioPrecios = (entrada: unknown) =>
  validarCon(E.ESQUEMA_CAMBIO_PRECIOS, entrada, preciosCruzados);

export const validarVisibilidadCalzado = (entrada: unknown) => validarCon(E.ESQUEMA_VISIBILIDAD_CALZADO, entrada);

export const validarEstadoCalzado = (entrada: unknown) => validarCon(E.ESQUEMA_ESTADO_CALZADO, entrada);

// ───────────────────────── Ventas y apartados ─────────────────────────

/**
 * Venta: esquema + líneas no repetidas por calzado. Las rebajas contra el SKU y la
 * configuración de la sucursal se validan con `validarRebajasVenta` (precios.ts).
 */
export const validarVenta = (entrada: unknown) =>
  validarCon(E.ESQUEMA_VENTA, entrada, (datos, errores) => {
    const detalles = datos['detalles'];
    if (!Array.isArray(detalles)) return;
    const vistos = new Set<unknown>();
    detalles.forEach((linea: unknown, indice) => {
      const calzado = comoDatos(linea)['calzado_id'];
      if (calzado !== undefined && vistos.has(calzado)) {
        agregarError(errores, `detalles[${indice}].calzado_id`, 'Este calzado ya está en otra línea: ajusta la cantidad.');
      }
      vistos.add(calzado);
    });
  });

export const validarDevolucion = (entrada: unknown) => validarCon(E.ESQUEMA_DEVOLUCION, entrada);

/** Apartado: esquema + fecha límite futura (respecto a `ahora`). El anticipo mínimo lo valida `validarAnticipoInicial`. */
export const validarApartado = (entrada: unknown, ahora: Date) =>
  validarCon(E.ESQUEMA_APARTADO, entrada, (datos, errores) => {
    const fechaLimite = datos['fecha_limite'];
    if (typeof fechaLimite === 'string' && !tieneErrores(errores, 'fecha_limite')) {
      if (new Date(fechaLimite).getTime() <= ahora.getTime()) {
        agregarError(errores, 'fecha_limite', 'La fecha límite debe ser posterior a hoy.');
      }
    }
  });

export const validarAbono = (entrada: unknown) => validarCon(E.ESQUEMA_ABONO, entrada);

export const validarCancelacionApartado = (entrada: unknown) => validarCon(E.ESQUEMA_CANCELACION_APARTADO, entrada);

export const validarLoteSincronizacion = (entrada: unknown) =>
  validarCon(E.ESQUEMA_LOTE_SINCRONIZACION, entrada, (datos, errores) => {
    const operaciones = datos['operaciones'];
    if (!Array.isArray(operaciones)) return;
    const vistas = new Set<unknown>();
    operaciones.forEach((operacion: unknown, indice) => {
      const uuid = comoDatos(operacion)['operacion_offline_uuid'];
      if (uuid !== undefined && vistas.has(uuid)) {
        agregarError(errores, `operaciones[${indice}].operacion_offline_uuid`, 'Operación repetida dentro del lote.');
      }
      vistas.add(uuid);
    });
  });

// ───────────────────────── Logística ─────────────────────────

/** Movimiento: `calzado_destino_id` obligatorio y distinto del origen solo en CAMBIO_TALLA. */
export const validarMovimientoAlmacen = (entrada: unknown) =>
  validarCon(E.ESQUEMA_MOVIMIENTO_ALMACEN, entrada, (datos, errores) => {
    if (tieneErrores(errores, 'tipo')) return;
    const destino = datos['calzado_destino_id'];
    const tieneDestino = typeof destino === 'string' && destino.trim() !== '';
    if (datos['tipo'] === 'CAMBIO_TALLA') {
      if (!tieneDestino) {
        agregarError(errores, 'calzado_destino_id', 'Selecciona la talla destino del cambio.');
      } else if (destino === datos['calzado_id']) {
        agregarError(errores, 'calzado_destino_id', 'La talla destino debe ser diferente de la talla de origen.');
      }
    } else if (tieneDestino) {
      agregarError(errores, 'calzado_destino_id', 'Solo los cambios de talla llevan calzado destino.');
    }
  });

export const validarSolicitudTraspaso = (entrada: unknown) =>
  validarCon(E.ESQUEMA_SOLICITUD_TRASPASO, entrada, (datos, errores) => {
    if (tieneErrores(errores, 'sucursal_origen_id') || tieneErrores(errores, 'sucursal_destino_id')) return;
    if (datos['sucursal_origen_id'] === datos['sucursal_destino_id']) {
      agregarError(errores, 'sucursal_destino_id', 'La sucursal destino debe ser diferente de la sucursal origen.');
    }
  });

export const validarRechazoTraspaso = (entrada: unknown) => validarCon(E.ESQUEMA_RECHAZO_TRASPASO, entrada);

// ───────────────────────── Caja y API pública ─────────────────────────

export const validarConsultaCorte = (entrada: unknown) => validarCon(E.ESQUEMA_CONSULTA_CORTE, entrada);

export const validarConsultaApartadoPublica = (entrada: unknown) =>
  validarCon(E.ESQUEMA_CONSULTA_APARTADO_PUBLICA, entrada);
