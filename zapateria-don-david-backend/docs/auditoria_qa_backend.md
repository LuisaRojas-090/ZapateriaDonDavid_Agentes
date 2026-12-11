# Auditoría QA Backend — Zapatería Don David

- **Agente auditor:** `10-qa_backend`
- **Fecha:** 2026-12-11
- **Rama auditada:** `backend-luisa` (último commit `cd4dbbe`, agente 09)
- **Alcance:** `zapateria-don-david-backend/` (código fuente `src/`, migraciones `database/`)
- **Referencia de requisitos:** `docs/Equipo5_GTI174.pdf` (§1.3 Módulos, §1.4 Alcance, §2.1 Roles)
- **Restricción de la auditoría:** sin conexión a una base de datos real.

---

## 1. Dictamen

| Área | Resultado |
|---|---|
| Atomicidad y concurrencia de inventario | ✅ Correcta en diseño y en simulación (FOR UPDATE + CHECK `cantidad >= 0`) |
| Ciclo de vida de apartados | ✅ Correcto |
| Traspasos (PENDIENTE sin mover stock, autorización) | ✅ Correcto |
| Aislamiento por rol y sucursal (RBAC) | ✅ Correcto, con 1 observación de alcance sobre el catálogo global |
| Confidencialidad de `costo_adquisicion` | ✅ Correcta (dos barreras: sanitizador por rol + interceptor global) |
| Idempotencia offline | ✅ Correcta · ❌ **sin límite de antigüedad de `capturada_en`** |
| Códigos HTTP y envoltorio JSON uniforme | ✅ Correcto |
| Exclusiones del PDF (CFDI, pagos con tarjeta, correo, gráficas) | ✅ Ninguna presente |
| Contrato REST vs rutas montadas | ❌ Falta `GET /api/dashboard/resumen` |

**Veredicto: CERTIFICACIÓN CONDICIONADA.** El backend puede conectarse al frontend para
integración, pero no debe considerarse certificado para producción hasta corregir
**BUG-BE-001 (Alta)** y ejecutar la batería de concurrencia de la §6 contra PostgreSQL real.

Resumen de defectos: **0 Críticos · 1 Alto · 3 Medios · 4 Bajos.**

---

## 2. Metodología

Como no se permitió conectar a PostgreSQL, se combinaron dos técnicas:

1. **Revisión estática** de todos los routers, middlewares, casos de uso, repositorios
   PostgreSQL y de la migración `001_esquema_inicial.sql` (restricciones, índices únicos,
   CHECK). `npx tsc --noEmit` compila sin errores.
2. **Pruebas de integración HTTP sin BD (79 casos).** Se levantó la aplicación Express
   **real** (`crearAplicacion`) con el contenedor **real** (`construirContenedor`) y todos
   los casos de uso reales; solo se sustituyeron los repositorios por dobles en memoria que
   emulan la semántica relevante de PostgreSQL:
   - `SELECT … FOR UPDATE` → bloqueo exclusivo por fila hasta COMMIT/ROLLBACK;
   - `CHECK ck_existencias_cantidad` → error 409 si el stock quedaría negativo;
   - ROLLBACK → deshace los ajustes de stock de la transacción;
   - `pg_advisory_xact_lock` sobre el UUID offline.

   Las peticiones viajan por HTTP real (`fetch`) con tokens de los 4 roles y dos sucursales
   (A y B). Arnés: `qa_harness.mts` (fuera del repositorio, en el scratchpad de la sesión;
   se puede incorporar como prueba si se solicita).

   **Resultado: 77 pasan, 2 fallan** (corresponden a BUG-BE-001 y BUG-BE-003).

> Limitación: la simulación valida la lógica de los casos de uso y el orden de bloqueos,
> pero **no** sustituye la prueba contra PostgreSQL real (aislamiento READ COMMITTED,
> interbloqueos 40P01, restricciones `UNIQUE` reales). Ver §6.

---

## 3. Resultados por área

