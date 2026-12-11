# Integración con la API REST · agente `12-integrador_api`

- **Fecha:** 11 de diciembre de 2026
- **Rama:** `frontend-maricruz`
- **Estado:** `npm run build` limpio.
  - El modo mocks sigue intacto: el arnés de reglas pasa 39/39 y la prueba de humo de rutas, 55/55.
  - El modo API pasa 38/38 pruebas de integración contra un servidor que implementa `docs/CONTRATOS.md` §8.

## 1. Qué se implementó

| Pieza | Archivo | Función |
|---|---|---|
| `HttpClient` | `src/infraestructura/http/HttpClient.ts` | `fetch` centralizado. Envía la cookie (`credentials: 'include'`), `Authorization: Bearer` si hay token y `X-Sucursal-Activa`. Corta la petición al cumplirse `VITE_API_TIMEOUT_MS`. Acepta el cuerpo directo o el envoltorio `{ exito, datos }` y traduce los códigos HTTP a errores del dominio. |
| Repositorios HTTP (13) | `src/infraestructura/http/repositorios.ts` | Uno por contrato de `src/dominio/repositorios`. Cada respuesta pasa por su normalizador del dominio; `obtenerPorId` devuelve `null` ante un 404. |
| Caché de lectura | `src/infraestructura/http/cacheLocal.ts` (`CacheLectura`) | Usa `guardarCache`/`leerCache`. Guarda calzado y precios, existencias, clientes, sucursales, apartados y catálogo público; sin red devuelve la última copia. La caché se borra al iniciar y al cerrar sesión, para que un rol no herede los datos de otro. |
| Stock provisional | `cacheLocal.ts` (`SincronizacionConAjustes`) | Decora el repositorio de sincronización. Cada venta, apartado o movimiento encolado descuenta el stock local hasta que se sincroniza o se descarta. Así no se vende dos veces el mismo par sin red. |
| `OfflineSyncService` | `src/infraestructura/sincronizacion/OfflineSyncService.ts` | Escucha el evento `online`, la vuelta a la pestaña y un intervalo (`VITE_SYNC_INTERVAL_MS`). Con red y operaciones en cola, las envía en orden cronológico, publica el estado y avisa cada resultado, incluidos los conflictos. |
| Indicador de conexión | `src/presentacion/rutas/AppRouter.tsx` (`Topbar`) | `IndicadorConexion` lee el estado del servicio con `useSyncExternalStore` y muestra un toast con cada sincronización automática o manual, y con los conflictos. |
| Contenedor | `src/infraestructura/contenedor.ts` | Sigue siendo el único interruptor (`VITE_USE_MOCKS`). Exporta además `servicioSincronizacion` y `sesionApi`; con mocks, `sesionApi` no hace nada. |
| Sesión | `src/presentacion/contexto/ContextoAutenticacion.tsx` | Envía la sucursal activa a la API. Ante un 401 cierra la sesión y lleva a `/iniciar-sesion?motivo=sesion-expirada`. |

Ninguna pantalla se modificó; la `Topbar` solo cambió su fuente de datos.

**Corrección en `aplicacion`:** en `SincronizarOperacionesPendientes`, un `ErrorAutenticacion` (sesión caducada) ahora interrumpe la sincronización en vez de marcar toda la cola como `CONFLICTO`.

### Traducción de códigos HTTP

| Respuesta | Error del dominio | Efecto en la interfaz |
|---|---|---|
| 400 / 409 / 422 | `ErrorValidacion` con `errores` por campo (acepta `errores` o `erroresPorCampo`) | Mensajes bajo cada campo |
| 401 | `ErrorAutenticacion` | Se borra el token y, si había sesión, se cierra y se va a `/iniciar-sesion`. En el login no se dispara ese aviso global. |
| 403 | `ErrorPermisos` | Toast de acción no autorizada |
| 404 | `ErrorRecursoNoEncontrado` (`null` en `obtenerPorId`) | Estado vacío o «No se encontró…» |
| 5xx, 408, 429, red caída o tiempo agotado | `ErrorSinConexion` | Ventas, apartados, abonos y movimientos van a la cola local; las lecturas usan la caché |

