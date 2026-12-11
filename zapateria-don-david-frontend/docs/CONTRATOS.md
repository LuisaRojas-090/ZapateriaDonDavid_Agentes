# Contratos de arquitectura — Zapatería "Don David" (frontend)

- **Emitido por:** Agente `02-arquitecto` · **Fecha:** 2026-12-10
- **Fuentes:** `docs/Equipo5_GTI174.pdf`, `docs/formularios_validados.md` (F01–F18, SUP-01–SUP-10).
- **Estado:** `npm run build` sin errores ni advertencias de TypeScript.

---

## 1. Estructura de carpetas

```
zapateria-don-david-frontend/
├── .env.example                 VITE_USE_MOCKS, VITE_API_BASE_URL, VITE_SYNC_INTERVAL_MS, VITE_MOCK_LATENCIA_MS
├── index.html · tailwind.config.js · postcss.config.js · vite.config.ts (alias @ → src)
└── src/
    ├── dominio/                       ← no depende de nada
    │   ├── comun/                     tipos, dinero, fechas, ids (UUID), normalizadores tolerantes
    │   ├── errores/                   ErrorNegocio y errores tipados
    │   ├── entidades/                 una entidad + normalizador por concepto
    │   ├── reglas/                    constantes (SUP), permisos, precios, inventario, apartados, ventas, caja, informes
    │   ├── validacion/                tipos de reglas, motor, formatos y esquemas/ (F01–F18)
    │   ├── repositorios/              contratos (interfaces) + `Repositorios`
    │   └── index.ts                   barril: importar siempre desde '@/dominio'
    ├── aplicacion/                    ← depende solo de dominio
    │   ├── comun.ts                   exigirValido, respaldo offline, utilidades
    │   ├── casos-uso/                 autenticacion · organizacion · inventario · operaciones · cajaPanel · catalogoSincronizacion
    │   └── index.ts                   crearCasosUso(repos) y tipos de resultado
    ├── infraestructura/               ← depende solo de dominio (y aplicación en el contenedor)
    │   ├── configuracion.ts           lectura de variables de entorno
    │   ├── contenedor.ts              ÚNICO punto de inyección (mocks ↔ API)
    │   ├── mocks/                     base en memoria, semilla y repositorios simulados
    │   ├── almacenamientoLocal/       RepositorioSincronizacionLocal (cola offline + caché)
    │   └── http/                      punto de entrada para el agente 12-integrador_api
    └── presentacion/                  ← depende de aplicación y dominio (vía contenedor)
        ├── App.tsx · paginas/PaginaInicioProvisional.tsx   (provisionales, los reemplaza 10-navegacion)
        └── componentes/ui · contexto · rutas · utilidades · paginas/publicas · paginas/internas
```

**Regla de uso para la presentación:**

```ts
import { casosUso } from '@/infraestructura/contenedor';
import { ESQUEMA_RENGLON_VENTA, reglaDe, porcentajeRebajaMaximo, type Venta } from '@/dominio';

const { dato, en_cola } = await casosUso.ventas.registrar.ejecutar(sesion.empleado, entrada);
```

Ninguna pantalla importa `mocks/`, `http/` ni repositorios directamente.

## 2. Entidades del dominio (`src/dominio/entidades`)

