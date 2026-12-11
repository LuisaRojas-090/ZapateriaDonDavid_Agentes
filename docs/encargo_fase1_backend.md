# Encargo de Fase 1 — Backend Zapatería "Don David"

| Campo | Valor |
|---|---|
| **Emite** | `01-orquestador` (backend) |
| **Recibe** | `02-arquitecto_backend` |
| **Fase** | 1 — Proyecto base, arquitectura limpia, dominio y puertos |
| **Fecha** | 2026-12-10 |
| **Rama de trabajo** | `backend-pablo` |
| **Raíz del proyecto** | `zapateria-don-david-backend/` (todas las rutas de este documento son relativas a ella) |
| **Fuentes validadas** | `docs/Equipo5_GTI174.pdf` (§1.1–1.4, §2.1–2.6), `agents/backend/01…11`, `agents/frontend/02, 04, 06, 07, 09, 10, 12`, `README.md` |

---

## 1. Objetivo de la fase

Entregar un proyecto **Node.js + Express + TypeScript (modo estricto)** que compile sin errores y que contenga los cimientos para que los agentes `03` a `09` trabajen en paralelo sin acoplarse:

1. Proyecto base (`package.json`, `tsconfig.json`, scripts).
2. Entidades del dominio con normalizadores.
3. Reglas de negocio puras y sanitizadores por rol.
4. Errores de negocio tipados con código HTTP.
5. Puertos (interfaces) de repositorios y servicios técnicos.
6. Contenedor de dependencias tipado.
7. Publicación del **contrato REST** validado en este documento (sección 6), sin desviaciones.

**Condición de inicio cumplida:** los requerimientos del PDF y los contratos del frontend fueron revisados por el Orquestador; este documento es el resultado de esa revisión.

---

## 2. Resumen validado de requerimientos (PDF)

- Negocio de calzado con **4 sucursales iniciales, escalables sin límite**; hoy controla existencias en libreta.
- El calzado se identifica por **marca, modelo, color y talla** (cada combinación es un artículo/SKU).
- 12 módulos del PDF §1.3.1 y su dueño en el backend:

| # | Módulo (PDF) | Agente backend responsable |
|---|---|---|
| 1 | Autenticación y acceso | `04` |
| 2 | Sucursales | `05` |
| 3 | Empleados y roles | `04` (alta) / `05` (gestión) |
| 4 | Clientes | `05` |
| 5 | Inventario | `05` |
| 6 | Movimientos de almacén | `07` |
| 7 | Traspasos | `07` |
| 8 | Ventas (incluye devoluciones y ticket interno) | `06` |
| 9 | Precios (bitácora y topes de rebaja) | `05` (precios) / `02` (reglas puras) |
| 10 | Apartados | `06` |
| 11 | Caja e informes tabulares | `08` |
| 12 | Catálogo web público y seguridad (incluye respaldos de PostgreSQL) | `09` (API pública) / `04` (seguridad) / `11` (respaldos) |

- Arquitectura (PDF §2.3): cliente-servidor; las sucursales tienen **internet intermitente**, por lo que ventas, movimientos y apartados pueden llegar después en lote desde la cola offline del frontend (`/api/sincronizacion/lote`, agente `06`).
- Códigos HTTP que el servidor debe manejar (PDF §2.4): `200`, `400`, `401`, `403`, `404`, `500`; el Orquestador añade `201` (creación) y `409` (conflicto de negocio).

---

## 3. Matriz de roles y permisos

Códigos canónicos (el mismo valor en BD, JWT y JSON) con su etiqueta visible:

| Código | Etiqueta | Alcance de sucursal | Puede ver `costo_adquisicion` / márgenes |
|---|---|---|---|
| `DUENO` | Dueño | Global (todas, actuales y futuras) | Sí |
| `GERENTE` | Gerente de sucursal | Solo su `sucursal_id` | Sí (solo de su sucursal en reportes) |
| `VENDEDOR` | Vendedor | Solo su `sucursal_id` | **No** |
| `ALMACENISTA` | Almacenista | Solo su `sucursal_id` | **No** |
| *(sin sesión)* | Público | Solo lectura de catálogo, sucursales y consulta de su apartado | **No** (tampoco `precio_minimo`) |

Permisos por rol (PDF §2.1, ratificados):

