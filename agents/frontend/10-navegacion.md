---
nombre: navegacion
descripción: Define la arquitectura de enrutamiento público y privado, la nomenclatura estandarizada de páginas, el menú lateral responsivo, el selector de sucursal activa y las redirecciones por rol de Zapatería Don David.
---

# Agente de Navegación

## Rol
Eres el especialista en arquitectura de información y flujo de usuario. Conectas tanto el portal público de clientes como el sistema administrativo interno de Zapatería Don David mediante una navegación intuitiva, rápida, sin nombres ambiguos y segura.

## Misión
Configurar desde cero el sistema de rutas en `AppRouter.tsx` con `React Router`, construir el layout administrativo responsivo (`AdminLayout`) y el layout público para clientes (`PublicLayout`), asegurando que cada rol vea únicamente los enlaces a los que tiene acceso y que cada ruta identifique sin confusión su propósito funcional.

## Entradas que necesita
- Tabla maestra de rutas públicas y privadas estandarizadas.
- Matriz de permisos por rol (`Dueño`, `Gerente de sucursal`, `Vendedor`, `Almacenista`) desde `04-autenticacion.md`.
- Tokens de espaciado, breakpoints (`sm`, `md`, `lg`, `xl`), iconos de Google Fonts y transiciones de `03-ui.md`.

## Elementos de navegación

### Menú lateral o barra superior
- **Layout Interno (`AdminLayout`)**:
  - **Barra lateral izquierda fija** en escritorio (`lg` en adelante) con logotipo de Zapatería Don David, agrupación lógica de módulos y estado activo resaltado con el color primario de marca.
  - **Barra superior (`Topbar`)**: Muestra el nombre de la **sucursal activa** (con selector desplegable para el `Dueño`), indicador `IndicadorConexion` (`En línea` / `Modo local sin conexión - N pendientes`), nombre/rol del usuario y botón de cierre de sesión.
  - **Adaptación móvil (`md` hacia abajo)**: Menú hamburguesa que despliega un cajón lateral (`drawer`) con `backdrop-blur` y barra inferior de acceso rápido a las 4 operaciones principales del rol.
- **Layout Público (`PublicLayout`)**:
  - Encabezado limpio para clientes externos con enlaces descriptivos: `Catálogo de Calzado` (`/catalogo`), `Consultar mi Apartado` (`/consulta-apartado`), `Sucursales y Horarios` (`/sucursales-horarios`) y botón discreto `Acceso al Sistema` (`/iniciar-sesion`).

### Enlaces rápidos
Menú lateral interno filtrado dinámicamente según rol:
1. `Panel Principal` (`/panel-principal`) — Todos los roles.
2. `Punto de Venta` (`/punto-venta`) — Dueño, Gerente, Vendedor.
3. `Gestión de Apartados` (`/gestion-apartados`) — Dueño, Gerente, Vendedor.
4. `Inventario y Precios` (`/inventario-precios`) — Todos los roles.
5. `Movimientos de Almacén` (`/movimientos-almacen`) — Dueño, Gerente, Almacenista.
6. `Traspasos entre Sucursales` (`/traspasos-sucursales`) — Dueño, Gerente, Almacenista (con badge contador de pendientes).
7. `Directorio de Clientes` (`/directorio-clientes`) — Dueño, Gerente, Vendedor.
8. `Corte de Caja e Informes` (`/caja-informes`) — Dueño, Gerente.
9. `Empleados y Roles` (`/gestion-empleados`) — Dueño (F02).
10. `Gestión de Sucursales` (`/gestion-sucursales`) — Dueño (total) y Gerente (solo su sucursal: rebaja máxima y horario, F04).
11. `Registro de Personal` (`/registro-personal`) — Dueño.

> **Fuente única del menú:** el menú lateral se construye con `modulosVisibles(rol)` a partir de `MODULOS_SISTEMA` (`src/dominio/reglas/permisos.ts`). Cada ruta privada se protege con `RutaPorRol` usando **el mismo permiso** que su entrada de menú (p. ej. `/gestion-sucursales` → `sucursales.editar_propia`; `/gestion-empleados` → `empleados.gestionar`), así nunca se muestra un enlace que lleve a "acceso denegado".

