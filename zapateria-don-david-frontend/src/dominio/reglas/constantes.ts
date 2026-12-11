/**
 * Supuestos aprobados en docs/formularios_validados.md (SUP-01 a SUP-10).
 * Si una cifra cambia, se cambia solo aquí.
 */
export const REGLAS_NEGOCIO = {
  /** SUP-01 */
  PORCENTAJE_ANTICIPO_MINIMO: 20,
  /** SUP-02 */
  DIAS_VIGENCIA_APARTADO: 30,
  /** SUP-03 */
  PORCENTAJE_REBAJA_POR_DEFECTO: 10,
  PORCENTAJE_REBAJA_TOPE: 50,
  /** SUP-05 */
  MINUTOS_INACTIVIDAD: 15,
  SEGUNDOS_AVISO_INACTIVIDAD: 60,
  /** SUP-06 */
  CONTRASENA_MIN: 8,
  CONTRASENA_MAX: 64,
  /** SUP-07 */
  TALLA_MIN: 12,
  TALLA_MAX: 32,
  TALLA_PASO: 0.5,
  /** SUP-09 */
  MONTO_MINIMO: 0.01,
  MONTO_MAXIMO: 999_999.99,
  /** F03 */
  MINUTOS_CADUCIDAD_CODIGO: 15,
  /** F17 */
  DIAS_MAX_RANGO_INFORME: 366,
  /** Umbral del panel para marcar existencias bajas. */
  EXISTENCIA_BAJA: 2,
} as const;
