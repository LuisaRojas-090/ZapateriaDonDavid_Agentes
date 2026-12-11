/** Punto de entrada del dominio: entidades, reglas, permisos, validación, errores y contratos. */

export * from './comun/tipos';
export * from './comun/dinero';
export * from './comun/fechas';
export * from './comun/ids';
export * from './comun/normalizadores';

export * from './errores';

export * from './entidades/RolUsuario';
export * from './entidades/FormaPago';
export * from './entidades/Sucursal';
export * from './entidades/Empleado';
export * from './entidades/Sesion';
export * from './entidades/Cliente';
export * from './entidades/Calzado';
export * from './entidades/ExistenciaSucursal';
export * from './entidades/HistorialPrecio';
export * from './entidades/Venta';
export * from './entidades/Devolucion';
export * from './entidades/Apartado';
export * from './entidades/MovimientoAlmacen';
export * from './entidades/Traspaso';
export * from './entidades/CorteCaja';
export * from './entidades/Informe';
export * from './entidades/Catalogo';
export * from './entidades/Sincronizacion';

export * from './reglas/constantes';
export * from './reglas/permisos';
export * from './reglas/precios';
export * from './reglas/inventario';
export * from './reglas/apartados';
export * from './reglas/ventas';
export * from './reglas/caja';
export * from './reglas/informes';

export * from './validacion/tipos';
export * from './validacion/motor';
export * from './validacion/formatos';
export * from './validacion/esquemas';

export type * from './repositorios';
