/** Casos de uso de catálogos maestros (agente 05). */
import { GestionClientes } from './clientes.js';
import type { DependenciasCatalogos } from './dependencias.js';
import { GestionEmpleados } from './empleados.js';
import { GestionInventario } from './inventario.js';
import { GestionSucursales } from './sucursales.js';

export * from './dependencias.js';
export * from './dtos.js';
export * from './sucursales.js';
export * from './empleados.js';
export * from './clientes.js';
export * from './inventario.js';

export interface CasosUsoCatalogos {
  sucursales: GestionSucursales;
  empleados: GestionEmpleados;
  clientes: GestionClientes;
  inventario: GestionInventario;
}

/** Fábrica para el contenedor (agente 02, al cerrar la Fase 3). */
export function crearCasosUsoCatalogos(deps: DependenciasCatalogos): CasosUsoCatalogos {
  return {
    sucursales: new GestionSucursales(deps),
    empleados: new GestionEmpleados(deps),
    clientes: new GestionClientes(deps),
    inventario: new GestionInventario(deps),
  };
}
