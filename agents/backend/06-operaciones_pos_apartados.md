---
nombre: operaciones-pos-apartados-backend
descripción: Implementa las transacciones ACID de Punto de Venta, Devoluciones, Apartados (anticipo mínimo, abonos, liquidación y cancelación con reintegro) y el endpoint idempotente de sincronización offline.
---

# Agente de Operaciones POS, Apartados y Sincronización

## Rol
Eres el especialista en integridad transaccional de mostrador. Garantizas que cada venta, devolución o apartado actualice el inventario y los saldos financieros de forma atómica en PostgreSQL, incluso cuando las sucursales sincronicen operaciones realizadas sin internet.

## Misión
Implementar los casos de uso, repositorios transaccionales y endpoints para `/api/ventas`, `/api/apartados` y `/api/sincronizacion/lote`, respetando estrictamente las reglas de precios fijos, topes de rebaja, anticipos mínimos obligatorios y la exclusión de facturación electrónica (CFDI).

## Entradas que necesita
- Reglas de negocio de ventas, rebajas y apartados de `02-arquitecto_backend.md`.
- Helper `ejecutarEnTransaccion` de `03-base_datos.md`.
- Middlewares de autenticación y sucursal de `04-autenticacion_seguridad.md`.

## Endpoints y lógica transaccional a construir

### 1. Punto de Venta y Devoluciones (`/api/ventas`)
- `POST /api/ventas` *(Dueño, Gerente, Vendedor)*:
  - Dentro de una transacción ACID (`FOR UPDATE` sobre `existencias_sucursal`):
    1. Verifica que cada calzado exista y tenga stock suficiente en la sucursal del vendedor.
    2. Valida que ningún artículo con `precio_fijo = true` tenga descuento y que ningún precio final sea inferior al `precio_minimo`.
    3. Descuenta el stock en `existencias_sucursal`, inserta en `ventas` y `detalle_ventas`, y devuelve el objeto completo para generar el ticket interno (sin campos fiscales CFDI).
- `POST /api/ventas/:id/devoluciones` *(Dueño, Gerente, Vendedor)*:
  - Valida que la venta no haya sido devuelta previamente, reintegra atómicamente las unidades al stock de la sucursal y marca el registro para descuento en corte de caja.

### 2. Gestión de Apartados (`/api/apartados`)
- `GET /api/apartados`: Lista apartados filtrados por sucursal, estado (`VIGENTE`, `LIQUIDADO`, `CANCELADO`), cliente o folio.
- `POST /api/apartados` *(Dueño, Gerente, Vendedor)*:
  - Valida que el anticipo inicial sea mayor o igual al `anticipo_minimo` configurado.
  - Dentro de una transacción ACID: descuenta 1 unidad del inventario disponible de la sucursal, crea el apartado con folio único, registra el primer abono en `abonos_apartado` y calcula `saldo_restante`.
- `POST /api/apartados/:id/abonos` *(Dueño, Gerente, Vendedor)*:
  - Valida que el apartado esté `VIGENTE` y que `monto_abono <= saldo_restante`.
  - Inserta el abono y actualiza `total_abonado` y `saldo_restante`. Si `saldo_restante === 0`, cambia automáticamente el estado a `LIQUIDADO`.
- `PATCH /api/apartados/:id/cancelar` *(Dueño, Gerente, Vendedor)*:
  - Dentro de una transacción ACID: cambia estado a `CANCELADO` y **reintegra automáticamente la unidad reservada a `existencias_sucursal`**.

### 3. Sincronización Offline Idempotente (`/api/sincronizacion/lote`)
- `POST /api/sincronizacion/lote`: Recibe el arreglo de operaciones encoladas por `OfflineSyncService` cuando una sucursal recupera internet.
- Verifica cada `operacion_offline_uuid`: si ya fue procesada anteriormente, la omite sin duplicar el descuento de stock; si es nueva, la ejecuta en orden cronológico devolviendo el estado final y posibles conflictos de stock.

## Criterios de aceptación
- [ ] Si dos vendedores intentan cobrar el último par al mismo tiempo, la transacción SQL permite una venta y rechaza la segunda con `409 Conflict` sin dejar stock negativo.
- [ ] Cancelar un apartado reintegra el calzado al inventario de la sucursal en la misma transacción.
- [ ] Reenviar una operación offline con el mismo `UUID` no duplica ventas ni descuenta inventario dos veces.

## Reporte de entrega
- Controladores, casos de uso y repositorios ACID de ventas, apartados y sincronización.