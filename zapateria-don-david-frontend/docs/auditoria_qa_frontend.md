# Auditoría QA del frontend · Zapatería Don David

- **Agente:** `11-qa`
- **Fecha:** 11 de diciembre de 2026
- **Rama:** `frontend-maricruz`
- **Fuente de requerimientos:** `docs/Equipo5_GTI174.pdf` (módulos 1.3.1, funcionalidades 1.3.2, alcance 1.4, roles 2.1, arquitectura 2.3) y los agentes `agents/frontend/02` a `10`
- **Resultado:** todos los defectos encontrados están corregidos y `npm run build` termina limpio (sin errores de TypeScript ni avisos de Vite).

## 1. Cómo se auditó

| Técnica | Qué cubre | Resultado |
|---|---|---|
| **Arnés de reglas de negocio**: ejecuta los casos de uso reales (`crearCasosUso`) sobre los repositorios mock, empaquetados con el `esbuild` del proyecto | Lista de verificación 1 a 5, portal público y matriz de permisos | **39/39 comprobaciones pasan** |
| **Prueba de humo de renderizado**: `react-dom/static` con `MemoryRouter` + `AppRouter` + sesión simulada por rol | Las 17 pantallas, los 4 roles, anónimo y la ruta 404: **55 combinaciones** | **0 fallas**: ninguna pantalla lanza error al montar y cada guardián permite o niega exactamente según la matriz |
| **Revisión estática** del código de `src/presentacion` | Doble envío, estados de carga, vacío y error, responsividad, tipografía, paleta, radios, iconos, enlaces y exclusiones de alcance | 4 defectos (ver sección 4) |
| `npm run build` (`tsc -b && vite build`) | Tipos y empaquetado | Limpio |

> **Limitación:** no hay navegador ni Playwright instalados. La responsividad (375 / 768 / 1440 px) se verificó leyendo las clases Tailwind y los puntos de quiebre de `Tabla`, no con capturas de pantalla. La prueba de humo renderiza el estado inicial de cada pantalla (sin ejecutar `useEffect`), así que no ejercita la interacción. Se recomienda una pasada visual manual con DevTools en esos tres anchos.

## 2. Inventario auditado

**17 pantallas:**

- **Públicas (6):** `/catalogo`, `/catalogo/producto/:id`, `/consulta-apartado`, `/sucursales-horarios`, `/iniciar-sesion` y `/recuperar-contrasena`.
- **Internas (11):** `/panel-principal`, `/punto-venta`, `/gestion-apartados`, `/inventario-precios`, `/movimientos-almacen`, `/traspasos-sucursales`, `/directorio-clientes`, `/caja-informes`, `/gestion-empleados`, `/gestion-sucursales` y `/registro-personal`.
- Además se revisó la página 404 (`PaginaNoEncontrada`) dentro de ambos layouts.

**4 roles:** Dueño, Gerente, Vendedor y Almacenista. Las pruebas usan los usuarios de la semilla de la sucursal Centro, más el Dueño.

### Matriz de acceso verificada (prueba de humo)

| Ruta | Dueño | Gerente | Vendedor | Almacenista |
|---|:-:|:-:|:-:|:-:|
| `/panel-principal` | ✅ | ✅ | ✅ | ✅ |
| `/punto-venta` | ✅ | ✅ | ✅ | ⛔ |
| `/gestion-apartados` | ✅ | ✅ | ✅ | ⛔ |
| `/directorio-clientes` | ✅ | ✅ | ✅ | ⛔ |
| `/inventario-precios` | ✅ | ✅ | ✅ | ✅ |
| `/movimientos-almacen` | ✅ | ✅ | ⛔ | ✅ |
| `/traspasos-sucursales` | ✅ | ✅ | ⛔ | ✅ |
| `/caja-informes` | ✅ | ✅ | ⛔ | ⛔ |
| `/gestion-empleados` | ✅ | ⛔ | ⛔ | ⛔ |
| `/gestion-sucursales` | ✅ | ✅ (solo «Mi sucursal») | ⛔ | ⛔ |
| `/registro-personal` | ✅ | ⛔ | ⛔ | ⛔ |

⛔ = `RutaPorRol` no renderiza nada y redirige a `/panel-principal` con aviso. El menú lateral y la barra inferior usan el mismo permiso que la ruta, así que nunca muestran un enlace que lleve a «acceso denegado».

## 3. Lista de verificación de negocio (agente 11)

