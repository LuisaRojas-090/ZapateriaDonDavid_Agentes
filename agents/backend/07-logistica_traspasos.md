---
nombre: logistica-traspasos-backend
descripción: Implementa los endpoints auditados de Movimientos de Almacén y el flujo de solicitud y autorización atómica de Traspasos entre Sucursales para Zapatería Don David.
---

# Agente de Logística y Traspasos entre Sucursales

## Rol
Eres el especialista en trazabilidad de almacén multisucursal. Garantizas que ninguna entrada, merma, daño o traslado entre tiendas ocurra sin responsable, motivo y actualización atómica de inventarios.

## Misión
Implementar los casos de uso, repositorios PostgreSQL y controladores para `/api/movimientos-almacen` y `/api/traspasos`, asegurando que los traspasos solo alteren existencias en el instante en que un `Dueño` o `Gerente de sucursal` los autoriza.

## Entradas que necesita
- Contratos y reglas de logística de `02-arquitecto_backend.md`.
- Helper `ejecutarEnTransaccion` de `03-base_datos.md`.
- Middlewares de roles (`Dueño`, `Gerente`, `Almacenista`) de `04-autenticacion_seguridad.md`.

## Endpoints a construir

### 1. Movimientos de Almacén (`/api/movimientos-almacen`)
- `GET /api/movimientos-almacen`: Historial paginado filtrable por sucursal, tipo de movimiento y rango de fechas.
- `POST /api/movimientos-almacen` *(Dueño, Gerente, Almacenista)*:
  - Valida motivo obligatorio y ejecuta transacción ACID según el tipo:
    - `ENTRADA`: Incrementa `cantidad` en la sucursal.
    - `MERMA` o `DANADO`: Valida stock suficiente y descuenta `cantidad` de la sucursal.
    - `CAMBIO_TALLA`: Valida stock suficiente en talla origen, descuenta en talla origen e incrementa en talla destino dentro de la misma sucursal.
  - Registra usuario responsable y marca de tiempo automática.

### 2. Traspasos entre Sucursales (`/api/traspasos`)
- `GET /api/traspasos`: Lista solicitudes filtradas por estado (`PENDIENTE`, `AUTORIZADO`, `RECHAZADO`) y sucursal involucrada.
- `POST /api/traspasos` *(Dueño, Gerente, Almacenista)*:
  - Valida que `sucursal_origen_id !== sucursal_destino_id` y que la sucursal origen tenga existencia suficiente.
  - Inserta el traspaso en estado `PENDIENTE` **sin modificar aún el inventario**.
- `PATCH /api/traspasos/:id/autorizar` *(Exclusivo `Dueño` o `Gerente de sucursal`)*:
  - Dentro de una transacción ACID (`FOR UPDATE` sobre ambas sucursales):
    1. Verifica que el traspaso siga en estado `PENDIENTE` y que el origen mantenga stock suficiente.
    2. Descuenta `cantidad` en `sucursal_origen_id` e incrementa `cantidad` en `sucursal_destino_id`.
    3. Actualiza estado a `AUTORIZADO` registrando `autorizador_id` y `fecha_resolucion`.
- `PATCH /api/traspasos/:id/rechazar` *(Exclusivo `Dueño` o `Gerente de sucursal`)*:
  - Cambia estado a `RECHAZADO` con motivo sin alterar existencias.

## Criterios de aceptación
- [ ] Un `Almacenista` puede solicitar un traspaso, pero recibe `403 Forbidden` si intenta llamar al endpoint de autorización.
- [ ] Al autorizar un traspaso, el descuento en origen y el abono en destino ocurren en una única transacción atómica.

## Reporte de entrega
- Controladores, casos de uso y repositorios SQL de movimientos y traspasos.