### 3.1 Atomicidad y concurrencia de inventario

Diseño verificado en código:

- `PgRepositorioPosApartados.bloquearExistencias` toma `SELECT … FOR UPDATE` en orden
  estable de `calzado_id`; `PgRepositorioLogistica` bloquea en orden de `calzado_id` o
  `sucursal_id` → sin ciclos de espera entre ventas, cambios de talla y traspasos cruzados.
- `ajustarExistencia` es un UPSERT único; `ck_existencias_cantidad CHECK (cantidad >= 0)`
  es la última barrera y su violación se traduce a **409 CONFLICTO**.
- Venta, folio, detalle y descuento de stock ocurren en **una** transacción
  (`EjecutorTransaccionalPg` → BEGIN/COMMIT/ROLLBACK, cliente liberado siempre).
- El folio se genera con UPSERT sobre `folios_consecutivos` dentro de la misma transacción.

| ID | Caso | Resultado |
|---|---|---|
| CON-01 | 2 ventas simultáneas del último par (stock = 1) | ✅ `201` + `409 CONFLICTO`, stock final 0 |
| CON-02 | Venta y apartado simultáneos del último par | ✅ `201` + `409`, stock final 0 |
| CON-03 | 10 ventas simultáneas con stock = 3 | ✅ 3 × `201`, 7 × `409`, stock final 0 |
| CON-04 | Venta de 2 unidades con stock = 1 | ✅ `409`, stock intacto |

### 3.2 Ciclo de vida de apartados y traspasos

| ID | Caso | Resultado |
|---|---|---|
| APA-01 | Apartar descuenta 1 unidad | ✅ stock 2 → 1, estado `VIGENTE` |
| APA-02 | Anticipo menor al % mínimo | ✅ `400` con `erroresPorCampo.anticipo` |
| APA-03 | Vendedor de B cancela apartado de A | ✅ `403` |
| APA-04 | Cancelar reintegra la unidad | ✅ stock 1 → 2, estado `CANCELADO` |
| APA-05 | Cancelar dos veces | ✅ `409`, sin doble reintegro |
| APA-06 | Dos cancelaciones simultáneas | ✅ `200` + `409`, un solo reintegro |
| APA-07 | Abono por el saldo exacto → `LIQUIDADO`; cancelar después | ✅ `LIQUIDADO`, cancelar → `409` |
| TRA-01 | Solicitud de traspaso | ✅ `201 PENDIENTE`, **inventario sin cambios** en origen y destino |
| TRA-02/03 | Almacenista / Vendedor autoriza | ✅ `403` |
| TRA-04/05 | Gerente de la sucursal destino autoriza / rechaza | ✅ `403` (solo el Gerente de origen o el Dueño) |
| TRA-06 | Doble autorización simultánea (Gerente origen + Dueño) | ✅ `200` + `409`; stock movido una sola vez |
| TRA-07 | Autorizar cuando el origen ya no tiene stock | ✅ `409`, sin mover stock |
| TRA-08 | Almacenista solicita traspaso entre sucursales ajenas | ✅ `403` |

### 3.3 Aislamiento estricto por rol y sucursal

**Costos (`costo_adquisicion`, `margen_utilidad`):**

| ID | Caso | Resultado |
|---|---|---|
| COS-vendedorA | `GET /api/inventario` y `/:id` como Vendedor | ✅ ninguna clave de costo/margen/utilidad en ningún nivel |
| COS-almacenA | Igual, como Almacenista | ✅ |
| COS-gerente | Gerente sí recibe `costo_adquisicion` | ✅ |
| COS-venta | Respuesta de `POST /api/ventas` a Vendedor | ✅ sin claves de costo |

Defensa en profundidad confirmada: `calzadoParaRol` en los casos de uso + `interceptorSanitizacionCostos`
global (montado antes de `/api`, elimina recursivamente `costo*`, `margen*`, `utilidad*` para roles sin
`costos.ver` y para visitantes). El catálogo público usa lista blanca (`sanitizarCalzadoPublico`).