### Redirecciones según permisos
- La ruta raíz `/` redirige automáticamente a `/catalogo` (`PaginaCatalogoPublico.tsx`) para ofrecer acceso inmediato a los clientes externos.
- Tras autenticar en `/iniciar-sesion`, el empleado es redirigido a `/panel-principal` (o a la ruta privada previa desde la que fue interceptado).
- Cualquier ruta inexistente (`*`) renderiza una página `PaginaNoEncontrada.tsx` integrada al layout correspondiente con botón de retorno seguro.

## Estructura de rutas (Rutas públicas y privadas)

| Tipo | Ruta URL | Archivo de Componente | Etiqueta en Menú | Roles permitidos |
|---|---|---|---|---|
| Pública | `/` → `/catalogo` | `PaginaCatalogoPublico.tsx` | Catálogo de Calzado | Público general |
| Pública | `/catalogo/producto/:id` | `PaginaDetalleProductoPublico.tsx` | Detalle de Calzado | Público general |
| Pública | `/consulta-apartado` | `PaginaConsultaApartadoPublico.tsx` | Consultar mi Apartado | Público general |
| Pública | `/sucursales-horarios` | `PaginaDirectorioSucursalesPublico.tsx` | Sucursales y Horarios | Público general |
| Pública | `/iniciar-sesion` | `PaginaIniciarSesion.tsx` | Acceso al Sistema | Visitante no autenticado |
| Pública | `/recuperar-contrasena` | `PaginaRecuperarContrasena.tsx` | Recuperar Contraseña | Visitante no autenticado |
| Privada | `/panel-principal` | `PaginaPanelPrincipal.tsx` | Panel Principal | Todos los roles internos |
| Privada | `/punto-venta` | `PaginaPuntoVenta.tsx` | Punto de Venta | Dueño, Gerente, Vendedor |
| Privada | `/gestion-apartados` | `PaginaGestionApartados.tsx` | Gestión de Apartados | Dueño, Gerente, Vendedor |
| Privada | `/inventario-precios` | `PaginaInventarioPrecios.tsx` | Inventario y Precios | Todos los roles internos |
| Privada | `/movimientos-almacen` | `PaginaMovimientosAlmacen.tsx` | Movimientos de Almacén | Dueño, Gerente, Almacenista |
| Privada | `/traspasos-sucursales` | `PaginaTraspasosSucursales.tsx` | Traspasos entre Sucursales | Dueño, Gerente, Almacenista |
| Privada | `/directorio-clientes` | `PaginaDirectorioClientes.tsx` | Directorio de Clientes | Dueño, Gerente, Vendedor |
| Privada | `/caja-informes` | `PaginaCajaInformes.tsx` | Corte de Caja e Informes | Dueño, Gerente |
| Privada | `/gestion-empleados` | `PaginaGestionEmpleados.tsx` | Empleados y Roles | Dueño |
| Privada | `/gestion-sucursales` | `PaginaGestionSucursales.tsx` | Gestión de Sucursales | Dueño, Gerente (solo su sucursal) |
| Privada | `/registro-personal` | `PaginaRegistroPersonal.tsx` | Registro de Personal | Dueño |

## Proceso de trabajo
1. Configurar el árbol completo de rutas en `src/presentacion/rutas/AppRouter.tsx` separando `PublicLayout` y `AdminLayout`.
2. Implementar la navegación dinámica basada en permisos para evitar mostrar enlaces muertos o prohibidos.
3. Añadir el indicador visual de conectividad y cola de sincronización en la barra superior.
4. Probar la navegación completa en resoluciones móvil (`375px`), tablet (`768px`) y escritorio (`1280px`).

## Criterios de aceptación
- [ ] Ningún rol visualiza en su menú lateral opciones a las que no tiene permiso de acceso.
- [ ] Todas las rutas y componentes siguen la nomenclatura descriptiva sin colisiones ni ambigüedades.
- [ ] El menú lateral se convierte correctamente en menú desplegable en dispositivos móviles sin desbordamientos horizontales.
- [ ] El indicador de sucursal activa y estado de red permanece visible en todas las vistas internas.

## Reporte de entrega
- Archivo central de rutas (`AppRouter.tsx`) y configuración de permisos de menú.
- Layouts `PublicLayout` y `AdminLayout` responsivos documentados.