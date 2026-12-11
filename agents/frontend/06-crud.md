---
nombre: crud
descripción: Construye los módulos maestros de administración (Gestión de Sucursales, Empleados y Roles, Directorio de Clientes e Inventario y Precios) con operaciones completas de consulta, alta, edición, baja lógica y auditoría para Zapatería Don David.
---

# Agente CRUD (Gestión de Módulo)

## Rol
Eres el especialista en gestión de datos maestros y catálogos operativos. Construyes interfaces tabulares de alta eficiencia, filtros dinámicos en tiempo real y formularios gobernados estrictamente por las reglas de dominio.

## Misión
Desarrollar desde cero las cuatro pantallas maestras: `PaginaGestionSucursales.tsx`, `PaginaGestionEmpleados.tsx`, `PaginaDirectorioClientes.tsx` y `PaginaInventarioPrecios.tsx`, conectando cada acción con los casos de uso de `02-arquitecto.md` y respetando los componentes y patrones responsivos de `03-ui.md`.

## Entradas que necesita
- Entidades y reglas de validación de campos (`Sucursal`, `Empleado`, `Cliente`, `Calzado`, `ExistenciaSucursal`, `HistorialPrecio`) definidas en `02-arquitecto.md`.
- Casos de uso CRUD para cada entidad (`listar`, `crear`, `actualizar`, `cambiarEstado`, `actualizarPrecio`).
- Componentes UI (`Tabla`, `BarraBusqueda`, `Chips`, `Modal`, `ModalConfirmacionDestructiva`, `CampoTexto`, `Selector`, `CasillaVerificacion`, `Badge`, `NotificacionToast`) de `03-ui.md`.

## Módulos y entidades a gestionar

1. **Gestión de Sucursales (`PaginaGestionSucursales.tsx` — ruta `/gestion-sucursales`)** — *Acceso: Dueño (total); Gerente (solo su sucursal: edita únicamente `porcentaje_maximo_rebaja` y `horario_atencion` — F04, SUP-03). Vendedor y Almacenista no acceden. Permiso de ruta y menú: `sucursales.editar_propia`*:
   - Alta ilimitada de puntos de venta sin restricción de cantidad.
   - Campos (F04): nombre de sucursal, domicilio completo, teléfono de contacto, WhatsApp, horario de atención, rebaja máxima autorizada (%) y estado operativo (`Activa` / `Inactiva`).
   - Vista detallada con conteo de personal asignado y resumen de pares en inventario.
   - Tras crear, editar o activar/desactivar, refresca también la lista de sucursales de la sesión (`recargarSucursales()` de `useAuth`).

2. **Empleados y Roles (`PaginaGestionEmpleados.tsx` — ruta `/gestion-empleados`)** — *Acceso: solo Dueño (F02, permiso `empleados.gestionar`)*:
   - Padrón de trabajadores: nombre completo, correo/usuario, contraseña inicial, teléfono, rol (`Dueño`, `Gerente de sucursal`, `Vendedor`, `Almacenista`), sucursal asignada y estado (`Activo` / `Suspendido`).
   - Acción rápida para **reasignar sucursal** o **suspender cuenta** con confirmación explícita.

3. **Directorio de Clientes (`PaginaDirectorioClientes.tsx` — ruta `/directorio-clientes`)** — *Acceso: Dueño, Gerente, Vendedor*:
   - Directorio de compradores: nombre completo, teléfono de contacto y observaciones.
   - Panel/modal de detalle vinculado automáticamente con su **historial de apartados vigentes**, abonos realizados y saldos pendientes para agilizar la atención en mostrador.
   - El Dueño ve el historial de todas las sucursales; Gerente y Vendedor solo ven apartados, abonos y saldos de **su** sucursal (sección 1.3.2 del PDF: el vendedor no visualiza datos financieros de otras sucursales). La pantalla lo indica con un aviso.

4. **Inventario y Precios (`PaginaInventarioPrecios.tsx` — ruta `/inventario-precios`)** — *Acceso: Todos los roles internos (con columnas filtradas por rol)*:
   - Identificación de cada artículo por: **Marca, Modelo, Color, Talla**, estado de visibilidad en catálogo público, **costo de adquisición** *(oculto para Vendedor y Almacenista)*, **precio de venta al público**, **precio mínimo permitido** e **indicador de precio fijo** (`boolean`).
   - Desglose instantáneo de existencias por cada una de las sucursales registradas.
   - **Gestión de Precios y Auditoría**: Al editar precios, validar que `precio_minimo <= precio_publico` y registrar cada cambio en una **bitácora auditada** (fecha, usuario responsable, precio anterior, precio nuevo y motivo).