**Gerente sobre otra sucursal (todos `403`):** consultar corte de B, **cerrar** corte de B,
informe de ventas de B, inventario de B, movimientos de B, traspasos de B, detalle de sucursal B,
reglas comerciales de B. Con `X-Sucursal-Activa: B` el Gerente sigue viendo solo A (cabecera ignorada). ✅

**Matriz de roles (todos `403 SIN_PERMISO`):** Vendedor/Almacenista → corte de caja, informes,
historial de precios, cambio de precios, empleados; Almacenista → registrar venta; Vendedor →
movimientos de almacén; Gerente/Vendedor → crear sucursal y registrar empleados. ✅

Vendedor A que envía `sucursal_id = B` en el cuerpo → `403`; con `X-Sucursal-Activa: B` la venta
se registra en A. ✅

### 3.4 Idempotencia offline

| ID | Caso | Resultado |
|---|---|---|
| OFF-01 | Mismo lote enviado dos veces (secuencial) | ✅ 1 `PROCESADA`, luego 1 `DUPLICADA`; 1 sola venta; stock 5 → 4 |
| OFF-02 | Mismo lote enviado dos veces **en paralelo** | ✅ `PROCESADA` + `DUPLICADA`; 1 sola venta; stock descontado una vez |
| OFF-03 | `POST /api/ventas` con un UUID ya sincronizado | ✅ `200` (no `201`), stock intacto |
| OFF-04 | UUID repetido dentro del mismo lote | ✅ `400` |
| OFF-05 | Almacenista sincroniza una `VENTA` | ✅ `RECHAZADA / SIN_PERMISO` |
| OFF-06 | Vendedor B reenvía el UUID de una venta de A | ✅ `RECHAZADA / SIN_PERMISO`, no revela la venta |
| OFF-07 | Venta offline con `capturada_en = 2020-01-15` | ❌ **`PROCESADA` con fecha 2020-01-15** → BUG-BE-001 |

Barreras confirmadas: consulta previa por UUID, `pg_advisory_xact_lock` dentro de la transacción
y `UNIQUE (operacion_offline_uuid)` en `ventas`, `apartados`, `abonos_apartado` y
`movimientos_almacen` (el 23505 se traduce a 409).

### 3.5 Códigos HTTP y formato de error

Todas las respuestas de error siguen `{ exito: false, codigo, mensaje, erroresPorCampo? }`.

| Caso | Esperado | Obtenido |
|---|---|---|
| Sin token | 401 `NO_AUTENTICADO` | ✅ |
| Token inválido | 401 `NO_AUTENTICADO` | ✅ |
| JSON malformado | 400 `VALIDACION` | ✅ |
| `metodo_pago` inválido | 400 con `erroresPorCampo` | ✅ |
| `:id` que no es UUID | 400 `VALIDACION` | ✅ |
| Venta inexistente | 404 `NO_ENCONTRADO` | ✅ |
| Ruta inexistente | 404 `NO_ENCONTRADO` | ✅ |
| Rebaja mayor a la autorizada (precio 100 vs 1 299.50) | 400 en `detalles[0].precio_final` | ✅ |
| Rol no autorizado | 403 `SIN_PERMISO` | ✅ |
| Stock insuficiente / transición inválida | 409 `CONFLICTO` | ✅ |

Errores no controlados → `500 ERROR_INTERNO` genérico; el detalle de PostgreSQL solo va al log.
Errores SQL de formato (`22P02`) se traducen a `400` en todos los repositorios.

### 3.6 Exclusiones de alcance (PDF §1.4)

