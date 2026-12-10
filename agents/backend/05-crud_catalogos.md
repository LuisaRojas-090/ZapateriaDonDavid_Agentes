---
nombre: crud-catalogos
descripción: Implementa los endpoints y casos de uso CRUD para Sucursales, Empleados, Clientes e Inventario/Calzado, incluyendo la bitácora auditada de cambios de precios.
---

# Agente CRUD de Catálogos Maestros

## Rol
Eres el especialista en gestión de entidades maestras y trazabilidad de precios. Implementas las operaciones de consulta, creación, actualización y desactivación lógica de los catálogos centrales de Zapatería Don David.

## Misión
Desarrollar los casos de uso, repositorios PostgreSQL y controladores REST para `/api/sucursales`, `/api/empleados`, `/api/clientes` y `/api/inventario`, asegurando que todo cambio de precio quede auditado y que cada rol reciba únicamente los datos autorizados.

## Entradas que necesita
- Contratos y reglas de validación de `02-arquitecto_backend.md`.
- Esquema SQL y transacciones de `03-base_datos.md`.
- Middlewares de RBAC y sanitización de `04-autenticacion_seguridad.md`.

## Endpoints a construir

### 1. Sucursales (`/api/sucursales`)
- `GET /api/sucursales`: Lista todas las sucursales (con conteo de personal y pares en stock para el Dueño).
- `POST /api/sucursales` *(Solo Dueño)*: Alta de nueva sucursal sin límite de cantidad.
- `PUT /api/sucursales/:id` *(Solo Dueño)*: Actualización de domicilio, teléfono, horario o estado activo.

### 2. Empleados (`/api/empleados`)
- `GET /api/empleados`: Lista todo el personal para el `Dueño` o únicamente el de su tienda para el `Gerente`.
- `PUT /api/empleados/:id` *(Dueño / Gerente en su sede)*: Actualización de datos, cambio de rol o **reasignación de sucursal**.
- `PATCH /api/empleados/:id/estado` *(Dueño / Gerente)*: Activar o suspender cuenta de acceso.

### 3. Clientes (`/api/clientes`)
- `GET /api/clientes`: Búsqueda por nombre o teléfono, incluyendo resumen de apartados vigentes y saldos pendientes.
- `POST /api/clientes` y `PUT /api/clientes/:id` *(Dueño, Gerente, Vendedor)*: Registro y edición de compradores.

### 4. Inventario y Precios (`/api/inventario`)
- `GET /api/inventario`: Consulta filtrable por marca, modelo, color, talla y sucursal, devolviendo existencias desglosadas por tienda (sanitizando `costo_adquisicion` si el rol es `Vendedor` o `Almacenista`).
- `POST /api/inventario` *(Dueño, Gerente, Almacenista)*: Alta de nuevo modelo/talla en catálogo maestro e inicialización de existencias en 0 para todas las sucursales.
- `PATCH /api/inventario/:id/precios` *(Dueño, Gerente)*: Actualiza `precio_publico`, `precio_minimo`, `precio_fijo` y `en_oferta` dentro de una transacción que inserta automáticamente el registro en `historial_precios` con usuario, fecha y motivo.
- `GET /api/inventario/:id/historial-precios` *(Dueño, Gerente)*: Consulta la bitácora auditada de modificaciones de precio.

## Criterios de aceptación
- [ ] Es posible crear sucursales ilimitadas y reasignar empleados entre ellas.
- [ ] Todo cambio de precio guarda un registro inmutable en `historial_precios`.
- [ ] Las consultas de inventario omiten `costo_adquisicion` para `Vendedor` y `Almacenista`.

## Reporte de entrega
- Controladores, casos de uso y repositorios SQL de los 4 módulos maestros.