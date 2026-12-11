# Formularios validados — Zapatería "Don David"

- **Fuente oficial:** `docs/Equipo5_GTI174.pdf` (secciones 1.1, 1.3.1, 1.3.2, 1.4, 2.1 y 2.3).
- **Emitido por:** Agente Orquestador (`agents/frontend/01-orquestador.md`).
- **Fecha:** 2026-12-10.
- **Estado:** Validado. Este documento es la fuente de las **reglas de campos** que el Agente `02-arquitecto` debe codificar en `src/dominio/**`. Ninguna pantalla define validaciones por su cuenta.

---

## 1. Supuestos aprobados (huecos del PDF aclarados con el equipo)

| Clave | Regla aprobada | Motivo |
|---|---|---|
| SUP-01 | El anticipo mínimo de un apartado es **≥ 20 % del precio total**. | El PDF exige "anticipo mínimo obligatorio" sin cifra. |
| SUP-02 | Todo apartado tiene `fecha_limite` = fecha de creación + **30 días naturales**. Vencido, Dueño o Gerente pueden cancelarlo con reintegro. | El PDF no define vigencia. |
| SUP-03 | Cada sucursal tiene `porcentaje_maximo_rebaja` (0–50 %, **10 % por defecto**), editable solo por Dueño y Gerente de esa sucursal. | El PDF dice que el Gerente autoriza el tope sin dar valor. |
| SUP-04 | Una rebaja nunca puede dejar el precio unitario por debajo de `precio_minimo`; si `precio_fijo = true`, la rebaja es 0 %. | Sección 1.3.1, módulo 9. |
| SUP-05 | Cierre de sesión por inactividad a los **15 minutos**, con modal de aviso **60 segundos** antes. | El PDF no da tiempo. |
| SUP-06 | Contraseña: **8–64 caracteres**, al menos 1 mayúscula, 1 minúscula y 1 número. | El PDF solo pide "contraseña cifrada". |
| SUP-07 | Talla en numeración mexicana, decimal **12.0–32.0 con paso 0.5**. | El PDF solo dice "talla". |
| SUP-08 | Teléfonos: 10 dígitos de México, sin espacios ni lada internacional en la captura. | Supuesto menor del Orquestador. |
| SUP-09 | Montos en MXN con 2 decimales; máximo $999,999.99. | Supuesto menor del Orquestador. |
| SUP-10 | Formas de pago: `EFECTIVO`, `TRANSFERENCIA`, `TARJETA_TERMINAL` (terminal física externa). **No** hay cobro en línea. | Sección 1.4 excluye pasarelas. |

## 2. Convenciones

- Los nombres de `campo` usan `snake_case` y coinciden con el modelo del backend (`agents/backend/03-base_datos.md`).
- Orden de validación de cada campo (definido en `02-arquitecto`): obligatorio → tipo → mínimo/máximo → formato → reglas cruzadas.
- `minimo` y `maximo` indican **longitud en caracteres** para texto y **rango de valor** para números y fechas.
- "—" significa que la restricción no aplica.
- Los campos marcados como **calculado** se muestran pero no se capturan.
- Todos los mensajes de error se redactan en español y se muestran debajo del control.

---

## 3. Formularios

### F01 · Iniciar sesión — módulo 1 · `PaginaIniciarSesion.tsx` · público (sin sesión)

| campo | etiqueta | control | si es obligatorio | minimo | maximo | formato o regla | placeholder | ayuda visible |
|---|---|---|---|---|---|---|---|---|
| usuario_o_correo | Usuario o correo electrónico | Texto | Sí | 3 | 120 | Correo válido o usuario alfanumérico (letras, números, punto, guion bajo); se recortan espacios | usuario o correo@ejemplo.com | Usa el usuario o correo que te asignó el Dueño. |
| contrasena | Contraseña | Contraseña con botón mostrar/ocultar | Sí | 8 | 64 | Sin recortar espacios; nunca se guarda en almacenamiento local | •••••••• | Distingue mayúsculas y minúsculas. |

Reglas: credenciales incorrectas → mensaje genérico ("Usuario o contraseña incorrectos") sin indicar cuál falló; cuenta suspendida → acceso denegado.

### F02 · Registro de personal / Empleado — módulos 1 y 3 · `PaginaRegistroPersonal.tsx`, `PaginaGestionEmpleados.tsx` · solo Dueño