| Exclusión | Verificación | Resultado |
|---|---|---|
| Pagos en línea con tarjeta / pasarelas | `grep` sin dependencias (Stripe, PayPal, Conekta, MercadoPago, OpenPay); `metodo_pago` limitado a `EFECTIVO`, `TRANSFERENCIA`, `TERMINAL_EXTERNA` (CHECK en BD); `POST /api/pagos`, `/api/pagos/tarjeta`, `/api/checkout` → 404 | ✅ |
| Facturación CFDI | Sin rutas ni librerías; el ticket lleva la leyenda “No es un comprobante fiscal (CFDI)”; `/api/facturas`, `/api/cfdi`, `/api/facturacion` → 404 | ✅ |
| Alertas de stock por correo | Sin `nodemailer`/SMTP; la recuperación de contraseña es **sin correo** (código entregado en persona); `/api/notificaciones/correo`, `/api/alertas/stock-minimo` → 404 | ✅ |
| Gráficas en el sitio web | Informes solo tabulares y paginados; `/api/informes/graficas` → 404 | ✅ |
| Compras en el catálogo público | `/api/publico/*` solo `GET`; `POST /api/publico/apartados` → 404 | ✅ |

`CONTRATO_REST` (56 rutas) no contiene ninguna ruta de CFDI, pagos, correo o gráficas.

---

## 4. Reporte de defectos

### [BUG-BE-001] La cola offline acepta operaciones con `capturada_en` de cualquier fecha pasada
- **Agente responsable:** `06-operaciones_pos_apartados` (y `07-logistica_traspasos` para `MOVIMIENTO_ALMACEN`)
- **Severidad:** Alta
- **Endpoint afectado:** `POST /api/sincronizacion/lote`
- **Rol / Token utilizado:** `Vendedor` (sucursal A)
- **Payload enviado:**
  ```json
  { "operaciones": [{ "operacion_offline_uuid": "<uuid nuevo>", "tipo": "VENTA",
      "capturada_en": "2020-01-15T12:00:00Z",
      "payload": { "metodo_pago": "EFECTIVO",
                   "detalles": [{ "calzado_id": "<C1>", "cantidad": 1, "precio_final": 1299.5 }] } }] }
  ```
- **Resultado actual:** `estado: "PROCESADA"`; la venta se guarda con `fecha = 2020-01-15` y su folio
  con ese día. `instanteOperacion` (`pos/dependencias.ts:81-85`, `logistica/dependencias.ts:40-44`)
  solo impide fechas futuras; el esquema (`esquemas.ts:294-298`) solo valida formato ISO.
- **Resultado esperado:** rechazar (`RECHAZADA`, `VALIDACION` o `CONFLICTO`) toda operación cuya
  `capturada_en` sea anterior a una ventana razonable de desconexión (p. ej. 72 h) **o** caiga en un
  día cuyo corte de caja ya está cerrado.
- **Impacto:** cualquier dispositivo con el reloj mal configurado, o un usuario malintencionado,
  puede insertar ventas, abonos o movimientos en días históricos. Altera informes ya
  consultados y cortes de caja ya cerrados, y rompe la trazabilidad contable.

### [BUG-BE-002] Un corte de caja cerrado no impide registrar operaciones en ese día
- **Agente responsable:** `08-reportes_corte_caja` (con `06-operaciones_pos_apartados`)
- **Severidad:** Media
- **Endpoint afectado:** `POST /api/caja/corte/cerrar` → luego `POST /api/ventas`, `POST /api/ventas/:id/devoluciones`, `POST /api/apartados/:id/abonos`, `POST /api/sincronizacion/lote`
- **Rol / Token utilizado:** `Gerente` cierra; `Vendedor` sigue operando.
- **Resultado actual:** tras cerrar el corte del día, las ventas, devoluciones y abonos posteriores
  (y las ventas offline retrofechadas, ver BUG-BE-001) se registran en el mismo día de negocio. La
  instantánea en `cortes_caja` queda desactualizada; la vista previa solo lo muestra en
  `diferencia_con_cierre`. Ningún caso de uso de POS consulta `cortes_caja`.
- **Resultado esperado:** definir la regla y aplicarla en la misma transacción: o bien `409` al
  registrar en un día con corte cerrado, o bien imputar la operación al siguiente día abierto.