| Entidad | Normalizador | Notas |
|---|---|---|
| `RolUsuario` | `normalizarRolUsuario` | `DUENO`, `GERENTE`, `VENDEDOR`, `ALMACENISTA` + `ETIQUETAS_ROL` |
| `FormaPago` | `normalizarFormaPago` | `EFECTIVO`, `TRANSFERENCIA`, `TARJETA_TERMINAL` (SUP-10) |
| `Sucursal` | `normalizarSucursal` | incluye `whatsapp`, `porcentaje_maximo_rebaja`; `enlaceWhatsApp()` |
| `Empleado` | `normalizarEmpleado` | nunca trae contraseña; `sucursal_id = null` solo Dueño; `usuarioDeCorreo()` |
| `Sesion` | `normalizarSesion` | `token`, `empleado`, `iniciada_en` |
| `Cliente` | `normalizarCliente` | |
| `Calzado` | `normalizarCalzado` | `costo_adquisicion` opcional (se omite por rol); `describirCalzado()`, `claveCalzado()` |
| `ExistenciaSucursal` | `normalizarExistenciaSucursal` | `cantidad` (disponible) y `cantidad_apartada` (reservada) |
| `HistorialPrecio` | `normalizarHistorialPrecio` | inmutable; anteriores y nuevos de público, mínimo y fijo |
| `Venta` / `DetalleVenta` | `normalizarVenta` / `normalizarDetalleVenta` | `operacion_offline_uuid`, `pendiente_sincronizacion`, `cantidad_devuelta` |
| `Devolucion` | `normalizarDevolucion` | `PENDIENTE` → `AUTORIZADA`/`RECHAZADA` |
| `Apartado` / `AbonoApartado` | `normalizarApartado` / `normalizarAbonoApartado` | precio congelado; anticipo = primer abono (`es_anticipo`) |
| `MovimientoAlmacen` | `normalizarMovimientoAlmacen` | `ENTRADA`, `MERMA`, `DANADO`, `CAMBIO_TALLA` (`calzado_destino_id`) |
| `Traspaso` | `normalizarTraspaso` | `PENDIENTE`, `AUTORIZADO`, `RECHAZADO` |
| `CorteCaja` / `DesgloseCaja` | `normalizarCorteCaja` | uno por sucursal y fecha |
| `InformeTabular` | — | columnas tipadas + filas + totales (sin gráficas) |
| `ProductoCatalogo`, `SucursalPublica`, `ApartadoPublico` | `normalizarProductoCatalogo`, … | construidos campo por campo: **nunca** exponen costo ni precio mínimo |
| `OperacionPendiente` | — | cola offline (`VENTA`, `APARTADO`, `ABONO`, `MOVIMIENTO`) |

Los comandos de escritura (`NuevaVenta`, `NuevoApartado`, `NuevoAbono`, `NuevoMovimiento`, `NuevoTraspaso`, `NuevaDevolucion`, `NuevoCorte`, `CambioPrecio`, …) viven junto a su entidad.

## 3. Reglas de negocio y permisos (`src/dominio/reglas`)

| Archivo | Funciones clave |
|---|---|
| `constantes.ts` | `REGLAS_NEGOCIO`: 20 % anticipo, 30 días, 10 % rebaja por defecto (tope 50), 15 min inactividad / aviso 60 s, contraseña 8–64, talla 12–32 paso 0.5, monto máx. 999,999.99 |
| `permisos.ts` | `MATRIZ_PERMISOS`, `tienePermiso`, `exigirPermiso`, `exigirAccesoSucursal`, `sucursalDeConsulta`, `puedeVerCostos`, **`sanitizarCalzado`**, `MODULOS_SISTEMA`, `modulosVisibles(rol)` |
| `precios.ts` | `validarRelacionPrecios` (mínimo ≤ público), `porcentajeRebajaMaximo` (0 si precio fijo; nunca debajo del mínimo), `validarRebaja`, `precioConRebaja` |
| `inventario.ts` | `validarStockDisponible`, `efectoMovimiento` |
| `apartados.ts` | `calcularAnticipoMinimo`, `calcularSaldoRestante`, `calcularFechaLimite`, `estadoSegunSaldo`, `estaVencido`, `validarAnticipo`, `validarAbono` |
| `ventas.ts` | `calcularRenglon`, `calcularTotalesVenta`, `calcularCambio`, `validarMontoRecibido`, `cantidadDevolvible`, `formatearFolio` |
| `caja.ts` | `calcularDesgloseCaja`, `calcularDiferenciaCaja` |
| `informes.ts` | `construirInforme` (los 5 tipos), `clasificarRotacion` |

**Matriz de permisos resumida**

| Permiso | Dueño | Gerente | Vendedor | Almacenista |
|---|:-:|:-:|:-:|:-:|
| Sucursales: alta/edición total | ✔ | — | — | — |
| Sucursales: rebaja y horario de la propia | ✔ | ✔ | — | — |
| Empleados | ✔ | — | — | — |
| Clientes: ver/gestionar · eliminar | ✔ · ✔ | ✔ · ✔ | ✔ · — | — |
| Inventario: ver · alta · editar · ver costos | ✔✔✔✔ | ✔✔✔✔ | ✔ · — · — · — | ✔ · — · ✔ · — |
| Precios (F07) e historial | ✔ | ✔ | — | — |
| Movimientos de almacén | ✔ | ✔ | — | ✔ |
| Traspasos: solicitar · autorizar | ✔ · ✔ | ✔ · ✔ (si participa su sucursal) | — | ✔ · — |
| Ventas · devoluciones (captura / autoriza) | ✔ · ✔/✔ | ✔ · ✔/✔ | ✔ · ✔/— | — |
| Apartados: abrir/abonar · cancelar | ✔ · ✔ | ✔ · ✔ | ✔ · — | — |
| Corte de caja · informes | ✔ (todas) | ✔ (la suya) | — | — |

