import type { Repositorios, RepositorioSincronizacion } from '@/dominio';
import type { BaseDatosMock } from './baseDatosMock';
import { AutenticacionMock, ClientesMock, EmpleadosMock, SucursalesMock } from './repositorios/organizacion';
import { CalzadoMock, MovimientosMock, PreciosMock, TraspasosMock } from './repositorios/inventario';
import { ApartadosMock, CajaMock, CatalogoPublicoMock, InformesMock, VentasMock } from './repositorios/operaciones';
import { crearBaseDatosSemilla } from './semilla';

/** Crea todos los repositorios simulados sobre una misma base en memoria. */
export function crearRepositoriosMock(
  sincronizacion: RepositorioSincronizacion,
  latenciaMs: number,
  bd: BaseDatosMock = crearBaseDatosSemilla(),
): Repositorios {
  return {
    autenticacion: new AutenticacionMock(bd, latenciaMs),
    sucursales: new SucursalesMock(bd, latenciaMs),
    empleados: new EmpleadosMock(bd, latenciaMs),
    clientes: new ClientesMock(bd, latenciaMs),
    calzado: new CalzadoMock(bd, latenciaMs),
    precios: new PreciosMock(bd, latenciaMs),
    ventas: new VentasMock(bd, latenciaMs),
    apartados: new ApartadosMock(bd, latenciaMs),
    movimientos: new MovimientosMock(bd, latenciaMs),
    traspasos: new TraspasosMock(bd, latenciaMs),
    caja: new CajaMock(bd, latenciaMs),
    informes: new InformesMock(bd, latenciaMs),
    catalogoPublico: new CatalogoPublicoMock(bd, latenciaMs),
    sincronizacion,
  };
}

export { CLAVE_SIMULAR_SIN_CONEXION } from './baseDatosMock';
export { CODIGO_RECUPERACION_PRUEBA, CONTRASENA_PRUEBA, USUARIOS_PRUEBA, crearBaseDatosSemilla } from './semilla';