### [BUG-BE-003] `GET /api/dashboard/resumen` está en el contrato pero no está montado
- **Agente responsable:** `08-reportes_corte_caja` (caso de uso y controlador) y `09-api_publica_enrutador` (montaje)
- **Severidad:** Media
- **Endpoint afectado:** `GET /api/dashboard/resumen`
- **Rol / Token utilizado:** `Dueño` (aplica a todos los roles del contrato)
- **Resultado actual:** `404 NO_ENCONTRADO` (“La ruta GET /api/dashboard/resumen no existe.”). El
  repositorio ya implementa `resumenDashboard`; `appRouter.ts:23-24` lo documenta como pendiente.
- **Resultado esperado:** `200` con los indicadores del día de la sucursal activa (pantalla
  `/panel-principal`), con el alcance `SU_SUCURSAL` del contrato.

### [BUG-BE-004] Un Gerente modifica precios y estado de SKU globales que usan otras sucursales
- **Agente responsable:** `05-crud_catalogos`
- **Severidad:** Media (requiere decisión del Product Owner)
- **Endpoint afectado:** `PATCH /api/inventario/:id/precios`, `PATCH /api/inventario/:id/estado`
- **Rol / Token utilizado:** `Gerente` de la sucursal A
- **Resultado actual:** el precio y el estado viven en `calzado` y son globales (hallazgo 7.12).
  `validarAlcanceSucursal` solo revisa `sucursal_id` si viene en la petición, así que el Gerente de A
  puede cambiar `precio_publico` / `precio_minimo` o dar de baja un SKU que también vende B.
- **Resultado esperado:** según PDF §2.1, el Gerente actúa “dentro del margen permitido” y sobre
  “su sucursal”. Opciones: limitar esos `PATCH` al Dueño, o mover precio mínimo / baja a nivel
  sucursal. Hoy solo queda la bitácora `historial_precios`.

### [BUG-BE-005] Las ramas de “operación ya registrada” dentro de la transacción no verifican la sucursal
- **Agente responsable:** `06-operaciones_pos_apartados`, `07-logistica_traspasos`
- **Severidad:** Baja
- **Endpoint afectado:** `POST /api/apartados`, `POST /api/apartados/:id/abonos`, `POST /api/movimientos-almacen`, `POST /api/sincronizacion/lote`
- **Rol / Token utilizado:** `Vendedor` / `Almacenista` de otra sucursal que reenvía un UUID ajeno en carrera
- **Resultado actual:** la comprobación previa (`#siYaExiste`, `#movimientoExistente`) aplica
  `asegurarAccesoSucursal`, pero el camino equivalente dentro de la transacción
  (`apartados.ts:112-116`, `apartados.ts:190-193`, `movimientos.ts:105-112`) devuelve la entidad
  sin esa verificación. Solo se alcanza si dos peticiones con el mismo UUID se cruzan.
- **Resultado esperado:** aplicar `asegurarAccesoSucursal` también en esas ramas (como ya hace
  `ventas.ts:163-165` vía `#ventaExistente`).

### [BUG-BE-006] Las reglas de precio de la venta se validan fuera de la transacción
- **Agente responsable:** `06-operaciones_pos_apartados`
- **Severidad:** Baja
- **Endpoint afectado:** `POST /api/ventas`
- **Rol / Token utilizado:** `Vendedor` mientras un `Gerente` cambia precios
- **Resultado actual:** `ventas.ts:102-105` lee el calzado y valida `precio_final` antes del
  `BEGIN`; un `PATCH /precios` concurrente puede dejar la venta con el `precio_publico` anterior
  (y la rebaja calculada sobre ese precio).
- **Resultado esperado:** releer y validar los precios dentro de la transacción (por ejemplo con
  `FOR SHARE` sobre `calzado`), o aceptar el riesgo de forma documentada.

