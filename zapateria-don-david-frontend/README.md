# Zapatería Don David — Frontend

Sistema multisucursal de inventario, ventas, apartados, traspasos, caja e informes, con catálogo web público.
Vite + React + TypeScript + Tailwind CSS + React Router, organizado en arquitectura limpia de 4 capas.

## Uso

```bash
npm install
cp .env.example .env      # opcional: por defecto usa datos simulados
npm run dev               # http://localhost:5173
npm run build             # verificación de tipos + compilación de producción
```

## Capas

| Capa | Carpeta | Puede depender de |
|---|---|---|
| Dominio | `src/dominio` | nada |
| Aplicación | `src/aplicacion` | dominio |
| Infraestructura | `src/infraestructura` | dominio |
| Presentación | `src/presentacion` | aplicación y dominio (vía `infraestructura/contenedor.ts`) |

Para cambiar de datos simulados a la API real se usa solo `VITE_USE_MOCKS=false`, sin tocar ninguna pantalla.

Contratos, reglas de campos, casos de uso, endpoints REST y credenciales de prueba: [`docs/CONTRATOS.md`](docs/CONTRATOS.md).
- Sistema de diseño, componentes UI, patrones responsivos e impresión: [`docs/UI.md`](docs/UI.md).