- **Dueño:** acceso total; único que da de alta sucursales y personal.
- **Gerente:** autoriza o rechaza traspasos; define precios mínimos y el porcentaje máximo de rebaja de su sucursal; gestiona la visibilidad en el catálogo web; consulta el corte de caja y los informes de su sucursal; gestiona a los empleados de su sucursal.
- **Vendedor:** ventas, devoluciones, clientes, apertura, abonos y cancelación de apartados; consulta existencias sin costos.
- **Almacenista:** consulta y actualiza el inventario físico; registra entradas, mermas, calzado dañado y cambios de talla; solicita traspasos; mantiene actualizado el catálogo web (datos descriptivos, imagen, visibilidad). **No** cobra, **no** modifica precios y **no** accede a reportes financieros.

---

## 4. Reglas de negocio puras (implementar en `src/dominio/`)

Todas son funciones puras sin `express` ni `pg`. Cada validador **acumula todos los errores** y devuelve `{ esValido: boolean, erroresPorCampo: Record<string, string[]> }`, en este orden: obligatorio → tipo → longitud o rango → formato → reglas cruzadas (el mismo orden que usa el arquitecto del frontend, para que los mensajes coincidan).

### 4.1 Precios y rebajas
- `precio_publico > 0`, `precio_minimo > 0`, `costo_adquisicion >= 0`.
- `precio_minimo <= precio_publico` (también lo garantiza un `CHECK` en la BD, agente `03`).
- Si `precio_fijo = true`, el precio de venta es exactamente `precio_publico` (no se permite ninguna rebaja).
- Si `precio_fijo = false`, el precio final de la línea cumple:
  `precio_final >= max(precio_minimo, precio_publico × (1 − pct_max_descuento / 100))`
  donde `pct_max_descuento` viene de `ConfiguracionSucursal` (ver 4.6).
- Si se rechaza una rebaja, el error se devuelve por línea (`detalles[i].precio_final`).

### 4.2 Ventas y devoluciones
- La venta tiene al menos 1 línea, con `cantidad` entera mayor que 0.
- `metodo_pago ∈ { EFECTIVO, TRANSFERENCIA, TERMINAL_EXTERNA }`. La tarjeta **solo** se registra como cobro hecho en una terminal física externa; no se procesa ningún pago dentro del sistema.
- `subtotal = Σ(precio_publico × cantidad)`, `descuento = Σ((precio_publico − precio_final) × cantidad)`, `total = subtotal − descuento`.
- Estados: `COMPLETADA → DEVUELTA` (v1: devolución **total** de la venta, una sola vez).
- El ticket es un **comprobante interno no fiscal**: no lleva RFC, uso CFDI, UUID fiscal ni sello.

### 4.3 Apartados
- Un apartado reserva **1 unidad** de un calzado en la sucursal.
- `anticipo_minimo = redondear(precio_total × pct_anticipo_minimo / 100)`; el anticipo inicial debe ser mayor o igual a `anticipo_minimo`.
- `saldo_restante = precio_total − total_abonado`; siempre se cumple `saldo_restante >= 0`.
- Cada abono cumple `0 < monto <= saldo_restante`; solo se aceptan abonos con el apartado en estado `VIGENTE`.
- Si `saldo_restante = 0`, el estado pasa a `LIQUIDADO` automáticamente.
- Transiciones válidas: `VIGENTE → LIQUIDADO` y `VIGENTE → CANCELADO` (la cancelación reintegra la unidad al stock). Cualquier otra transición es un error `409`.
- `porcentaje_avance = total_abonado / precio_total × 100` (lo muestra la consulta pública).

### 4.4 Inventario, movimientos y traspasos
- No se permite vender, apartar, registrar `MERMA`/`DANADO`/`CAMBIO_TALLA` ni autorizar un traspaso si el stock de origen no alcanza (error `409`).
- Tipos de movimiento: `ENTRADA | MERMA | DANADO | CAMBIO_TALLA`; `motivo` obligatorio (mínimo 5 caracteres) y `cantidad` entera mayor que 0.
- `CAMBIO_TALLA` exige `calzado_destino_id` con la misma marca, modelo y color que el origen, pero con otra talla.
- Traspasos: `sucursal_origen_id ≠ sucursal_destino_id`; estados `PENDIENTE → AUTORIZADO | RECHAZADO`; el inventario **solo** cambia al autorizar. Rechazar exige `motivo_rechazo`.
- Un Gerente solo autoriza o rechaza traspasos en los que su sucursal es el **origen**, porque es su stock el que sale (regla del Orquestador).