| campo | etiqueta | control | si es obligatorio | minimo | maximo | formato o regla | placeholder | ayuda visible |
|---|---|---|---|---|---|---|---|---|
| nombre_completo | Nombre completo | Texto | Sí | 3 | 100 | Solo letras (incluye acentos y ñ), espacios, punto y apóstrofo | Ej. María López Hernández | Nombre y apellidos como en su identificación. |
| correo | Correo electrónico | Correo | Sí | 6 | 120 | Formato de correo válido; único en el sistema | correo@ejemplo.com | Será su usuario para iniciar sesión. |
| telefono | Teléfono | Teléfono | Sí | 10 | 10 | Exactamente 10 dígitos (SUP-08) | 4181234567 | 10 dígitos, sin espacios. |
| contrasena | Contraseña inicial | Contraseña con indicador de fortaleza | Sí al crear; No al editar | 8 | 64 | SUP-06 | •••••••• | Mínimo 8 caracteres con mayúscula, minúscula y número. |
| confirmar_contrasena | Confirmar contraseña | Contraseña | Sí si se captura contraseña | 8 | 64 | Debe ser idéntica a `contrasena` | •••••••• | Escríbela de nuevo para confirmar. |
| rol | Rol operativo | Selector | Sí | — | — | Uno de: `DUENO`, `GERENTE`, `VENDEDOR`, `ALMACENISTA` | Selecciona un rol | Define qué módulos verá el empleado. |
| sucursal_id | Sucursal asignada | Selector (solo sucursales activas) | Sí, excepto rol `DUENO` | — | — | Debe existir y estar activa | Selecciona una sucursal | El Dueño tiene acceso a todas las sucursales. |
| activo | Cuenta activa | Interruptor | Sí | — | — | Booleano; por defecto `true` | — | Suspender impide iniciar sesión sin borrar su historial. |

Reglas: el envío se bloquea mientras haya errores; reasignar sucursal no altera ventas ya registradas; el Dueño no puede suspender su propia cuenta.

### F03 · Recuperar contraseña — módulo 1 · `PaginaRecuperarContrasena.tsx` · público

**Paso 1 — Solicitar código**

| campo | etiqueta | control | si es obligatorio | minimo | maximo | formato o regla | placeholder | ayuda visible |
|---|---|---|---|---|---|---|---|---|
| correo | Correo electrónico | Correo | Sí | 6 | 120 | Formato de correo válido | correo@ejemplo.com | Te daremos un código para restablecer tu contraseña. |

**Paso 2 — Nueva contraseña**

| campo | etiqueta | control | si es obligatorio | minimo | maximo | formato o regla | placeholder | ayuda visible |
|---|---|---|---|---|---|---|---|---|
| codigo_verificacion | Código de verificación | Texto numérico | Sí | 6 | 6 | Exactamente 6 dígitos; caduca a los 15 minutos | 123456 | Escribe el código de 6 dígitos que recibiste. |
| nueva_contrasena | Nueva contraseña | Contraseña con indicador de fortaleza | Sí | 8 | 64 | SUP-06 | •••••••• | Mínimo 8 caracteres con mayúscula, minúscula y número. |
| confirmar_contrasena | Confirmar contraseña | Contraseña | Sí | 8 | 64 | Idéntica a `nueva_contrasena` | •••••••• | Escríbela de nuevo para confirmar. |

Regla: el paso 1 siempre responde con el mismo mensaje exista o no el correo (no revela cuentas).

### F04 · Sucursal — módulo 2 · `PaginaGestionSucursales.tsx` · Dueño (alta/edición); Gerente solo edita `porcentaje_maximo_rebaja` y horario de su sucursal