## 2. Variables de entorno (`.env.example`)

| Variable | Por defecto | Uso |
|---|---|---|
| `VITE_USE_MOCKS` | `true` | `false` activa la API real. Es el único cambio necesario. |
| `VITE_API_BASE_URL` | `http://localhost:3000/api` | Base de la API, con el prefijo `/api`. |
| `VITE_API_TIMEOUT_MS` | `8000` | Tiempo máximo por petición antes de pasar a modo sin conexión. |
| `VITE_SYNC_INTERVAL_MS` | `30000` | Revisión periódica de la cola; el mínimo efectivo es 5000. |
| `VITE_MOCK_LATENCIA_MS` | `250` | Solo para mocks. |

**Requisitos del servidor:**
- CORS con `credentials: true` para el origen del frontend.
- Debe aceptar las cabeceras `Authorization`, `X-Sucursal-Activa` y `Content-Type`.

## 3. Resultados de las pruebas de integración

**Cómo se probó:**
- Se usaron los casos de uso reales (`crearCasosUso`) con los repositorios HTTP.
- Del otro lado hay un servidor Node que implementa todas las rutas de `docs/CONTRATOS.md` §8 sobre los repositorios mock.
- Ese servidor responde con el envoltorio `{ exito, datos }` y exige `Authorization: Bearer`, igual que el backend del repositorio.

| Área | Prueba | Resultado |
|---|---|---|
| Autenticación | Login incorrecto → `ErrorAutenticacion` sin cerrar la sesión global | ✅ |
| Autenticación | Login correcto, guardado del token y `GET /auth/sesion` con `Bearer` | ✅ |
| Autenticación | Logout limpia la sesión local | ✅ |
| Lecturas | Inventario desenvuelto y normalizado, sin costo para el Vendedor | ✅ |
| Lecturas | Cabecera `X-Sucursal-Activa` | ✅ |
| Público | Catálogo con ofertas, sucursales y consulta de apartado por folio y teléfono | ✅ |
| Transacciones | Venta atómica: el stock del servidor baja de 7 a 6 y se genera folio `V-…` | ✅ |
| Transacciones | Apartado con anticipo | ✅ |
| Transacciones | Traspaso solicitado y autorizado (origen −1, destino +1) | ✅ |
| Caja | Pre-corte e informe tabular | ✅ |
| Códigos HTTP | 400 con errores por campo | ✅ |
| Códigos HTTP | 403, 404, 404 → `null`, 500 → cola | ✅ |
| Códigos HTTP | Tiempo agotado (324 ms con límite de 300) | ✅ |
| Códigos HTTP | Formato de error del contrato (`{ mensaje, codigo, errores }`) | ✅ |
| Sin internet | Inventario desde la caché | ✅ |
| Sin internet | Venta en cola con folio `OFF-…` y stock local provisional de 6 a 4 | ✅ |
| Sin internet | Abono en cola usando el apartado de la caché | ✅ |
| Sin internet | El indicador muestra «sin conexión, 2 pendientes» | ✅ |
| Vuelve la red | `OfflineSyncService` envía 2 de 2; el servidor queda con stock 4 y saldo 599→499 | ✅ |
| Vuelve la red | No hay doble descuento: el ajuste provisional se retira al sincronizar | ✅ |
| Idempotencia | Reenviar el mismo `operacion_offline_uuid` no duplica la venta | ✅ |
| Sesión revocada | Aviso de sesión expirada; la cola queda `PENDIENTE` (no en conflicto) y se vacía al volver a iniciar sesión | ✅ |
| Modo mocks | Arnés de reglas de negocio 39/39 y prueba de humo de rutas 55/55 | ✅ |