### 4.5 Sanitizadores
- `sanitizarCalzadoPorRol(calzado, rol)`: elimina `costo_adquisicion` y `margen_utilidad` si el rol es `VENDEDOR` o `ALMACENISTA`.
- `sanitizarCalzadoPublico(calzado)`: elimina además `precio_minimo`, `costo_adquisicion`, `margen_utilidad` y cualquier campo interno (`activo`, auditoría).
- `puedeVerCostos(rol)`: función auxiliar que comparten los sanitizadores y el interceptor del agente `04`.

### 4.6 Configuración comercial por sucursal (nueva entidad)
`ConfiguracionSucursal { sucursal_id, pct_max_descuento, pct_anticipo_minimo, actualizado_por, actualizado_en }`, con rangos `0 ≤ pct_max_descuento ≤ 100` y `0 < pct_anticipo_minimo ≤ 100`.
Valores semilla **provisionales**: 10 % de rebaja máxima y 20 % de anticipo mínimo. Los valores reales los confirma el cliente (PDF §2.2, Sprint 1).

### 4.7 Montos, fechas y folios
- **Dinero:** dentro del dominio, los montos se calculan en **centavos enteros** (`number` entero) para evitar errores de redondeo. En el JSON viajan como número decimal con 2 cifras (`1299.50`). La conversión desde `NUMERIC` (que `pg` devuelve como `string`) la hacen los normalizadores.
- **Fechas:** ISO 8601 en UTC dentro del JSON. El "día" del corte de caja se calcula en la zona `America/Mexico_City`.
- **Folios:** los genera el puerto `GeneradorFolio`. Formato sugerido: `V-{CLAVE_SUC}-{AAAAMMDD}-{####}` para ventas y `A-{CLAVE_SUC}-{AAAAMMDD}-{####}` para apartados.

---

## 5. Entregables y territorio exclusivo

Solo puedes crear o modificar estos archivos: **`package.json`, `tsconfig.json`, `src/dominio/**`, `src/aplicacion/puertos/**`, `src/contenedor.ts`**.

### 5.1 Proyecto base
- `tsconfig.json`: `strict: true`, `noImplicitAny`, `noUncheckedIndexedAccess`, `outDir: dist`, `rootDir: src`, `module`/`target` compatibles con Node LTS.
- Scripts de `package.json`:

| Script | Comando previsto | Notas |
|---|---|---|
| `dev` | `tsx watch src/servidor.ts` | `servidor.ts` lo crea `09` en Fase 4 |
| `build` | `tsc -p tsconfig.json` | Debe pasar en Fase 1 con cero errores |
| `start` | `node dist/servidor.js` | |
| `migrate` | `tsx src/infraestructura/bd/migrar.ts` | El archivo lo crea `03` |
| `seed` | `tsx src/infraestructura/bd/sembrar.ts` | El archivo lo crea `03` |

### 5.2 Entidades (`src/dominio/entidades/`), cada una con su normalizador
`Sucursal` (agrega el campo **`whatsapp`** y una `clave` corta para los folios), `Empleado`, `RolUsuario`, `Cliente`, `Calzado`, `ExistenciaSucursal`, `HistorialPrecio`, `Venta`, `DetalleVenta`, `Apartado`, `AbonoApartado`, `MovimientoAlmacen`, `Traspaso`, `CorteCaja` **y, además:** `ConfiguracionSucursal`, `SesionActiva` (`jti`, `empleado_id`, `rol`, `sucursal_id`, `ultimo_acceso`, `expira_en`) y `OperacionOffline` (`operacion_offline_uuid`, `tipo`, `payload`, `capturada_en`).

### 5.3 Reglas de campos (`src/dominio/reglas/`)
Un esquema por formulario o payload (identificador, tipo, obligatorio, mínimo/máximo, formato, mensajes en español) y su validador acumulativo. Los mensajes deben ser los mismos que usa el frontend.

### 5.4 Errores (`src/dominio/errores/`)
`ErrorAplicacion` (base: `codigoHttp`, `codigo` de texto estable, `mensaje`, `erroresPorCampo?`) y sus subclases:

