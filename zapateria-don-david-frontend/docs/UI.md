# Sistema de diseño UI — Zapatería "Don David"

- **Emitido por:** Agente `03-ui` · **Fecha:** 2026-12-10
- **Código:** `src/presentacion/componentes/ui/` · **Tokens:** `tailwind.config.js` · **Estilos globales:** `src/index.css`
- **Importación única:** `import { Boton, Tabla, formatearMoneda } from '@/presentacion/componentes/ui';`

> Regla: ninguna pantalla usa estilos improvisados. Si falta una variante, se agrega a la librería, no a la pantalla.

## 1. Tokens

### Color
| Token | Valor | Uso |
|---|---|---|
| `brand-primary` (= `-700`) | `#1E3A5F` | Barra lateral, encabezados, botón primario, foco |
| `brand-primary-50…950` | escala | Fondos suaves (`-50`), hover (`-800`), active (`-900`), anillos (`-200`/`-400`) |
| `brand-accent` (= `-500`) | `#C26D2D` | Rellenos e indicadores **sin texto encima** |
| `brand-accent-600` | `#A85A24` | CTA destacadas, precio de oferta, insignias (texto blanco: 5.0:1, AA) |
| Neutros | `slate-50` fondo · `white` tarjetas · `slate-200` bordes · `slate-700/900` texto | |
| Semánticos | `emerald-600` éxito · `amber-500` advertencia · `rose-600` error · `sky-600` info | |

Blanco sobre `#C26D2D` da 3.8:1 (no cumple AA en texto normal), por eso el botón de acento usa `brand-accent-600`.

### Tipografía, forma y profundidad
- `font-sans` = **Montserrat** (400 cuerpo/celdas · 500 etiquetas · 600 subtítulos/botones · 700 encabezados/KPI). `font-mono` = Roboto Mono (tickets).
- Espaciado base 4 px (escala Tailwind). Radios: `rounded-lg` botones/campos, `rounded-xl` tarjetas/modales, `rounded-full` badges/chips.
- Sombras: `shadow-sm` tarjetas, `shadow-md` hover, `shadow-xl` modales/menús/toasts.
- Capas: `z-cajon` 40 · `z-modal` 50 · `z-toast` 60.

### Movimiento
- Rápida **150 ms** `transition-all duration-150 ease-in-out` (constante `TRANSICION_RAPIDA`): hover, focus, selección de filas.
- Estándar **300 ms** (`--animate-duration`): modales y toasts `animate__fadeInUp`, fondos `animate__fadeIn`, cajones `animate__slideInLeft/Right`.
- `prefers-reduced-motion` desactiva animaciones.

### Iconos
Solo **Material Symbols Outlined** (Google Fonts) mediante `<Icono nombre="search" />`. Tamaño normalizado `md` = `w-5 h-5 text-[20px]`; `relleno` para el estado activo. Decorativos por defecto (`aria-hidden`); con `etiqueta` se anuncian.

> Fuentes e iconos se cargan desde Google Fonts en `index.html`. En **modo local** sin Internet solo funcionan si el navegador ya los tiene en caché; si se requiere operación offline total, el agente de PWA debe precachear esas hojas de estilo.

## 2. Catálogo de componentes

| Componente | Variantes / estados clave |
|---|---|
| `Boton` | `primario` · `acento` · `secundario` · `fantasma` · `peligro`; `sm h-9`/`md h-10`/`lg h-11`; `cargando`, `disabled`, `soloIcono` (+`aria-label`). Si `onClick` devuelve promesa, se bloquea solo hasta resolver (anti doble clic). |
| `CampoTexto` | Etiqueta superior, `icono`, `prefijo`/`sufijo`, `cargando`, `mostrarContador`, `multilinea`; `error` ⇒ `border-rose-500 ring-rose-500` + `aria-invalid`. Espacio inferior reservado. |
| `Selector` | Combobox accesible (flechas, Enter, Escape), `buscable` (auto con >7 opciones, ignora acentos), `limpiable`, `descripcion` por opción. |
| `CasillaVerificacion` | `estilo="casilla"` o `"interruptor"` (switch, ej. `precio_fijo`, visible en catálogo); `indeterminado`. |
| `useFormularioReglas` | Campos dirigidos por reglas del dominio: `campo()`, `selector()`, `casilla()`, `enviar()`, `asignarErrores()`. |
| `Formulario`, `SeccionFormulario`, `BarraAccionesFormulario` | `space-y-4` o rejilla `columnas={2|3}`; barra de acciones al pie (`fija` en móvil). |
| `Tarjeta`, `TarjetaKpi` | Blanca, `border-slate-200`, `shadow-sm`, `p-6`; `titulo`, `acciones`, `pie`, `sinRelleno`, `interactiva`. KPI sustituye gráficas. |
| `Badge`, `BadgeEstado` | `rounded-full` translúcido por tono; `BadgeEstado estado="STOCK_BAJO"` usa `presentarEstado()`. |
| `Alerta` | Mensaje en línea `exito`/`advertencia`/`error`/`info`. |
| `Modal` | Fondo `bg-slate-900/50 backdrop-blur-sm`, trampa de foco, Escape, `cerrarConFondo`, `bloqueado`; hoja inferior en móvil. |
| `ModalConfirmacionDestructiva` | Énfasis `rose-600`, `palabraConfirmacion` (escribir folio/nombre), carga durante `alConfirmar`. |
| `ProveedorToast` + `useToast()` | Esquina superior derecha, icono semántico, autocierre por tipo (`duracion`, `0` = fijo), pausa al pasar el cursor. Ya montado en `App.tsx`. |
| `Tabla` | `tamano="LG"|"MD"|"SMALL"`, `numerica` (derecha + tabular), `acciones`, `alSeleccionarFila`, `orden`/`alOrdenar`, `pie` (+`CeldaPie`), `cargando`/`error`/`vacio` integrados. Tarjetas apiladas bajo `lg` (configurable `puntoQuiebre`). Siempre se imprime como tabla. |
| `BarraProgreso` | Abonos (`umbrales="abono"`) y stock (`umbrales="stock"`); `role="progressbar"`. Única representación gráfica permitida. |
| `TicketImprimible`, `ZonaImpresion` | Monoespaciado, 80 mm (`termico`) o `carta`; renglones, totales, datos; leyenda "sin validez fiscal". |
| `IndicadorConexion` | `En línea` (verde) · `Modo local - N pendientes` (ámbar) · sincronizando. |
| `Chip`, `Chips` | Filtro rápido único o `multiple`, `textoTodos`, `contador`, `alQuitar`; scroll horizontal en móvil. |
| `BotonFlotante` | Esquina inferior derecha, oculto en `lg+` salvo `siempreVisible`; se eleva sobre la barra inferior. |
| `BarraBusqueda` | Lupa, botón X, Escape limpia, `onBuscar` diferido (`retraso` 300 ms), `cargando`. |
| `SkeletonLoader`, `Skeleton`, `Spinner` | Esqueletos `tabla`/`tarjetas`/`lista`/`formulario`/`kpi` (obligatorios en consultas). |
| `EstadoVacio`, `EstadoError` | Icono central, título, subtítulo, acción / reintentar. |
| `Cajon`, `ElementoNavegacion`, `BarraNavegacionInferior` | Menú lateral → cajón y barra inferior en `lg` hacia abajo. `ElementoNavegacion como={...}` acepta `NavLink`. |