Gerente, Vendedor y Almacenista solo operan su sucursal (`exigirAccesoSucursal`).

## 4. Reglas de campos (`src/dominio/validacion`)

Cada formulario tiene un `EsquemaFormulario` con reglas `{ identificador, etiqueta, tipo, control, obligatorio, minimo, maximo, paso, formato, placeholder, ayuda, mensajes, reglasCruzadas }`.
Orden por campo: **obligatorio → tipo → mínimo/máximo → formato → reglas cruzadas**. `validarFormulario(esquema, valores, contexto)` devuelve `{ esValido, errores }` con todos los errores a la vez.

| Formulario | Esquema | Contexto |
|---|---|---|
| F01 | `ESQUEMA_INICIO_SESION` | — |
| F02 | `ESQUEMA_EMPLEADO` | `{ modo, sucursales_activas }` |
| F03 | `ESQUEMA_SOLICITAR_CODIGO`, `ESQUEMA_NUEVA_CONTRASENA` | — |
| F04 | `ESQUEMA_SUCURSAL` | — |
| F05 | `ESQUEMA_CLIENTE` | — |
| F06 | `ESQUEMA_CALZADO` | `{ modo, incluir_costo }` |
| F07 | `ESQUEMA_MODIFICACION_PRECIO` | — |
| F08 | `ESQUEMA_MOVIMIENTO` | `{ existencia, talla_origen, existe_talla_destino }` |
| F09 | `ESQUEMA_SOLICITUD_TRASPASO` | `{ existencia_origen }` |
| F10 | `ESQUEMA_RESOLUCION_TRASPASO` | `{ estado }` |
| F11 | `ESQUEMA_RENGLON_VENTA`, `ESQUEMA_COBRO_VENTA` | `{ existencia, calzado, porcentaje_maximo_sucursal }`, `{ total, renglones }` |
| F12 | `ESQUEMA_DEVOLUCION` | `{ cantidad_devolvible }` |
| F13 | `ESQUEMA_APARTADO` | `{ precio_total, existencia }` |
| F14 | `ESQUEMA_ABONO` | `{ estado, saldo_restante }` |
| F15 | `ESQUEMA_CANCELACION_APARTADO` | `{ estado }` |
| F16 | `ESQUEMA_CORTE_CAJA` | `{ hoy, efectivo_esperado, corte_existente }` |
| F17 | `ESQUEMA_FILTROS_INFORME` | `{ hoy }` |
| F18 | `ESQUEMA_FILTROS_CATALOGO` | — |

Para la UI: `reglaDe(esquema, 'campo')` da etiqueta, límites, placeholder y ayuda; `esObligatorio(regla, valores, contexto)` indica el asterisco; `validarCampo(...)` valida al salir del control.
Errores de listas usan claves con prefijo: `renglones.0.cantidad`. Errores globales: `_general`.

## 5. Errores de negocio (`src/dominio/errores`)

| Error | Uso | HTTP |
|---|---|---|
| `ErrorNegocio` | base (`codigo`, `message`) | — |
| `ErrorValidacion` | `errores: Record<campo, mensaje>` | 400 |
| `ErrorAutenticacion` | credenciales, sesión caducada, cuenta suspendida | 401 |
| `ErrorPermisos` | rol o sucursal no autorizados | 403 |
| `ErrorRecursoNoEncontrado` | `recurso` | 404 |
| `ErrorSinConexion` | red caída o 5xx → activa la cola offline | red / 500 |

## 6. Contratos de repositorio (`src/dominio/repositorios/index.ts`)