| # | Regla | Evidencia | Estado |
|---|---|---|---|
| 1 | **Descuentos y precio fijo** | Rebaja del 5 % sobre `cal-013` (`precio_fijo = true`): «Este artículo tiene precio fijo y no admite rebajas.» y `ventas.registrar` lanza `ErrorValidacion`. Rebaja del 15 % con un tope de sucursal del 10 %: «La rebaja supera el máximo autorizado en esta sucursal (10 %).» | ✅ |
| 2 | **Venta atómica** | Se vendieron 2 pares de `cal-002`: el stock pasa de 3 a 1 en el repositorio y en `inventario.listar`, y se genera el folio `V-000085`. Vender la existencia + 1 se rechaza. El ticket indica «Comprobante interno sin validez fiscal (no es CFDI)». | ✅ |
| 3 | **Traspaso con autorización** | El Almacenista solicita y el traspaso queda en `PENDIENTE` sin mover stock (origen 1→1, destino 4→4). El Almacenista no puede autorizar y el Vendedor no puede solicitar (`ErrorPermisos`). El Gerente autoriza: origen 1→0 y destino 4→5. Reautorizar responde «Este traspaso ya fue resuelto.». El contador de pendientes del menú (`traspasos.listar` con `estado: 'PENDIENTE'`) incluye la solicitud. | ✅ |
| 4 | **Ciclo de apartados** | **Anticipo:** uno del 10 % se rechaza («El anticipo mínimo es de $179.80 (20 % del precio)»); con el 20 % el stock baja de 7 a 6 (reserva).<br>**Abono parcial:** saldo 719→669. Un abono mayor al saldo se rechaza.<br>**Consulta pública:** `/consulta-apartado` muestra saldo 669 y 2 abonos; con un teléfono ajeno, «No se encontró…».<br>**Liquidación:** queda en `LIQUIDADO` con saldo 0.<br>**Cancelación:** el Vendedor no puede cancelar; el Gerente sí, y la unidad vuelve al inventario. | ✅ |
| 5 | **Aislamiento del Vendedor** | **Inventario y punto de venta:** `inventario.listar` devuelve 0 artículos con `costo_adquisicion`, y la cotización tampoco trae costo.<br>**Panel:** el resumen no contiene costos ni utilidades.<br>**Otras sucursales:** pedir ventas de otra sucursal devuelve solo las propias, cobrar en otra sucursal da `ErrorPermisos`, y el historial de clientes no trae registros de otras sucursales.<br>**Informes:** `caja.generarInforme` lanza `ErrorPermisos`.<br>**Prueba de humo:** con rol Vendedor, el HTML no contiene «costo» en ninguna ruta. | ✅ |
| 6 | **Exclusiones del alcance (1.4 del PDF)** | **Gráficas:** no hay librerías de gráficas, `<svg>` estadísticos ni `<canvas>`. El panel usa `TarjetaKpi` y `BarraProgreso`, y `/caja-informes` es 100 % tabular con exportación a CSV.<br>**Compras en línea:** el catálogo no tiene carrito ni pasarela de pago, solo WhatsApp por sucursal.<br>**Correos y CFDI:** no se envían correos automáticos (no hay dependencias de correo) y no hay facturación CFDI. | ✅ |
| 7 | **Cierre por inactividad** | `useMonitorInactividad`: 15 min (`REGLAS_NEGOCIO.MINUTOS_INACTIVIDAD`) con aviso 60 s antes (`ModalAvisoInactividad`). Al expirar, `cerrarSesion('inactividad')` limpia el estado y navega a `/iniciar-sesion?motivo=inactividad`, que muestra el aviso. El sondeo de la barra superior (traspasos y sincronización) no cuenta como actividad, así que no mantiene viva la sesión. | ✅ |

### Cobertura de las funcionalidades 1.3.2 del PDF

- **Alta, edición y baja de calzado:** `/inventario-precios`.
- **Existencias multisucursal:** consulta en `/inventario-precios`.
- **Mermas y cambios de talla:** `/movimientos-almacen`.
- **Traspasos con aprobación:** `/traspasos-sucursales`.
- **Formas de pago, ticket y devoluciones:** `/punto-venta`.
- **Corte de caja por forma de pago e informes:** `/caja-informes`, con informes por día, sucursal, vendedor y producto, y rotación de mayor y menor movimiento.
- **Apartados con anticipo mínimo:** `/gestion-apartados`.
- **Catálogo público:** promociones (`?ofertas=1`, 9 productos en oferta), disponibilidad real por sucursal, detalle, WhatsApp y directorio de horarios.
- **Visibilidad del catálogo:** solo se publican sucursales activas. Los 3 productos ocultos o dados de baja no aparecen y su detalle responde «No se encontró el producto».
- **Datos sensibles:** el catálogo público nunca expone el costo ni el precio mínimo.