**Limitación:** no se probó contra el backend de `zapateria-don-david-backend/`, porque todavía no se puede ejecutar:
- No tiene punto de entrada (`app.listen` ni montaje de routers).
- No tiene `node_modules`.
- No hay PostgreSQL disponible en este equipo.

## 4. Diferencias con el backend del repositorio (pendientes de alinear)

El frontend sigue `docs/CONTRATOS.md`. El backend publica otro contrato (`src/dominio/contrato/contrato_rest.ts`).

**Ya compatible desde el frontend:**
- Envoltorio `{ exito, datos }` y error con `erroresPorCampo`.
- JWT en `Authorization: Bearer`.
- Cabecera `X-Sucursal-Activa`.
- El login envía `correo` además de `usuario_o_correo`.
- El perfil sin `iniciada_en` se acepta.

**Diferencias que hay que decidir:**

| Concepto | `docs/CONTRATOS.md` (frontend) | Backend actual |
|---|---|---|
| Sesión vigente | `GET /auth/sesion` | `GET /auth/perfil` |
| Calzado y existencias | `/calzado`, `/existencias`, `/existencias/:sucursal/:calzado` | `/inventario`, `/inventario/:id` (con existencias) |
| Precios | `POST /calzado/:id/precios`, `GET /historial-precios` | `PATCH /inventario/:id/precios`, `GET /inventario/:id/historial-precios` |
| Ediciones | `PATCH` | `PUT` (sucursales, empleados, clientes, inventario) |
| Alta de empleado | `POST /empleados` | `POST /auth/registro` |
| Sin equivalente en el backend | `GET /empleados/existe-correo`, `DELETE /clientes/:id`, `GET /clientes/telefono/:t`, `GET /abonos`, `GET /apartados/folio/:f`, `GET /publico/catalogo/opciones` | — |
| Venta por folio | `GET /ventas/folio/:folio` | `GET /ventas?folio=` |
| Devoluciones | `POST /devoluciones` + `PATCH /devoluciones/:id/resolucion` (con autorización) | `POST /ventas/:id/devoluciones` (total, sin autorización) |
| Cancelar apartado | `POST /apartados/:id/cancelacion` | `PATCH /apartados/:id/cancelar` |
| Resolver traspaso | `PATCH /traspasos/:id/resolucion` | `PATCH /traspasos/:id/autorizar` y `/rechazar`. Además el Gerente solo puede si su sucursal es el **origen**; en el frontend basta con que participe. |
| Corte de caja | `/cortes-caja` | `GET /caja/corte`, `POST /caja/corte/cerrar` |
| Informes | `GET /informes?tipo_informe=` (5 tipos) | Una ruta por tipo; no existe «ventas por sucursal» |
| Consulta pública de apartado | `GET /publico/apartados?folio=&telefono=` | `GET /publico/apartados/consulta` |
| Rebaja de la sucursal | `porcentaje_maximo_rebaja` en `Sucursal` | `pct_max_descuento` en `/sucursales/:id/reglas-comerciales` |
| Rutas declaradas pero sin router | — | Movimientos, traspasos, caja, informes, público y dashboard |
| Cola offline | Reenvía cada operación a su endpoint (idempotente por uuid) | También ofrece `POST /sincronizacion/lote` |

**Recomendación:** decidir un solo contrato entre el enrutador del backend (agente 09 backend) y `docs/CONTRATOS.md`.
- Si se adopta el del backend, el cambio en el frontend se limita a las rutas de `src/infraestructura/http/repositorios.ts`. Los casos de uso, las pantallas y el `HttpClient` no cambian.

## 5. Cómo activar la API real

```bash
cp .env.example .env.local
# editar: VITE_USE_MOCKS=false y VITE_API_BASE_URL=<url del backend>/api
npm run dev
```

Para probar sin conexión, activa «Offline» en DevTools:
1. Cobra una venta: aparece el folio `OFF-…` y el indicador muestra la operación pendiente.
2. Desactiva «Offline»: el servicio sincroniza solo y muestra un toast con el resultado.
