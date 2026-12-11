# Despliegue del backend · Zapatería Don David

Guía para poner en producción la API (Node.js ≥ 20 + Express + PostgreSQL 13+).

## 1. Base de datos

```sql
CREATE ROLE zapateria LOGIN PASSWORD 'clave-segura';
CREATE DATABASE zapateria_don_david OWNER zapateria;
```

## 2. Variables de entorno

```bash
cp .env.example .env   # o defínelas en systemd / PM2 / Docker
```

| Variable | Obligatoria | Uso |
|---|---|---|
| `DATABASE_URL` | sí | Cadena de conexión a PostgreSQL |
| `JWT_SECRETO` | sí | Firma HS256, mínimo 32 caracteres |
| `JWT_DURACION_MAXIMA_HORAS` | no (12) | Tope absoluto del token, 1–24 h |
| `PORT` | no (3000) | Puerto HTTP |
| `CORS_ORIGIN` | sí en producción | Orígenes del frontend separados por comas |
| `NODE_ENV` | recomendada | `production` en el servidor |
| `TRUST_PROXY` | si hay proxy inverso | `1`, `true` o IPs del proxy |
| `WHATSAPP_TIENDA` | no | WhatsApp general (12–13 dígitos) |
| `LIMITE_CUERPO_JSON` | no (1mb) | Límite del cuerpo JSON |
| `PG_POOL_MAX`, `PG_IDLE_TIMEOUT_MS`, `PG_CONNECTION_TIMEOUT_MS`, `PG_STATEMENT_TIMEOUT_MS`, `PG_SSL` | no | Ajustes del pool |
| `HEALTHCHECK_URL`, `HEALTHCHECK_TIMEOUT_MS` | no | Sonda `npm run healthcheck` |

La inactividad de 15 minutos se aplica desde la tabla `sesiones`; no tiene variable de entorno.

## 3. Compilar

```bash
npm ci
npm run build
```

## 4. Migraciones y semillas

```bash
npm run migrate:prod     # aplica 001_esquema_inicial y 002_historial_precios_inmutable
npm run seed:prod        # solo en desarrollo/pruebas: usuarios con contraseña conocida
```

- El migrador se niega a correr si falta `001` o `002` o si la numeración tiene huecos.
- Cada migración corre en su propia transacción y se registra en `migraciones_aplicadas`
  con su checksum; repetir el comando es seguro.
- Con `NODE_ENV=production` la semilla se rechaza salvo `npm run seed:prod -- --forzar`.
- En desarrollo (`tsx`) los equivalentes son `npm run migrate` y `npm run seed`.
- Después de las migraciones, ya en producción, `npm prune --omit=dev` elimina las dependencias de desarrollo.

## 5. Arrancar

```bash
npm start                # node dist/servidor.js
```

SIGINT/SIGTERM cierran las conexiones y el pool de forma ordenada (10 s como máximo).

## 6. Healthcheck

- Endpoint: `GET /api/salud` → `200 {"exito":true,"datos":{"estado":"ok","base_datos":"conectada","instante":...}}`
  o `503` si PostgreSQL no responde. Público, sin limitador y `Cache-Control: no-store`.
- Sonda de proceso: `npm run healthcheck` (código de salida 0 = sano, 1 = falla).

Docker:

```dockerfile
HEALTHCHECK --interval=30s --timeout=6s --start-period=15s --retries=3 \
  CMD ["node", "dist/healthcheck.js"]
```

## 7. Frontend

En el `.env` del frontend: `VITE_API_BASE_URL` apuntando a la URL pública de esta API
(todas las rutas viven bajo `/api`) y `VITE_USE_MOCKS=false`. El origen público del frontend debe estar en `CORS_ORIGIN`.