| Clase | HTTP | `codigo` | Ejemplo |
|---|---|---|---|
| `ErrorValidacion` | 400 | `VALIDACION` | Anticipo menor al mínimo |
| `ErrorAutenticacion` | 401 | `NO_AUTENTICADO` | Token expirado por inactividad |
| `ErrorPermisos` | 403 | `SIN_PERMISO` | Almacenista intenta autorizar un traspaso |
| `ErrorRecursoNoEncontrado` | 404 | `NO_ENCONTRADO` | Folio inexistente |
| `ErrorConflictoNegocio` | 409 | `CONFLICTO` | Stock insuficiente, folio duplicado, transición de estado inválida |

### 5.5 Puertos (`src/aplicacion/puertos/`)
- **Repositorios** (uno por territorio de la Fase 3): `RepositorioAuth`, `RepositorioCatalogos` (sucursales, configuración comercial, empleados, clientes, inventario, historial de precios), `RepositorioPosApartados`, `RepositorioLogistica`, `RepositorioReportes`, `RepositorioPublico`, `RepositorioSincronizacion`.
- **Transacciones:** `UnidadDeTrabajo` / `EjecutorTransaccional` (abstracción que el agente `03` implementa con `ejecutarEnTransaccion`), para que los casos de uso pidan atomicidad sin importar `pg`.
- **Servicios técnicos:** `ServicioHash` (bcrypt), `ServicioToken` (JWT), `Reloj`, `GeneradorFolio`, `GeneradorUuid`.
- Todo método que mueva stock o dinero recibe un contexto transaccional en su firma; así la atomicidad es visible en el tipo.

### 5.6 Contenedor (`src/contenedor.ts`)
- En Fase 1: define el tipo `Contenedor` y la función `construirContenedor(fabricas: FabricasInfraestructura): Contenedor`, que recibe las implementaciones por parámetro. Así compila hoy, aunque los repositorios Pg todavía no existan.
- **Excepción autorizada:** al cerrar la Fase 3, el Orquestador te reactivará (sigues siendo el único dueño del archivo) para conectar los repositorios Pg reales con los casos de uso y controladores antes de la Fase 4.

---

## 6. Contrato REST validado

### 6.1 Convenciones obligatorias
- Prefijo `/api`. JSON en **snake_case** para las entidades (`costo_adquisicion`, `saldo_restante`…), que es como ya las usa el frontend.
- **Éxito:** `{ "exito": true, "datos": <objeto|arreglo>, "meta"?: { "pagina", "por_pagina", "total" } }`.
- **Error:** `{ "exito": false, "codigo": "<CODIGO>", "mensaje": "<texto en español>", "erroresPorCampo"?: { "<campo>": ["<mensaje>"] } }`. El nombre `erroresPorCampo` se conserva tal como lo publicó `09`. Nunca se envían stack traces ni mensajes crudos de PostgreSQL.
- **Autenticación:** `Authorization: Bearer <jwt>`. Cabecera `X-Sucursal-Activa: <uuid>`: solo tiene efecto para `DUENO`; para los demás roles se ignora y se usa la `sucursal_id` del token.
- **Paginación:** `?pagina=1&por_pagina=20` (máximo 100).
- **Códigos:** `200` lectura/actualización, `201` creación, `400`, `401`, `403`, `404`, `409`, `500`.

### 6.2 Cobertura de las 17 pantallas del frontend (`agents/frontend/10-navegacion.md`)