| campo | etiqueta | control | si es obligatorio | minimo | maximo | formato o regla | placeholder | ayuda visible |
|---|---|---|---|---|---|---|---|---|
| nombre | Nombre de la sucursal | Texto | Sí | 3 | 60 | Único en el sistema | Ej. Sucursal Centro | Nombre con el que se identifica la tienda. |
| domicilio | Domicilio completo | Área de texto | Sí | 10 | 200 | Calle, número, colonia, ciudad | Ej. Calle Hidalgo 12, Centro, Dolores Hidalgo | Se muestra en el directorio público de tiendas. |
| telefono | Teléfono de contacto | Teléfono | Sí | 10 | 10 | SUP-08 | 4181234567 | 10 dígitos, sin espacios. |
| whatsapp | WhatsApp de la tienda | Teléfono | Sí | 10 | 10 | SUP-08; se publica como enlace `wa.me/52XXXXXXXXXX` | 4181234567 | Número que verán los clientes en el catálogo web. |
| horario_atencion | Horario de atención | Área de texto | Sí | 5 | 120 | Texto libre | Ej. Lun–Sáb 10:00–20:00, Dom 10:00–15:00 | Se muestra en el directorio público de tiendas. |
| porcentaje_maximo_rebaja | Rebaja máxima autorizada (%) | Número | Sí | 0 | 50 | Entero; por defecto 10 (SUP-03) | 10 | Tope de descuento que un vendedor puede aplicar en esta sucursal. |
| activa | Sucursal activa | Interruptor | Sí | — | — | Booleano; por defecto `true` | — | Una sucursal inactiva no vende ni aparece en el catálogo público. |

Reglas: no hay límite de sucursales; no se puede desactivar una sucursal con traspasos `PENDIENTE` o apartados `VIGENTE` sin resolverlos.

### F05 · Cliente — módulos 4 y 10 · `PaginaDirectorioClientes.tsx`, alta rápida en `PaginaGestionApartados.tsx` · Dueño, Gerente, Vendedor

| campo | etiqueta | control | si es obligatorio | minimo | maximo | formato o regla | placeholder | ayuda visible |
|---|---|---|---|---|---|---|---|---|
| nombre_completo | Nombre completo | Texto | Sí | 3 | 100 | Letras, acentos, ñ, espacios, punto y apóstrofo | Ej. Juan Pérez Ramírez | Nombre y apellidos del cliente. |
| telefono | Teléfono de contacto | Teléfono | Sí | 10 | 10 | SUP-08; único por cliente | 4181234567 | Lo usamos para avisarle sobre su apartado. |
| observaciones | Observaciones | Área de texto | No | 0 | 300 | Texto libre | Ej. Prefiere que le llamen por la tarde | Notas útiles para la atención en mostrador. |

Regla: no se puede eliminar un cliente con apartados `VIGENTE`.

### F06 · Calzado / Inventario — módulo 5 · `PaginaInventarioPrecios.tsx` · Dueño, Gerente, Almacenista (precios: ver F07)

| campo | etiqueta | control | si es obligatorio | minimo | maximo | formato o regla | placeholder | ayuda visible |
|---|---|---|---|---|---|---|---|---|
| marca | Marca | Texto con sugerencias | Sí | 2 | 50 | Texto libre; se guarda con mayúscula inicial | Ej. Flexi | Marca del fabricante. |
| modelo | Modelo | Texto | Sí | 1 | 60 | Letras, números, espacios y guiones | Ej. 402901 | Clave o nombre del modelo. |
| color | Color | Texto con sugerencias | Sí | 3 | 40 | Texto libre | Ej. Negro | Color principal del calzado. |
| talla | Talla (MX) | Número | Sí | 12.0 | 32.0 | Decimal con paso 0.5 (SUP-07) | Ej. 25.5 | Numeración mexicana, medios números permitidos. |
| costo_adquisicion | Costo de adquisición | Moneda | Sí | 0.01 | 999999.99 | SUP-09; **oculto y no editable** para Vendedor y Almacenista | 0.00 | Costo de compra al proveedor (solo Dueño y Gerente). |
| precio_publico | Precio al público | Moneda | Sí | 0.01 | 999999.99 | SUP-09; ≥ `precio_minimo` | 0.00 | Precio que se cobra sin descuento. |
| precio_minimo | Precio mínimo permitido | Moneda | Sí | 0.01 | 999999.99 | SUP-09; ≤ `precio_publico` | 0.00 | Ninguna rebaja puede bajar de este precio. |
| precio_fijo | Precio fijo | Interruptor | Sí | — | — | Booleano; si `true`, no admite rebajas | — | Actívalo si este artículo no acepta descuentos. |
| en_oferta | En oferta | Interruptor | Sí | — | — | Booleano; por defecto `false` | — | Se marca como oferta en el catálogo web. |
| visible_catalogo | Visible en catálogo web | Interruptor | Sí | — | — | Booleano; por defecto `true` | — | Si lo apagas, los clientes no lo verán en el sitio público. |
| imagen_url | Imagen del producto | URL | No | 0 | 500 | URL `https://` válida terminada en .jpg, .jpeg, .png o .webp | https://… | Foto que se mostrará en el catálogo. |
| descripcion | Detalles técnicos | Área de texto | No | 0 | 500 | Texto libre (material, suela, uso) | Ej. Piel genuina, suela antiderrapante | Se muestra en el detalle del catálogo web. |

