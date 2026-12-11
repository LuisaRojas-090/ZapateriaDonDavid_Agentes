/**
 * Capa de DOMINIO — no depende de nada (ni express, ni pg, ni bcrypt, ni jsonwebtoken).
 */
export * from './comunes/dinero.js';
export * from './comunes/fechas.js';
export * from './comunes/normalizacion.js';
export * from './errores/errores.js';
export * from './entidades/index.js';
export * from './reglas/index.js';
export * from './permisos/permisos.js';
export * from './sanitizadores/sanitizar_calzado.js';
export * from './contrato/respuestas.js';
export * from './contrato/contrato_rest.js';