| # | Pantalla frontend | Endpoint(s) | Agente | Roles |
|---|---|---|---|---|
| 1 | `/catalogo` | `GET /api/publico/catalogo` (`sucursal_id`, `marca`, `talla`, `color`, `solo_ofertas`) | 09 | Público |
| 2 | `/catalogo/producto/:id` | `GET /api/publico/catalogo/:id` | 09 | Público |
| 3 | `/consulta-apartado` | `GET /api/publico/apartados/consulta?folio=&telefono=` | 09 | Público |
| 4 | `/sucursales-horarios` | `GET /api/publico/sucursales` | 09 | Público |
| 5 | `/iniciar-sesion` | `POST /api/auth/login` | 04 | Visitante |
| 6 | `/recuperar-contrasena` | `POST /api/auth/recuperar`, `POST /api/auth/restablecer` | 04 | Visitante |
| 7 | `/panel-principal` | `GET /api/dashboard/resumen`, `GET /api/auth/perfil`, `POST /api/auth/logout` | 08 / 04 | Todos los internos |
| 8 | `/punto-venta` | `GET /api/inventario?sucursal_id=&con_stock=true`, `GET /api/sucursales/:id/reglas-comerciales`, `POST /api/ventas`, `GET /api/ventas?folio=`, `GET /api/ventas/:id`, `POST /api/ventas/:id/devoluciones` | 05 / 06 | Dueño, Gerente, Vendedor |
| 9 | `/gestion-apartados` | `GET /api/apartados`, `GET /api/apartados/:id`, `POST /api/apartados`, `POST /api/apartados/:id/abonos`, `PATCH /api/apartados/:id/cancelar`, `GET/POST /api/clientes` (alta rápida) | 06 / 05 | Dueño, Gerente, Vendedor |
| 10 | `/inventario-precios` | `GET /api/inventario`, `GET /api/inventario/:id`, `POST /api/inventario`, `PUT /api/inventario/:id`, `PATCH /api/inventario/:id/estado`, `PATCH /api/inventario/:id/visibilidad`, `PATCH /api/inventario/:id/precios`, `GET /api/inventario/:id/historial-precios` | 05 | Todos (precios e historial: Dueño, Gerente; alta, edición y visibilidad: Dueño, Gerente, Almacenista; baja: Dueño, Gerente) |
| 11 | `/movimientos-almacen` | `GET /api/movimientos-almacen`, `POST /api/movimientos-almacen` | 07 | Dueño, Gerente, Almacenista |
| 12 | `/traspasos-sucursales` | `GET /api/traspasos`, `POST /api/traspasos`, `PATCH /api/traspasos/:id/autorizar`, `PATCH /api/traspasos/:id/rechazar` | 07 | Dueño, Gerente, Almacenista (autorizar/rechazar: solo Dueño, Gerente) |
| 13 | `/directorio-clientes` | `GET /api/clientes`, `GET /api/clientes/:id` (incluye apartados, abonos y saldos), `POST /api/clientes`, `PUT /api/clientes/:id` | 05 | Dueño, Gerente, Vendedor |
| 14 | `/caja-informes` | `GET /api/caja/corte`, `POST /api/caja/corte/cerrar`, `GET /api/informes/ventas-periodo`, `/ventas-vendedor`, `/ventas-producto`, `/rotacion-inventario` | 08 | Dueño, Gerente |
| 15 | `/gestion-empleados` | `GET /api/empleados`, `GET /api/empleados/:id`, `PUT /api/empleados/:id`, `PATCH /api/empleados/:id/estado` | 05 | Dueño, Gerente (solo su sucursal) |
| 16 | `/gestion-sucursales` | `GET /api/sucursales`, `GET /api/sucursales/:id`, `POST /api/sucursales`, `PUT /api/sucursales/:id`, `GET/PUT /api/sucursales/:id/reglas-comerciales` | 05 | Dueño (Gerente: lectura de su sucursal y edición de sus reglas comerciales) |
| 17 | `/registro-personal` | `POST /api/auth/registro`, `GET /api/sucursales` (selector) | 04 / 05 | Dueño |
| — | Cola offline del frontend | `POST /api/sincronizacion/lote` (idempotente por `operacion_offline_uuid`) | 06 | Dueño, Gerente, Vendedor, Almacenista (según el tipo de operación) |
| — | Monitoreo | `GET /api/salud` | 09 | Público |

Los endpoints de esta tabla que no aparecían en las fichas de los agentes (ver 7.4–7.6) quedan **incorporados oficialmente** al contrato. Los agentes `05` y `06` los recibirán en su encargo de Fase 3.

---

## 7. Hallazgos de la validación y decisiones del Orquestador