Reglas: la combinación `marca + modelo + color + talla` es única; al dar de alta un calzado se crea su existencia en 0 para cada sucursal activa; las existencias **no** se capturan aquí (cambian solo por ventas, traspasos, apartados, devoluciones y movimientos F08).

### F07 · Modificación de precio (bitácora auditada) — módulo 9 · `PaginaInventarioPrecios.tsx` · Dueño y Gerente

| campo | etiqueta | control | si es obligatorio | minimo | maximo | formato o regla | placeholder | ayuda visible |
|---|---|---|---|---|---|---|---|---|
| precio_publico | Nuevo precio al público | Moneda | Sí | 0.01 | 999999.99 | SUP-09; ≥ `precio_minimo` | 0.00 | Se muestra el precio anterior como referencia. |
| precio_minimo | Nuevo precio mínimo | Moneda | Sí | 0.01 | 999999.99 | SUP-09; ≤ `precio_publico` | 0.00 | Límite inferior para cualquier rebaja. |
| precio_fijo | Precio fijo | Interruptor | Sí | — | — | Booleano | — | Si está activo, el punto de venta bloquea los descuentos. |
| motivo | Motivo del cambio | Área de texto | Sí | 5 | 200 | Texto libre | Ej. Ajuste por nueva lista del proveedor | Queda registrado en la bitácora de precios. |

Regla: cada guardado crea un registro `HistorialPrecio` con fecha, usuario responsable, precios anteriores, precios nuevos y motivo (no editable ni borrable).

### F08 · Movimiento de almacén — módulo 6 · `PaginaMovimientosAlmacen.tsx` · Dueño, Gerente, Almacenista

| campo | etiqueta | control | si es obligatorio | minimo | maximo | formato o regla | placeholder | ayuda visible |
|---|---|---|---|---|---|---|---|---|
| tipo | Tipo de movimiento | Selector | Sí | — | — | Uno de: `ENTRADA`, `MERMA`, `DANADO`, `CAMBIO_TALLA` | Selecciona el tipo | Entrada suma stock; merma y dañado restan; cambio de talla pasa unidades de una talla a otra. |
| sucursal_id | Sucursal afectada | Selector | Sí | — | — | Sucursal activa; fija a la propia para Gerente y Almacenista | Selecciona una sucursal | Tienda donde ocurre el movimiento. |
| calzado_id | Calzado | Buscador (marca, modelo, color, talla) | Sí | — | — | Calzado activo existente | Busca por marca o modelo | En cambio de talla, es la talla de origen. |
| talla_destino | Talla destino | Número | Sí solo si `tipo = CAMBIO_TALLA` | 12.0 | 32.0 | Paso 0.5; distinta de la talla origen; debe existir el mismo marca+modelo+color en esa talla | Ej. 26 | Talla a la que se cambia el calzado. |
| cantidad | Cantidad | Número entero | Sí | 1 | 999 | Entero; en `MERMA`, `DANADO` y `CAMBIO_TALLA` ≤ existencia de la sucursal | 1 | Número de pares. |
| motivo | Motivo | Área de texto | Sí | 5 | 250 | Texto libre | Ej. Suela despegada, devuelto por proveedor | Obligatorio para la auditoría. |
| fecha | Fecha | Calculado (solo lectura) | Sí | — | — | Fecha y hora del servidor al guardar | — | Se registra automáticamente. |
| usuario_id | Responsable | Calculado (solo lectura) | Sí | — | — | Usuario de la sesión | — | Se registra automáticamente. |

Regla: el stock nunca puede quedar negativo; el registro es inmutable una vez guardado.

### F09 · Solicitud de traspaso — módulo 7 · `PaginaTraspasosSucursales.tsx` · Dueño, Gerente, Almacenista