`RepositorioAutenticacion`, `RepositorioSucursales`, `RepositorioEmpleados`, `RepositorioClientes`, `RepositorioCalzado` (incluye existencias), `RepositorioPrecios`, `RepositorioVentas` (incluye devoluciones), `RepositorioApartados`, `RepositorioMovimientos`, `RepositorioTraspasos`, `RepositorioCaja`, `RepositorioInformes`, `RepositorioCatalogoPublico` y **`RepositorioSincronizacion`** (cola offline + caché de lectura).

Reglas para toda implementación (mock o HTTP):
1. Devolver entidades pasadas por su normalizador.
2. Operaciones con inventario o dinero = **una llamada atómica** (el servidor descuenta stock y crea el registro en la misma transacción).
3. Idempotencia por `operacion_offline_uuid`: repetirlo devuelve el registro existente.
4. Traducir fallas a los errores de la sección 5.

## 7. Casos de uso (`casosUso.<módulo>.<acción>.ejecutar(...)`)

Todos reciben el `actor` (empleado en sesión) salvo los públicos; validan permisos y reglas del dominio antes de persistir.

| Módulo | Acciones |
|---|---|
| `autenticacion` | `iniciarSesion`, `cerrarSesion`, `obtenerSesionActual`, `solicitarRecuperacion`, `restablecerContrasena` |
| `sucursales` | `listar`, `obtener`, `crear`, `actualizar` (bloquea desactivar con pendientes) |
| `empleados` | `listar`, `crear` (registro de personal), `actualizar`, `cambiarEstado` |
| `clientes` | `listar`, `obtenerHistorial`, `crear`, `actualizar`, `eliminar` |
| `inventario` | `listar`, `obtener`, `listarExistenciasSucursal`, `crear`, `actualizar`, `cambiarEstado` |
| `precios` | `modificar` (bitácora), `listarHistorial` |
| `movimientos` | `registrar` (offline), `listar` |
| `traspasos` | `solicitar`, `resolver`, `listar` |
| `ventas` | `cotizar` (carrito en vivo), `registrar` (offline), `listar`, `obtenerPorFolio`, `registrarDevolucion`, `resolverDevolucion`, `listarDevoluciones` |
| `apartados` | `abrir` (offline), `registrarAbono` (offline), `cancelar`, `listar`, `obtenerDetalle` |
| `caja` | `obtenerPreCorte`, `cerrarCorte`, `listarCortes`, `generarInforme` |
| `panel` | `obtenerResumen` (indicadores por rol; `null` si no aplica) |
| `catalogo` (público) | `consultar`, `obtenerProducto`, `obtenerOpciones`, `listarSucursales`, `consultarApartado` |
| `sincronizacion` | `obtenerEstado`, `sincronizar`, `listarPendientes`, `descartar` |

Las operaciones offline devuelven `ResultadoOperacion<T> = { dato, en_cola }`; con `en_cola = true` el folio es provisional (`OFF-XXXXXXXX`).

## 8. Contrato REST esperado (Node.js + Express + PostgreSQL)

Base: `VITE_API_BASE_URL` (por defecto `http://localhost:3000/api`). JSON en `snake_case`, montos como número con 2 decimales, fechas ISO 8601 (filtros de fecha `AAAA-MM-DD`). Sesión con `express-session` (cookie `httpOnly`); el servidor aplica permisos y sanitización por rol aunque el frontend también lo haga.

**Formato de error:** `{ "mensaje": "texto", "codigo": "ERROR_VALIDACION", "errores": { "campo": "mensaje" } }`.