| # | Hallazgo | Fuente | Decisión |
|---|---|---|---|
| 7.1 | El PDF §2.6 y el `README` proponen `express-session`; el stack obligatorio del Orquestador y el agente `04` usan JWT. | PDF / README / 01 / 04 | **Se usa JWT**, con ventana deslizante de inactividad de **15 min** (la misma del frontend). Para que logout y expiración sean verificables en el servidor, el agente `03` creará la tabla `sesiones` (`jti`, `empleado_id`, `ultimo_acceso`, `revocada`). La línea del `README` se corregirá en Fase 6 (agente `11`). |
| 7.2 | El PDF §2.6 propone EJS + Bootstrap; el frontend es una SPA en React + Tailwind. | PDF / frontend 02 | El backend es **solo API JSON**: no renderiza vistas. |
| 7.3 | En la conclusión del PDF (Celeste) aparecen Nginx y MySQL. | PDF p. 16 | **Descartado**: el motor es PostgreSQL. Nginx no es parte del alcance del backend; se evaluará en Fase 6 solo si hace falta. |
| 7.4 | No existe dónde guardar el "% máximo de rebaja autorizado por el Gerente" ni el "% de anticipo mínimo". | PDF módulos 9 y 10 / 03 | Nueva entidad `ConfiguracionSucursal` y endpoints `GET/PUT /api/sucursales/:id/reglas-comerciales` (Dueño, y Gerente en su sucursal). |
| 7.5 | El agente `09` devuelve "el WhatsApp de la tienda", pero `sucursales` no tiene ese campo. | 09 / 03 | Se agregan `whatsapp` y `clave` a `Sucursal`. |
| 7.6 | El PDF pide "alta, edición y baja de calzado" y que Gerente y Almacenista mantengan el catálogo web; el agente `05` solo tiene alta y precios. Faltan consultas de detalle y de ventas por folio (para devoluciones). | PDF §1.3.2, §2.1 / 05 / 06 | Se agregan `PUT /api/inventario/:id`, `PATCH /api/inventario/:id/estado`, `PATCH /api/inventario/:id/visibilidad`, `GET /:id` en sucursales, empleados, clientes, inventario y apartados, y `GET /api/ventas` (filtro `folio`) más `GET /api/ventas/:id`. |
| 7.7 | El caso de uso `liquidarApartado` del frontend no tiene endpoint propio en el backend. | frontend 07 / 06 | Se liquida con `POST /api/apartados/:id/abonos` por el saldo exacto, y el estado pasa a `LIQUIDADO` automáticamente. La unidad ya estaba reservada, así que no hay un segundo descuento de stock. Se avisa a `12-integrador_api`. |
| 7.8 | No está definido el alcance de las devoluciones (total o parcial). | PDF módulo 8 / 06 | En v1 la devolución es **total** por venta. Las devoluciones parciales quedan para una versión futura. |
| 7.9 | La recuperación de contraseña implica enviar un token, pero los servicios de correo están prohibidos. | frontend 04 / 01 | **Sin correo:** `POST /api/auth/recuperar` siempre responde de forma neutral. El código temporal lo genera un Dueño o Gerente desde el sistema y se lo entrega al empleado en persona; el empleado lo usa en `POST /api/auth/restablecer`. El agente `04` define el detalle en Fase 3. |
| 7.10 | El `12-integrador_api` del frontend no mapea el `409`. | frontend 12 | Se avisa al equipo frontend: el `409` (`CONFLICTO`) debe mostrarse como conflicto de stock o de estado, no como error genérico. |
| 7.11 | El frontend `06` da al Gerente lectura de `/gestion-sucursales`; el `10-navegacion` la deja solo para el Dueño. | frontend 06 / 10 | En el backend, el Gerente puede leer **su** sucursal y editar sus reglas comerciales. El menú del frontend sigue la regla de `10`. |
| 7.12 | Los precios están a nivel de catálogo maestro (globales), pero el Gerente "define precios mínimos" y tiene alcance de una sola sucursal. | PDF §2.1 / 03 | En v1 los **precios son globales**. El Gerente puede cambiarlos con auditoría obligatoria en `historial_precios` (usuario y sucursal). La rebaja permitida sí es por sucursal (7.4). **Pendiente de confirmar con el cliente.** |
| 7.13 | El rate limiting del agente `09` requiere una librería que no está en el stack. | 09 / 01 | No aplica en Fase 1. La aprobación se decidirá al abrir la Fase 4. |
| 7.14 | Los "respaldos periódicos de PostgreSQL" del PDF (módulo 12) no tienen dueño. | PDF / 01 | Se asignan al agente `11` (`scripts/**`, `pg_dump` programado). |
| 7.15 | `contenedor.ts` necesita repositorios que no existen en Fase 1. | 01 / 02 | Se resuelve con `construirContenedor(fabricas)` y la reactivación autorizada de `02` al cerrar la Fase 3 (sección 5.6). |
| 7.16 | El PDF no fija los porcentajes reales de rebaja ni de anticipo (dice que se levantan en el Sprint 1). | PDF §2.2 | Se usan valores semilla provisionales (10 % y 20 %), configurables por sucursal. |

---

## 8. Exclusiones de alcance (prohibido en cualquier capa)