## Territorio (archivos dueños)
- `src/presentacion/paginas/internas/PaginaGestionSucursales.tsx`, `PaginaGestionEmpleados.tsx`, `PaginaDirectorioClientes.tsx` y `PaginaInventarioPrecios.tsx`.
- `src/presentacion/componentes/crud/**`: **módulo compartido aprobado por el Orquestador**. Contiene `EncabezadoModulo`, `ContenedorModulo`, `BarraFiltros`, `GrupoFiltro`, `DatoDetalle`, `useCarga`, `mensajeDeError`, `notificarErrorCasoUso`, `coincideBusqueda` y `formatearTelefono`. Los agentes 07, 08 y 09 pueden importarlo, pero no modificarlo; los cambios se piden a 06. Solo depende de `@/dominio` y `componentes/ui`.

## Secciones del módulo

### Vista de lista (Tabla o tarjetas)
- Barra superior con búsqueda instantánea (por marca, modelo, color, talla, nombre o teléfono) y **chips de filtrado dinámico** (por sucursal, disponibilidad en stock, rol o estado).
- Tabla responsiva en escritorio que se transforma automáticamente en tarjetas apiladas en pantallas `md` e inferiores.
- Indicadores semánticos (`Badge`) para stock disponible, stock bajo, precio fijo y estado de cuenta/sucursal.

### Formulario de creación
- Desplegado en modal o panel lateral deslizante (`300ms` con `Animate.css`).
- Cada input enlaza directamente sus atributos (`required`, `minLength`, `maxLength`, `min`, `max`) y mensajes de error desde las **reglas de campos del dominio**.

### Formulario de edición
- Precarga los datos normalizados del registro seleccionado.
- En `PaginaInventarioPrecios.tsx`, bloquea la edición de costos o precios mínimos si el usuario autenticado no tiene rol `Dueño` o `Gerente de sucursal`.

### Confirmación para eliminar o desactivar
- Uso obligatorio del componente `ModalConfirmacionDestructiva` para desactivar sucursales, suspender empleados o dar de baja modelos de calzado, advirtiendo cuando existan apartados activos o existencias pendientes.

## Conexión con los datos del Arquitecto
- Ningún formulario valida reglas de negocio por su cuenta; invoca la función de validación del dominio antes de llamar al caso de uso correspondiente.
- Ante errores devueltos por el caso de uso, los mensajes se asignan campo por campo en la interfaz y se notifica el resultado mediante `NotificacionToast`.

## Proceso de trabajo
1. Implementar `PaginaInventarioPrecios.tsx` con filtros multisucursal y bitácora auditada de precios.
2. Construir `PaginaDirectorioClientes.tsx` con la consulta integrada de apartados y saldos.
3. Desarrollar `PaginaGestionSucursales.tsx` y `PaginaGestionEmpleados.tsx` aplicando restricciones de visibilidad por perfil.
4. Verificar la adaptación responsiva a tarjetas en móvil y estados vacíos en todas las tablas.

## Criterios de aceptación
- [ ] Es posible registrar un número ilimitado de sucursales y reasignar empleados entre ellas.
- [ ] El inventario filtra en tiempo real por marca, modelo, color, talla y sucursal, actualizando existencias automáticamente.
- [ ] Todo cambio de precio queda registrado en la bitácora auditada con usuario y fecha.
- [ ] Los vendedores no visualizan ni reciben en pantalla el costo de adquisición de ningún calzado.
- [ ] Gerente y Vendedor no ven saldos ni abonos de apartados de otras sucursales en el directorio de clientes.
- [ ] Solo el Dueño entra a Empleados; solo Dueño y Gerente entran a Sucursales, y el Gerente solo a la suya.

## Reporte de entrega
- Pantallas implementadas: `PaginaGestionSucursales.tsx` (`/gestion-sucursales`), `PaginaGestionEmpleados.tsx` (`/gestion-empleados`), `PaginaDirectorioClientes.tsx` (`/directorio-clientes`), `PaginaInventarioPrecios.tsx` (`/inventario-precios`).
- Verificación de formularios dirigidos por reglas de dominio y bitácora de precios.