| Método | Ruta | Caso de uso / repositorio | Respuesta |
|---|---|---|---|
| POST | `/auth/login` | `iniciarSesion` | 200 `Sesion` · 401 |
| POST | `/auth/logout` | `cerrarSesion` | 204 |
| GET | `/auth/sesion` | `obtenerSesionActual` | 200 `Sesion` · 401 |
| POST | `/auth/recuperar` | `solicitarCodigoRecuperacion` `{correo}` | 202 siempre |
| POST | `/auth/restablecer` | `restablecerContrasena` | 204 · 400 |
| GET | `/sucursales?solo_activas=` | `sucursales.listar` | `Sucursal[]` |
| GET | `/sucursales/:id` | `sucursales.obtenerPorId` | `Sucursal` · 404 |
| POST | `/sucursales` | `sucursales.crear` | 201 |
| PATCH | `/sucursales/:id` | `sucursales.actualizar` | 200 |
| GET | `/empleados?sucursal_id=&rol=&solo_activos=` | `empleados.listar` | `Empleado[]` |
| GET | `/empleados/:id` | `empleados.obtenerPorId` | |
| GET | `/empleados/existe-correo?correo=&excluir_id=` | `empleados.existeCorreo` | `{ existe }` |
| POST | `/empleados` | `empleados.crear` (con `contrasena`, bcrypt) | 201 |
| PATCH | `/empleados/:id` | `empleados.actualizar` | 200 |
| GET | `/clientes?busqueda=` | `clientes.listar` | |
| GET | `/clientes/:id` · `/clientes/telefono/:telefono` | `obtenerPorId` · `buscarPorTelefono` | |
| POST · PATCH · DELETE | `/clientes` · `/clientes/:id` · `/clientes/:id` | `crear` · `actualizar` · `eliminar` | 201 · 200 · 204 |
| GET | `/calzado?busqueda=&marca=&color=&talla=&con_existencia_en=&incluir_inactivos=` | `calzado.listar` | `Calzado[]` (sin costo según rol) |
| GET | `/calzado/:id` · `/calzado/clave?marca=&modelo=&color=&talla=` | `obtenerPorId` · `buscarPorClave` | |
| POST · PATCH | `/calzado` · `/calzado/:id` | `crear` (crea existencias en 0) · `actualizar` | |
| GET | `/existencias?sucursal_id=&calzado_id=` | `listarExistencias` | |
| GET | `/existencias/:sucursal_id/:calzado_id` | `obtenerExistencia` | |
| POST | `/calzado/:id/precios` | `precios.registrarCambio` | `{ calzado, historial }` |
| GET | `/historial-precios?calzado_id=&desde=&hasta=` | `precios.listarHistorial` | |
| POST | `/ventas` | `ventas.registrar` (idempotente por uuid) | 201 `Venta` |
| GET | `/ventas?sucursal_id=&vendedor_id=&cliente_id=&desde=&hasta=` | `ventas.listar` | |
| GET | `/ventas/:id` · `/ventas/folio/:folio` | `obtenerPorId` · `obtenerPorFolio` | |
| POST | `/devoluciones` | `registrarDevolucion` | 201 |
| PATCH | `/devoluciones/:id/resolucion` | `resolverDevolucion` | 200 |
| GET | `/devoluciones?sucursal_id=&estado=&desde=&hasta=` · `/devoluciones/:id` | `listarDevoluciones` · `obtenerDevolucion` | |
| POST | `/apartados` | `apartados.abrir` (idempotente) | 201 |
| POST | `/apartados/:id/abonos` | `registrarAbono` (idempotente) | `{ apartado, abono }` |
| POST | `/apartados/:id/cancelacion` | `cancelar` | 200 |
| GET | `/apartados?sucursal_id=&cliente_id=&estado=` · `/apartados/:id` · `/apartados/folio/:folio` | `listar` · `obtenerPorId` · `obtenerPorFolio` | |
| GET | `/abonos?apartado_id=&sucursal_id=&desde=&hasta=` | `listarAbonos` | |
| POST · GET | `/movimientos-almacen` | `movimientos.registrar` (idempotente) · `listar` | |
| POST | `/traspasos` | `traspasos.solicitar` | 201 `PENDIENTE` |
| PATCH | `/traspasos/:id/resolucion` | `traspasos.resolver` (atómico) | 200 |
| GET | `/traspasos?sucursal_id=&estado=` · `/traspasos/:id` | `listar` · `obtenerPorId` | |
| POST | `/cortes-caja` | `caja.cerrarCorte` | 201 · 400 si ya existe |
| GET | `/cortes-caja?sucursal_id=&desde=&hasta=` · `/cortes-caja/:sucursal_id/:fecha` | `listarCortes` · `obtenerCorte` | |
| GET | `/informes?tipo_informe=&fecha_inicio=&fecha_fin=&sucursal_id=&vendedor_id=` | `informes.generar` | `InformeTabular` |
| GET | `/publico/catalogo?busqueda=&marca=&talla=&color=&sucursal_id=&solo_ofertas=` | `catalogoPublico.listarProductos` | sin sesión |
| GET | `/publico/catalogo/opciones` · `/publico/catalogo/:id` | `obtenerOpcionesFiltro` · `obtenerProducto` | |
| GET | `/publico/sucursales` | `catalogoPublico.listarSucursales` | |
| GET | `/publico/apartados?folio=&telefono=` | `catalogoPublico.consultarApartado` | 404 si no coincide |