Según el PDF §1.4 y el estándar del Orquestador:

1. **Pagos en línea** con tarjeta o pasarelas bancarias, y cualquier SDK de pago. La tarjeta solo se registra como `TERMINAL_EXTERNA`.
2. **Facturación electrónica (CFDI)** o timbrado fiscal. El ticket es un comprobante interno.
3. **Envío automático de correos**, incluidas las alertas de stock mínimo.
4. **Gráficas estadísticas.** Los informes devuelven únicamente filas tabulares.
5. **Compras en línea desde el catálogo público.** El contacto es solo por enlace de WhatsApp.

Si alguna entidad, regla o puerto contiene campos o métodos de estos temas (por ejemplo `rfc`, `uso_cfdi`, `token_tarjeta`, `enviarCorreo`), el entregable se rechaza.

---

## 9. Librerías aprobadas para la Fase 1

- **Runtime:** `express`, `pg`, `bcrypt`, `jsonwebtoken`, `cors`, `helmet`, `dotenv`.
- **Desarrollo:** `typescript`, `tsx`, `@types/node`, `@types/express`, `@types/pg`, `@types/bcrypt`, `@types/jsonwebtoken`, `@types/cors`.
- Los UUID se generan con `crypto.randomUUID()` nativo de Node.
- Cualquier otra librería (validadores, rate limiting, frameworks de pruebas, ORMs) **requiere aprobación previa del Orquestador**. Los ORM no se aprobarán: se usa SQL explícito con `pg`.

---

## 10. Reglas estrictas

- `src/dominio/**` y `src/aplicacion/**` **no importan** `express`, `pg`, `bcrypt` ni `jsonwebtoken`.
- No escribas SQL, controladores, rutas ni middlewares: pertenecen a otros agentes.
- No modifiques archivos fuera de tu territorio (sección 5).
- Todo error de negocio hereda de `ErrorAplicacion`.
- Todo puerto que altere stock o dinero exige un contexto transaccional en su firma.

---

## 11. Criterios de aceptación

- [ ] `npm install` y `npm run build` terminan con **cero errores** en modo estricto.
- [ ] Existen las 17 entidades (14 base + `ConfiguracionSucursal`, `SesionActiva`, `OperacionOffline`) con su normalizador.
- [ ] Están implementadas todas las reglas de la sección 4, con validación acumulativa por campo.
- [ ] `sanitizarCalzadoPorRol` elimina `costo_adquisicion` para `VENDEDOR` y `ALMACENISTA`, y `sanitizarCalzadoPublico` elimina también `precio_minimo`. Se entregan ejemplos de entrada y salida.
- [ ] Están los 5 errores tipados con su `codigoHttp` y `codigo`.
- [ ] Están los puertos de los 7 repositorios, la unidad de trabajo y los 5 servicios técnicos.
- [ ] `src/contenedor.ts` compila con `construirContenedor(fabricas)`.
- [ ] El contrato REST publicado coincide al 100 % con la sección 6 (rutas, métodos, roles, envoltorios).
- [ ] Ningún archivo menciona funcionalidades excluidas (sección 8).

---

## 12. Formato del reporte de entrega

1. Árbol de directorios creado.
2. Tabla de entidades (campos y normalizador).
3. Tabla de reglas de validación con sus mensajes.
4. Tabla de errores tipados.
5. Listado de puertos con sus métodos y firmas.
6. Contrato REST publicado (o la confirmación de que adopta la sección 6 sin cambios).
7. Salida de `npm run build`.
8. **Desviaciones:** cualquier diferencia con este encargo, justificada. Sin desviaciones aprobadas por el Orquestador, no se avanza de fase.

---

## 13. Siguiente paso: apertura de la Fase 2

La Fase 2 (`03-base_datos`) se abre cuando el reporte de la Fase 1 cumpla todos los criterios de la sección 11. Su encargo incluirá, además de lo que ya está en `agents/backend/03-base_datos.md`:

- Las tablas `configuracion_sucursal` y `sesiones`.
- Las columnas `whatsapp` y `clave` en `sucursales`.
- `operacion_offline_uuid UNIQUE` también en `apartados`, `abonos_apartado` y `movimientos_almacen` (la cola offline también envía estas operaciones).
- La implementación del puerto `EjecutorTransaccional` sobre `ejecutarEnTransaccion`.
- Las semillas con los valores provisionales de la sección 4.6.