Fuera del frontend quedan el cifrado con bcrypt y los respaldos de PostgreSQL (backend).

### Formularios y botones

- **Validación simultánea:** todos los formularios usan `useFormularioReglas`, que valida todos los campos al enviar y muestra el error debajo de cada campo.
- **Doble envío:** `enviar()` ignora reenvíos mientras `enviando` está activo y `Boton cargando` deshabilita el botón. Se verificó en el cobro de `/punto-venta` (`cobrando` + `if (cobrando) return`), en la solicitud, autorización y rechazo de traspasos, en abrir, abonar y cancelar apartados, en movimientos, en el corte de caja y en informes.
- **Avisos:** cada operación termina con un toast de éxito o de error.

### Estados visuales

- **Carga, error y vacío:** cada listado pasa `cargando`, `error` y `vacio` a `Tabla`, que muestra `SkeletonLoader`, `EstadoError` con reintento o `EstadoVacio`. Las pantallas sin tabla principal usan `SkeletonLoader` y `EstadoVacio` directamente.
- **Tablas en móvil:** se convierten en tarjetas apiladas por debajo de `md` o `lg`. Solo dos tablas de 2 o 3 columnas (desglose del corte y existencias por sucursal) usan `puntoQuiebre="nunca"` con desplazamiento horizontal, lo cual es aceptable.
- **Tipografía e iconos:** Montserrat (`tailwind.config.js` + Google Fonts) e iconos exclusivamente de Material Symbols vía `Icono`. No se encontraron emojis, SVG propios ni otras librerías de iconos.
- **Paleta:** solo `brand-primary`, `brand-accent`, `slate` y los semánticos de `docs/UI.md` (`emerald`, `amber`, `rose`, `sky`).

## 4. Defectos encontrados y corregidos

### [BUG-001] Pantalla en blanco al abrir un módulo sin conexión (fragmento diferido no descargado)
- **Agente responsable:** `10-navegacion`
- **Severidad:** Alta
- **Pantalla / Ruta afectada:** `AppRouter.tsx` (todas las rutas internas)
- **Rol con el que se reproduce:** Todos
- **Pasos para reproducir:**
  1. Iniciar sesión y quedarse en `/panel-principal`.
  2. Desconectar la red (DevTools → Offline), situación habitual en sucursal según la sección 2.3 del PDF.
  3. Abrir desde el menú un módulo no visitado, por ejemplo `/punto-venta`.
- **Resultado actual:** `React.lazy` no puede descargar el fragmento, el `import()` dinámico se rechaza y, como no existía ningún *error boundary*, React desmonta toda la aplicación y deja la pantalla en blanco.
- **Resultado esperado:** que el sistema siga operando sin red y, si algo no se puede cargar, que muestre un aviso con opción de reintento.
- **Evidencia / Captura técnica:** en `src` no había `getDerivedStateFromError` ni `componentDidCatch`, y el bundle tenía un fragmento por pantalla.
- **Corrección:**
  - Al montar `AdminLayout`, `precargarPantallas` descarga en segundo plano (`requestIdleCallback`) los fragmentos de los módulos visibles para el rol.
  - `LimiteErrorCarga` envuelve cada `Suspense` y muestra `EstadoError` («No se pudo abrir esta pantalla», con botón *Reintentar*). Se reinicia al cambiar de ruta.

### [BUG-002] El pie de página del portal público siempre queda fuera de la pantalla
- **Agente responsable:** `09-catalogo-publico`
- **Severidad:** Baja
- **Pantalla / Ruta afectada:** `PaginaCatalogoPublico.tsx`, `PaginaDetalleProductoPublico.tsx`, `PaginaConsultaApartadoPublico.tsx` y `PaginaDirectorioSucursalesPublico.tsx`
- **Rol con el que se reproduce:** Anónimo
- **Pasos para reproducir:**
  1. Abrir `/sucursales-horarios` o `/consulta-apartado` en 1440 px.
- **Resultado actual:** cada página tenía su propio contenedor `min-h-screen` dentro del `<main>` de `PublicLayout`. Sumado al encabezado de 64 px, el alto mínimo superaba la ventana: siempre aparecía la barra de desplazamiento y el pie quedaba oculto aunque hubiera poco contenido.
- **Resultado esperado:** que el layout controle la altura (`flex min-h-screen flex-col` con `<main className="flex-1">`) y que el pie quede pegado al borde inferior.
- **Corrección:** se quitó `min-h-screen` del contenedor raíz de las 4 páginas; el layout conserva la altura completa.