### Formatos (`formatos.ts`)
`formatearMoneda(1234.5)` → `$1,234.50 MXN` · `formatearFecha` → `dd/mm/aaaa` · `formatearFechaHora` → `dd/mm/aaaa HH:mm` · `formatearNumero`, `formatearPorcentaje`, `formatearTalla` · `presentarEstado('PENDIENTE')` → `{ etiqueta, tono, icono }`.

## 3. Patrones de uso

### Formulario dirigido por el esquema del dominio (ejemplo ilustrativo: usar los campos reales de cada esquema)
```tsx
const f = useFormularioReglas({ esquema: ESQUEMA_CLIENTE, valoresIniciales, contexto: undefined });
<Formulario columnas={2} onSubmit={f.enviar(async (v) => { await casosUso.clientes.registrar.ejecutar(v); toast.exito('Cliente registrado'); })}>
  <CampoTexto {...f.campo('nombre')} />
  <CampoTexto {...f.campo('telefono')} />
  <Selector {...f.selector('sucursal_id')} opciones={opcionesSucursal} />
  <CasillaVerificacion {...f.casilla('precio_fijo')} />
  <BarraAccionesFormulario>
    <Boton variante="secundario" onClick={cancelar}>Cancelar</Boton>
    <Boton type="submit" cargando={f.enviando}>Guardar</Boton>
  </BarraAccionesFormulario>
</Formulario>
```
Etiqueta, asterisco, límites (`maxLength`, `min`, `step`), placeholder, ayuda y mensaje salen de la regla. Errores del servidor: `f.asignarErrores({ correo: 'Ya registrado' })`.

### Listado con estados
```tsx
<Tabla tamano="LG" titulo="Inventario" columnas={cols} filas={datos} obtenerClave={(c) => c.id}
  cargando={cargando} error={error} alReintentar={recargar}
  vacio={<EstadoVacio icono="inventory_2" titulo="Sin productos" subtitulo="Registra el primer modelo." accion={<Boton iconoInicio="add">Nuevo</Boton>} />}
  acciones={(c) => <Boton variante="fantasma" tamano="sm" soloIcono="edit" aria-label={`Editar ${c.modelo}`} />} />
```

## 4. Responsivo
- Breakpoints estándar (`sm 640`, `md 768`, `lg 1024`, `xl 1280`, `2xl 1536`).
- `lg+`: menú lateral fijo (`bg-brand-primary`) con `ElementoNavegacion`. Debajo de `lg`: `Cajon lado="izquierda" oscuro` + `BarraNavegacionInferior` (3–5 accesos) + `BotonFlotante` para la acción principal. Dejar `pb-20 lg:pb-0` en el contenido para no quedar bajo la barra.
- Tablas → tarjetas apiladas bajo `lg`; filtros con `Chips` desplazables.
- Modales: hoja inferior en móvil, centrados desde `sm`. Botones de pie a ancho completo en móvil.

## 5. Impresión
- Utilidades Tailwind `print:hidden`, `print:block`, `print:shadow-none`; atributo `data-no-imprimir` oculta cualquier elemento.
- Botones, cajones, toasts, modales, barra inferior, botón flotante, chips y búsqueda ya son `print:hidden`.
- Tickets / comprobantes de apartado / cortes: envolver en `<ZonaImpresion>` y llamar `window.print()`; solo se imprime esa zona. `TicketImprimible formato="termico"` ajusta a 72 mm útiles.
- Las tablas siempre se imprimen como tabla (las tarjetas móviles se ocultan); columnas con `ocultarAlImprimir` se omiten.

## 6. Exclusiones
Sin librerías de gráficas: indicadores con `Tabla`, `TarjetaKpi` y `BarraProgreso`.