| campo | etiqueta | control | si es obligatorio | minimo | maximo | formato o regla | placeholder | ayuda visible |
|---|---|---|---|---|---|---|---|---|
| sucursal_origen_id | Sucursal de origen | Selector | Sí | — | — | Sucursal activa | Selecciona origen | Tienda que envía el calzado. |
| sucursal_destino_id | Sucursal de destino | Selector | Sí | — | — | Sucursal activa y distinta del origen | Selecciona destino | Tienda que recibe el calzado. |
| calzado_id | Calzado (modelo y talla) | Buscador | Sí | — | — | Debe tener existencia en el origen | Busca por marca o modelo | Solo se listan artículos con existencia en el origen. |
| cantidad | Cantidad | Número entero | Sí | 1 | 999 | ≤ existencia en el origen al momento de solicitar | 1 | Número de pares a trasladar. |
| observaciones | Observaciones | Área de texto | No | 0 | 250 | Texto libre | Ej. Cliente lo espera el viernes | Información para quien autoriza. |

Regla: se crea en estado `PENDIENTE` y **no modifica inventario** hasta ser autorizado.

### F10 · Autorización o rechazo de traspaso — módulo 7 · `PaginaTraspasosSucursales.tsx`, `PaginaPanelPrincipal.tsx` · solo Dueño y Gerente

| campo | etiqueta | control | si es obligatorio | minimo | maximo | formato o regla | placeholder | ayuda visible |
|---|---|---|---|---|---|---|---|---|
| decision | Decisión | Botones Aprobar / Rechazar | Sí | — | — | `AUTORIZADO` o `RECHAZADO`; solo sobre traspasos `PENDIENTE` | — | Al aprobar se descuenta del origen y se suma al destino en una sola operación. |
| motivo_rechazo | Motivo del rechazo | Área de texto | Sí solo si `decision = RECHAZADO` | 5 | 250 | Texto libre | Ej. Stock reservado para apartado | Lo verá quien solicitó el traspaso. |

Reglas: el Gerente solo autoriza traspasos en que participa su sucursal; se revalida la existencia en el origen al autorizar; el historial guarda solicitante, autorizador y fechas.

### F11 · Venta en mostrador — módulo 8 · `PaginaPuntoVenta.tsx` · Dueño, Gerente, Vendedor

Por renglón del carrito:

| campo | etiqueta | control | si es obligatorio | minimo | maximo | formato o regla | placeholder | ayuda visible |
|---|---|---|---|---|---|---|---|---|
| calzado_id | Producto | Buscador (marca, modelo, color, talla) | Sí | — | — | Solo artículos con existencia en la sucursal activa | Busca por marca, modelo o talla | Se muestra la existencia disponible en tu sucursal. |
| cantidad | Cantidad | Número entero con botones +/− | Sí | 1 | 99 | ≤ existencia en la sucursal activa | 1 | Pares de este artículo. |
| porcentaje_rebaja | Rebaja (%) | Número | No | 0 | 50 | 0 si `precio_fijo`; ≤ `porcentaje_maximo_rebaja` de la sucursal; precio resultante ≥ `precio_minimo` (SUP-03, SUP-04) | 0 | Se indica el tope permitido para este artículo. |

Datos de cobro:

| campo | etiqueta | control | si es obligatorio | minimo | maximo | formato o regla | placeholder | ayuda visible |
|---|---|---|---|---|---|---|---|---|
| forma_pago | Forma de pago | Selector de opciones | Sí | — | — | SUP-10 | Selecciona la forma de pago | No se aceptan pagos en línea. |
| monto_recibido | Monto recibido | Moneda | Sí solo si `forma_pago = EFECTIVO` | total de la venta | 999999.99 | SUP-09; cambio = recibido − total (calculado) | 0.00 | El cambio se calcula automáticamente. |
| cliente_id | Cliente | Buscador | No | — | — | Cliente existente | Busca por nombre o teléfono | Opcional; sirve para su historial. |

Reglas: al confirmar se descuenta el stock, se genera folio y se emite **comprobante interno sin datos fiscales (sin CFDI)**; si no hay conexión, la venta se guarda en la cola local de sincronización con `operacion_offline_uuid`.

### F12 · Devolución — módulo 8 · `PaginaPuntoVenta.tsx` · Dueño y Gerente (el Vendedor la captura y requiere autorización del Gerente)