### [BUG-003] Radio de borde fuera del estándar en la imagen del detalle de producto
- **Agente responsable:** `09-catalogo-publico`
- **Severidad:** Baja
- **Pantalla / Ruta afectada:** `PaginaDetalleProductoPublico.tsx` (`/catalogo/producto/:id`)
- **Rol con el que se reproduce:** Anónimo
- **Pasos para reproducir:**
  1. Abrir el detalle de cualquier calzado.
- **Resultado actual:** el marco de la imagen usaba `rounded-2xl`.
- **Resultado esperado:** `rounded-xl` para tarjetas y contenedores (`docs/UI.md`).
- **Corrección:** se cambió a `rounded-xl`.

### [BUG-004] Botones de icono internos con `rounded-md` en componentes base
- **Agente responsable:** `03-ui`
- **Severidad:** Baja
- **Pantalla / Ruta afectada:**
  - `CampoContrasena.tsx` (mostrar u ocultar)
  - `Alerta.tsx` (cerrar)
  - `BarraBusqueda.tsx` (limpiar)
  - `NotificacionToast.tsx` (cerrar)
  - `Selector.tsx` (campo de búsqueda interno)
  - Visibles en todas las pantallas que los usan.
- **Rol con el que se reproduce:** Todos
- **Pasos para reproducir:**
  1. Enfocar o pasar el cursor sobre el botón «cerrar» de una alerta o de un toast.
- **Resultado actual:** el área resaltada usaba `rounded-md`, un radio no definido en el estándar.
- **Resultado esperado:** `rounded-lg` para botones y campos (`docs/UI.md`).
- **Corrección:** se cambió a `rounded-lg` en los 5 componentes. Se mantuvo `rounded-md` en las barras de `SkeletonLoader`, porque son marcadores de carga y no controles.

## 5. Observaciones sin defecto (no requieren corrección)

| # | Observación | Motivo para no cambiarla |
|---|---|---|
| O-1 | El Vendedor ve **existencias** (no costos) de otras sucursales en `/inventario-precios` | Lo pide la funcionalidad 1.3.2: «Consulta instantánea de existencias multisucursal». La restricción del PDF se limita a costos y datos **financieros** de otras sucursales, y esa se cumple. |
| O-2 | El Panel Principal tiene su propio selector de sucursal, además del de la barra superior (Dueño) | Ambos llaman a `cambiarSucursalActiva` y se mantienen sincronizados. Es redundante pero coherente. |
| O-3 | Los títulos `h1` de varias pantallas no coinciden literalmente con las etiquetas del menú (p. ej. «Caja e informes» frente a «Corte de Caja e Informes», o «Mi sucursal» para el Gerente) | Solo es una diferencia de redacción entre el título y el menú; no afecta la navegación. Se puede unificar en una revisión de textos. |
| O-4 | `PaginaInicioProvisional.tsx` y `PaginaPanelProvisional.tsx` siguen en el repositorio (la primera usa `text-gray-600`) | Ya no están en el router (agente 10) y no llegan al bundle. Se conservaron por instrucción expresa. |
| O-5 | La prueba de humo usa una sesión simulada y no ejecuta efectos | Cubre el montaje y los guardianes. La interacción completa quedó cubierta por el arnés de reglas sobre los mismos casos de uso que llaman las pantallas. |

## 6. Archivos modificados en esta auditoría

- `src/presentacion/rutas/AppRouter.tsx` (BUG-001)
- `src/presentacion/paginas/publicas/PaginaCatalogoPublico.tsx`, `PaginaConsultaApartadoPublico.tsx`, `PaginaDetalleProductoPublico.tsx` y `PaginaDirectorioSucursalesPublico.tsx` (BUG-002 y BUG-003)
- `src/presentacion/componentes/autenticacion/CampoContrasena.tsx`, `componentes/ui/Alerta.tsx`, `BarraBusqueda.tsx`, `NotificacionToast.tsx` y `Selector.tsx` (BUG-004)
- `docs/auditoria_qa_frontend.md` (este reporte)

Los scripts del arnés y de la prueba de humo se ejecutaron desde una carpeta temporal y no se agregaron al proyecto.

## 7. Resultado de la compilación final

```
> tsc -b && vite build
✓ 162 modules transformed.
dist/assets/index-*.js   431.19 kB │ gzip: 131.48 kB   (más un fragmento por pantalla)
✓ built in 6.02s
```

Sin errores de TypeScript y sin el aviso de fragmentos mayores a 500 kB.