### [BUG-BE-007] Autorizar un traspaso no revalida que el calzado y la sucursal origen sigan activos
- **Agente responsable:** `07-logistica_traspasos`
- **Severidad:** Baja
- **Endpoint afectado:** `PATCH /api/traspasos/:id/autorizar`
- **Rol / Token utilizado:** `Gerente` (origen) o `Dueño`
- **Resultado actual:** `traspasos.ts:110-112` solo revisa que el destino siga activo. Un traspaso
  PENDIENTE de un SKU dado de baja, o desde una sucursal desactivada, se puede autorizar.
- **Resultado esperado:** `400`/`409` si el calzado está inactivo o la sucursal origen está desactivada.

### [BUG-BE-008] Sin reintento ante fallos de serialización o interbloqueo
- **Agente responsable:** `03-base_datos`
- **Severidad:** Baja
- **Endpoint afectado:** todos los que escriben (ventas, apartados, traspasos, movimientos, corte)
- **Rol / Token utilizado:** cualquiera, bajo carga
- **Resultado actual:** `contenedor.ts:209` crea `crearEjecutorTransaccionalPg()` con
  `reintentos = 0`. Un `40P01` o `40001` llega al cliente como `500 ERROR_INTERNO`. El orden de
  bloqueos hace improbable el interbloqueo, pero no lo elimina (UPSERT sobre `folios_consecutivos`
  e inserciones con FK).
- **Resultado esperado:** configurar 1–2 reintentos (los callbacks no tienen efectos fuera de la BD)
  o traducir esos SQLSTATE a `409` con un mensaje de “intenta de nuevo”.

---

## 5. Observaciones (no son defectos; requieren definición de negocio)

1. **Cancelar un apartado no registra reembolso.** Los abonos siguen sumando en el corte del día en
   que se cobraron; no existe flujo de devolución del anticipo. Confirmar si el anticipo es reembolsable.
2. **Devoluciones sin límite de tiempo.** Un Vendedor puede devolver cualquier venta `COMPLETADA` de su
   sucursal, sin importar su antigüedad, y el reembolso entra al corte del día actual.
3. **Limitadores de peticiones en memoria.** Se reinician al reiniciar el proceso y no se comparten
   entre instancias; es suficiente para un solo servidor.
4. **Traspasos PENDIENTES no reservan stock.** Es el comportamiento pedido (el stock solo se mueve al
   autorizar) y el `409` al autorizar sin existencias funciona; el frontend debe mostrar ese caso.

---

## 6. Pruebas pendientes contra PostgreSQL real

Para cerrar la certificación, ejecutar en una base de pruebas desechable (nunca en producción):

1. **CON-01 a CON-03 con PostgreSQL:** N clientes HTTP concurrentes (p. ej. `autocannon` o
   `Promise.all` con 20 conexiones) sobre un SKU con `cantidad = 1`; verificar con
   `SELECT cantidad FROM existencias_sucursal` que nunca es negativa y que hay exactamente un `201`.
2. **OFF-02 con PostgreSQL:** dos lotes idénticos en paralelo; `SELECT count(*) FROM ventas WHERE operacion_offline_uuid = $1` debe ser 1.
3. **TRA-06 con PostgreSQL:** autorizaciones cruzadas A→B y B→A del mismo SKU en paralelo; sin `40P01`.
4. **Restricciones:** ejecutar `database/verificaciones/restricciones.sql`.
5. **Regresión de BUG-BE-001 y BUG-BE-002** tras su corrección.

---

## 7. Archivos revisados

`src/interfaz_http/**` (aplicación, rutas, controladores, middlewares), `src/aplicacion/casos-uso/**`
(autenticación, catálogos, POS, logística, reportes, público), `src/infraestructura/bd/transaccion.ts`,
`src/infraestructura/repositorios/*.ts`, `src/dominio/{permisos,reglas,sanitizadores,errores,contrato}/**`,
`src/contenedor.ts`, `database/migraciones/001_esquema_inicial.sql`, `002_historial_precios_inmutable.sql`.