| campo | etiqueta | control | si es obligatorio | minimo | maximo | formato o regla | placeholder | ayuda visible |
|---|---|---|---|---|---|---|---|---|
| folio_venta | Folio de la venta | Texto | Sí | 4 | 20 | Folio existente de la misma sucursal, en estado `COMPLETADA` | Ej. V-000123 | Está impreso en el comprobante. |
| cantidad_devuelta | Cantidad a devolver | Número entero | Sí | 1 | 99 | ≤ cantidad vendida y no devuelta en ese renglón | 1 | Pares que regresan al inventario. |
| motivo | Motivo de la devolución | Área de texto | Sí | 5 | 250 | Texto libre | Ej. Talla incorrecta | Queda registrado para el corte de caja. |

Regla: la devolución reintegra el stock a la sucursal y se resta en el corte de caja del día en que ocurre.

### F13 · Apertura de apartado — módulo 10 · `PaginaGestionApartados.tsx` · Dueño, Gerente, Vendedor

| campo | etiqueta | control | si es obligatorio | minimo | maximo | formato o regla | placeholder | ayuda visible |
|---|---|---|---|---|---|---|---|---|
| cliente_id | Cliente | Buscador con alta rápida (F05) | Sí | — | — | Cliente existente | Busca por nombre o teléfono | Si no existe, regístralo con nombre y teléfono. |
| calzado_id | Calzado (modelo y talla) | Buscador | Sí | — | — | Existencia ≥ 1 en la sucursal activa | Busca por marca o modelo | Se reserva 1 par en tu sucursal. |
| precio_total | Precio del apartado | Calculado (solo lectura) | Sí | — | — | = `precio_publico` vigente del calzado | — | Precio que se congela para este apartado. |
| anticipo | Anticipo | Moneda | Sí | 20 % de `precio_total` | `precio_total` | SUP-01, SUP-09 | 0.00 | Mínimo el 20 % del precio. |
| forma_pago | Forma de pago del anticipo | Selector de opciones | Sí | — | — | SUP-10 | Selecciona la forma de pago | Se suma al corte de caja del día. |
| saldo_restante | Saldo restante | Calculado (solo lectura) | Sí | — | — | = `precio_total` − `anticipo` | — | Lo que falta pagar. |
| fecha_limite | Fecha límite | Calculado (solo lectura) | Sí | — | — | = hoy + 30 días (SUP-02) | — | Fecha máxima para liquidar. |

Reglas: al guardar, la unidad pasa de "disponible" a "apartada" (no se puede vender); si anticipo = precio total, el apartado nace `LIQUIDADO`; se emite comprobante interno.

### F14 · Abono o liquidación de apartado — módulo 10 · `PaginaGestionApartados.tsx` · Dueño, Gerente, Vendedor

| campo | etiqueta | control | si es obligatorio | minimo | maximo | formato o regla | placeholder | ayuda visible |
|---|---|---|---|---|---|---|---|---|
| monto_abono | Monto del abono | Moneda | Sí | 0.01 | `saldo_restante` | SUP-09; solo apartados `VIGENTE` | 0.00 | Si cubre el saldo completo, el apartado se liquida y se entrega el producto. |
| forma_pago | Forma de pago | Selector de opciones | Sí | — | — | SUP-10 | Selecciona la forma de pago | Se suma al corte de caja del día. |

Regla: al llegar `saldo_restante = 0` el estado cambia a `LIQUIDADO` y la unidad sale del inventario como venta.

### F15 · Cancelación de apartado — módulo 10 · `PaginaGestionApartados.tsx` · Dueño y Gerente

| campo | etiqueta | control | si es obligatorio | minimo | maximo | formato o regla | placeholder | ayuda visible |
|---|---|---|---|---|---|---|---|---|
| motivo | Motivo de cancelación | Área de texto | Sí | 5 | 250 | Texto libre; solo apartados `VIGENTE` | Ej. Venció la fecha límite | La unidad regresa al inventario de la sucursal. |

Regla: confirmación destructiva obligatoria; el apartado pasa a `CANCELADO` y la existencia se reintegra.

### F16 · Corte de caja — módulo 11 · `PaginaCajaInformes.tsx` · Dueño y Gerente