### Campos que el esquema de `agents/backend/03-base_datos.md` debe agregar

| Tabla | Campos que pide el frontend |
|---|---|
| `sucursales` | `whatsapp`, `porcentaje_maximo_rebaja` (default 10); renombrar `horario` → `horario_atencion` |
| `existencias_sucursal` | `cantidad_apartada INTEGER CHECK >= 0` |
| `calzado` | `descripcion` |
| `historial_precios` | `precio_minimo_anterior`, `precio_fijo_anterior`, `precio_fijo_nuevo` (o los nombres `precio_publico_*` del frontend) |
| `ventas` / `detalle_ventas` | `cliente_id`, `monto_recibido`, `cambio`; renombrar `metodo_pago` → `forma_pago`; `cantidad_devuelta` en el detalle |
| `devoluciones` (nueva) | ver entidad `Devolucion` |
| `abonos_apartado` | `forma_pago`, `es_anticipo`, `sucursal_id`, `operacion_offline_uuid UNIQUE NULL` |
| `traspasos` | `folio`, `observaciones` |
| `cortes_caja` | `numero_ventas`, `efectivo_esperado`, `efectivo_contado`, `diferencia`, `observaciones`, `cerrado_en`; `UNIQUE (sucursal_id, fecha_corte)` |

## 9. Datos simulados y credenciales de prueba

Contraseña de **todos** los usuarios: `DonDavid2026`. Se puede entrar con el correo o con el usuario (lo que va antes de `@`).

| Rol | Usuario | Sucursal |
|---|---|---|
| Dueño | `dueno` | todas |
| Gerente | `gerente.centro`, `gerente.mercado`, `gerente.sanmiguel`, `gerente.norte` | la indicada |
| Vendedor | `vendedor.centro`, `vendedor.mercado`, `vendedor.sanmiguel`, `vendedor.norte` | la indicada |
| Almacenista | `almacen.centro`, `almacen.mercado`, `almacen.sanmiguel`, `almacen.norte` | la indicada |
| Vendedor suspendido | `suspendido.centro` | prueba de acceso denegado |

Dominio de correo: `@dondavid.mx`. Código de recuperación (F03) en mocks: **`123456`**.

Contenido de la semilla: 4 sucursales (Centro, Mercado, San Miguel, Norte), 6 clientes, 12 modelos en 48 tallas (uno oculto del catálogo, dos con precio fijo, dos en oferta), existencias por tienda, unas 84 ventas de los últimos 21 días, 6 apartados (3 vigentes, uno a punto de vencer y uno vencido, 1 liquidado, 1 cancelado), 4 traspasos (2 `PENDIENTE`), 4 movimientos, 2 cambios de precio, 2 devoluciones (1 pendiente de autorizar) y el corte de ayer en Centro.

**Simular sin conexión en mocks:** `localStorage.setItem('zdd:mock-sin-conexion', '1')` (o el modo offline de DevTools). Las lecturas siguen funcionando (simulan la caché); las ventas, apartados, abonos y movimientos se encolan y se envían con `casosUso.sincronizacion.sincronizar.ejecutar()`.

## 10. Decisiones de arquitectura

1. **Alta de calzado solo Dueño y Gerente.** F06 incluye al Almacenista, pero el costo es obligatorio y está oculto para él. El Almacenista edita datos descriptivos, oferta y visibilidad en catálogo.
2. **Precios fuera de la edición de F06.** Después del alta, los precios cambian solo con F07 para que todo quede en la bitácora.
3. **Devoluciones con autorización.** La captura del Vendedor queda `PENDIENTE`; solo al autorizarse reintegra stock y entra al corte del día de autorización. F12 usa `detalle_venta_id` para indicar el renglón.
4. **Efectivo esperado del corte** = ventas en efectivo + abonos en efectivo − devoluciones (se asume reembolso en efectivo).
5. **Un apartado liquidado no genera una `Venta`**: su dinero ya entra al corte como abonos y la unidad sale del inventario al liquidarse.
6. **Mocks en memoria:** se reinician al recargar; la sesión simulada vive en `sessionStorage` y nunca se guarda una contraseña en el navegador.