| campo | etiqueta | control | si es obligatorio | minimo | maximo | formato o regla | placeholder | ayuda visible |
|---|---|---|---|---|---|---|---|---|
| sucursal_id | Sucursal | Selector | Sí | — | — | Fija a la propia para Gerente | Selecciona una sucursal | Corte de una sola sucursal. |
| fecha_corte | Fecha del corte | Fecha | Sí | — | hoy | No futura; un solo corte cerrado por sucursal y fecha | dd/mm/aaaa | Por defecto, la fecha de hoy. |
| efectivo_contado | Efectivo contado en caja | Moneda | Sí | 0.00 | 999999.99 | SUP-09; diferencia = contado − esperado (calculado) | 0.00 | Cuenta el efectivo físico antes de cerrar. |
| observaciones | Observaciones | Área de texto | No si diferencia = 0; Sí si hay diferencia | 0 | 300 | Texto libre | Ej. Faltante por cambio mal entregado | Explica cualquier diferencia. |

Regla: el desglose por forma de pago (efectivo, transferencia, terminal, abonos, devoluciones) es calculado y tabular.

### F17 · Filtros de informes tabulares — módulo 11 · `PaginaCajaInformes.tsx` · Dueño (todas las sucursales) y Gerente (la suya)

| campo | etiqueta | control | si es obligatorio | minimo | maximo | formato o regla | placeholder | ayuda visible |
|---|---|---|---|---|---|---|---|---|
| tipo_informe | Tipo de informe | Selector | Sí | — | — | Uno de: `VENTAS_PERIODO`, `VENTAS_SUCURSAL`, `VENTAS_VENDEDOR`, `VENTAS_PRODUCTO`, `ROTACION` | Selecciona un informe | Todos los informes se muestran en tablas. |
| fecha_inicio | Desde | Fecha | Sí | — | hoy | No futura | dd/mm/aaaa | Inicio del periodo. |
| fecha_fin | Hasta | Fecha | Sí | `fecha_inicio` | hoy | ≥ `fecha_inicio`; rango máximo 366 días | dd/mm/aaaa | Fin del periodo. |
| sucursal_id | Sucursal | Selector | No (Dueño); fija (Gerente) | — | — | Vacío = todas (solo Dueño) | Todas las sucursales | Filtra por tienda. |
| vendedor_id | Vendedor | Selector | No | — | — | Empleado con rol `VENDEDOR` | Todos los vendedores | Filtra por vendedor. |

Regla: **sin gráficas**; resultados exclusivamente en tablas, con opción de imprimir.

### F18 · Filtros del catálogo público — módulo 12 · catálogo web · visitante sin sesión

| campo | etiqueta | control | si es obligatorio | minimo | maximo | formato o regla | placeholder | ayuda visible |
|---|---|---|---|---|---|---|---|---|
| busqueda | Buscar | Barra de búsqueda | No | 0 | 60 | Texto libre sobre marca, modelo y color | Busca por marca o modelo | — |
| marca | Marca | Selector | No | — | — | Marcas con productos visibles | Todas las marcas | — |
| talla | Talla | Chips / selector | No | 12.0 | 32.0 | Paso 0.5 | Todas las tallas | Numeración mexicana. |
| color | Color | Selector | No | — | — | Colores con productos visibles | Todos los colores | — |
| sucursal_id | Sucursal | Selector | No | — | — | Solo sucursales activas | Todas las sucursales | Muestra la disponibilidad real en esa tienda. |
| solo_ofertas | Solo ofertas | Interruptor | No | — | — | Booleano | — | Muestra solo calzado en promoción. |

Reglas: solo lectura; nunca muestra `costo_adquisicion` ni `precio_minimo`; sin carrito ni compra en línea; cada producto tiene botón de WhatsApp de la sucursal para consulta o solicitud de apartado.

---

## 4. Cobertura de los 12 módulos del PDF

| Módulo (sección 1.3.1) | Formularios |
|---|---|
| 1. Autenticación y acceso | F01, F02, F03 |
| 2. Sucursales | F04 |
| 3. Empleados y roles | F02 |
| 4. Clientes | F05 |
| 5. Inventario | F06 |
| 6. Movimientos de almacén | F08 |
| 7. Traspasos | F09, F10 |
| 8. Ventas | F11, F12 |
| 9. Precios | F06, F07 |
| 10. Apartados | F13, F14, F15 |
| 11. Caja e Informes | F16, F17 |
| 12. Catálogo web y seguridad | F18 (consulta pública); seguridad cubierta por F01–F03, SUP-05 y SUP-06 |
