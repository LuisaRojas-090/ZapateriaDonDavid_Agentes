-- =====================================================================================
-- Zapatería Don David · Migración 001: esquema inicial (agente 03, Fase 2)
--
-- Requisitos: PostgreSQL 13 o superior (`gen_random_uuid()` es nativo desde la v13).
-- La ejecuta `npm run migrate` dentro de UNA transacción; si cualquier sentencia falla,
-- no queda nada a medias.
--
-- Convenciones:
--   * Claves primarias UUID v4. Fechas en TIMESTAMPTZ (UTC). Días de negocio en DATE.
--   * Dinero en NUMERIC(10,2) (pg lo entrega como string; el dominio lo pasa a centavos).
--   * No hay borrados físicos de catálogos: se usan `activa` / `activo` y las FK son
--     ON DELETE RESTRICT (por omisión), salvo las líneas hijas (detalle, abonos).
--   * `operacion_offline_uuid` es UNIQUE y NULLABLE en ventas, apartados, abonos y
--     movimientos: garantiza la idempotencia de la cola offline a nivel de motor.
-- =====================================================================================

-- ─────────────────────────────── Utilidades ───────────────────────────────

CREATE OR REPLACE FUNCTION fn_tocar_actualizado_en()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.actualizado_en := now();
  RETURN NEW;
END;
$$;

-- ─────────────────────────────── 1. sucursales ───────────────────────────────

CREATE TABLE sucursales (
  id              UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  clave           VARCHAR(6)    NOT NULL,
  nombre          VARCHAR(80)   NOT NULL,
  domicilio       VARCHAR(200)  NOT NULL,
  telefono        VARCHAR(10)   NOT NULL,
  whatsapp        VARCHAR(13),
  horario         VARCHAR(120)  NOT NULL,
  activa          BOOLEAN       NOT NULL DEFAULT TRUE,
  creado_en       TIMESTAMPTZ   NOT NULL DEFAULT now(),
  actualizado_en  TIMESTAMPTZ   NOT NULL DEFAULT now(),
  CONSTRAINT uq_sucursales_clave      UNIQUE (clave),
  CONSTRAINT ck_sucursales_clave      CHECK (clave ~ '^[A-Z0-9]{2,6}$'),
  CONSTRAINT ck_sucursales_nombre     CHECK (char_length(btrim(nombre)) >= 3),
  CONSTRAINT ck_sucursales_telefono   CHECK (telefono ~ '^[0-9]{10}$'),
  CONSTRAINT ck_sucursales_whatsapp   CHECK (whatsapp IS NULL OR whatsapp ~ '^[0-9]{12,13}$')
);

CREATE UNIQUE INDEX uq_sucursales_nombre ON sucursales (lower(nombre));

-- ─────────────────────────────── 2. empleados ───────────────────────────────

CREATE TABLE empleados (
  id               UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre_completo  VARCHAR(120)  NOT NULL,
  correo           VARCHAR(120)  NOT NULL,
  password_hash    VARCHAR(100)  NOT NULL,
  telefono         VARCHAR(10),
  rol              VARCHAR(12)   NOT NULL,
  sucursal_id      UUID          REFERENCES sucursales (id),
  activo           BOOLEAN       NOT NULL DEFAULT TRUE,
  creado_en        TIMESTAMPTZ   NOT NULL DEFAULT now(),
  actualizado_en   TIMESTAMPTZ   NOT NULL DEFAULT now(),
  CONSTRAINT uq_empleados_correo     UNIQUE (correo),
  CONSTRAINT ck_empleados_correo     CHECK (correo = lower(correo) AND correo LIKE '%_@_%._%'),
  CONSTRAINT ck_empleados_nombre     CHECK (char_length(btrim(nombre_completo)) >= 3),
  CONSTRAINT ck_empleados_telefono   CHECK (telefono IS NULL OR telefono ~ '^[0-9]{10}$'),
  CONSTRAINT ck_empleados_rol        CHECK (rol IN ('DUENO', 'GERENTE', 'VENDEDOR', 'ALMACENISTA')),
  -- Solo el Dueño (alcance global) puede no tener sucursal asignada.
  CONSTRAINT ck_empleados_sucursal   CHECK (rol = 'DUENO' OR sucursal_id IS NOT NULL),
  -- bcrypt: $2a$ / $2b$ / $2y$ + costo + 53 caracteres.
  CONSTRAINT ck_empleados_hash       CHECK (password_hash ~ '^\$2[aby]\$[0-9]{2}\$.{53}$')
);

CREATE INDEX ix_empleados_sucursal ON empleados (sucursal_id);
CREATE INDEX ix_empleados_rol      ON empleados (rol);

-- ─────────────────────────── 2b. configuracion_sucursal ───────────────────────────
-- Reglas comerciales por sucursal (hallazgo 7.4). Valores provisionales: 10 % / 20 %.

CREATE TABLE configuracion_sucursal (
  sucursal_id          UUID          PRIMARY KEY REFERENCES sucursales (id),
  pct_max_descuento    NUMERIC(5,2)  NOT NULL DEFAULT 10,
  pct_anticipo_minimo  NUMERIC(5,2)  NOT NULL DEFAULT 20,
  actualizado_por      UUID          REFERENCES empleados (id),
  actualizado_en       TIMESTAMPTZ   NOT NULL DEFAULT now(),
  CONSTRAINT ck_config_pct_descuento CHECK (pct_max_descuento BETWEEN 0 AND 100),
  CONSTRAINT ck_config_pct_anticipo  CHECK (pct_anticipo_minimo > 0 AND pct_anticipo_minimo <= 100)
);

-- ─────────────────────────────── 3. clientes ───────────────────────────────

CREATE TABLE clientes (
  id               UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre_completo  VARCHAR(120)  NOT NULL,
  telefono         VARCHAR(10)   NOT NULL,
  observaciones    VARCHAR(500),
  creado_en        TIMESTAMPTZ   NOT NULL DEFAULT now(),
  actualizado_en   TIMESTAMPTZ   NOT NULL DEFAULT now(),
  CONSTRAINT ck_clientes_nombre    CHECK (char_length(btrim(nombre_completo)) >= 3),
  CONSTRAINT ck_clientes_telefono  CHECK (telefono ~ '^[0-9]{10}$')
);

CREATE INDEX ix_clientes_telefono ON clientes (telefono);
CREATE INDEX ix_clientes_nombre   ON clientes (lower(nombre_completo));

-- ─────────────────────────────── 4. calzado ───────────────────────────────

CREATE TABLE calzado (
  id                 UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
  marca              VARCHAR(60)    NOT NULL,
  modelo             VARCHAR(80)    NOT NULL,
  color              VARCHAR(40)    NOT NULL,
  talla              NUMERIC(3,1)   NOT NULL,
  costo_adquisicion  NUMERIC(10,2)  NOT NULL,
  precio_publico     NUMERIC(10,2)  NOT NULL,
  precio_minimo      NUMERIC(10,2)  NOT NULL,
  precio_fijo        BOOLEAN        NOT NULL DEFAULT FALSE,
  en_oferta          BOOLEAN        NOT NULL DEFAULT FALSE,
  visible_catalogo   BOOLEAN        NOT NULL DEFAULT FALSE,
  imagen_url         VARCHAR(500),
  descripcion        VARCHAR(500),
  activo             BOOLEAN        NOT NULL DEFAULT TRUE,
  creado_en          TIMESTAMPTZ    NOT NULL DEFAULT now(),
  actualizado_en     TIMESTAMPTZ    NOT NULL DEFAULT now(),
  -- Talla mexicana en cm, de 10 a 35, en múltiplos de 0.5.
  CONSTRAINT ck_calzado_talla           CHECK (talla BETWEEN 10 AND 35 AND (talla * 2) = trunc(talla * 2)),
  CONSTRAINT ck_calzado_costo           CHECK (costo_adquisicion >= 0),
  CONSTRAINT ck_calzado_precio_publico  CHECK (precio_publico > 0),
  CONSTRAINT ck_calzado_precio_minimo   CHECK (precio_minimo > 0),
  CONSTRAINT ck_calzado_minimo_publico  CHECK (precio_minimo <= precio_publico),
  CONSTRAINT ck_calzado_imagen_url      CHECK (imagen_url IS NULL OR imagen_url ~* '^https?://[^[:space:]]+$')
);

-- Un SKU por marca + modelo + color + talla (sin distinguir mayúsculas).
CREATE UNIQUE INDEX uq_calzado_sku
  ON calzado (lower(marca), lower(modelo), lower(color), talla);
CREATE INDEX ix_calzado_catalogo
  ON calzado (marca, modelo) WHERE activo AND visible_catalogo;

-- ─────────────────────────── 5. existencias_sucursal ───────────────────────────

CREATE TABLE existencias_sucursal (
  id              UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  sucursal_id     UUID         NOT NULL REFERENCES sucursales (id),
  calzado_id      UUID         NOT NULL REFERENCES calzado (id),
  cantidad        INTEGER      NOT NULL DEFAULT 0,
  actualizado_en  TIMESTAMPTZ  NOT NULL DEFAULT now(),
  -- Defensa final contra sobreventa: el motor rechaza cualquier saldo negativo.
  CONSTRAINT ck_existencias_cantidad      CHECK (cantidad >= 0),
  CONSTRAINT uq_existencias_sucursal_sku  UNIQUE (sucursal_id, calzado_id)
);

CREATE INDEX ix_existencias_calzado ON existencias_sucursal (calzado_id);

-- ─────────────────────────────── 6. historial_precios ───────────────────────────────

CREATE TABLE historial_precios (
  id                      UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
  calzado_id              UUID           NOT NULL REFERENCES calzado (id),
  usuario_id              UUID           NOT NULL REFERENCES empleados (id),
  sucursal_id             UUID           REFERENCES sucursales (id),
  precio_anterior         NUMERIC(10,2)  NOT NULL,
  precio_nuevo            NUMERIC(10,2)  NOT NULL,
  precio_minimo_anterior  NUMERIC(10,2),
  precio_minimo_nuevo     NUMERIC(10,2)  NOT NULL,
  motivo                  VARCHAR(250)   NOT NULL,
  fecha                   TIMESTAMPTZ    NOT NULL DEFAULT now(),
  CONSTRAINT ck_historial_precios_positivos CHECK (
    precio_anterior > 0 AND precio_nuevo > 0 AND precio_minimo_nuevo > 0
    AND (precio_minimo_anterior IS NULL OR precio_minimo_anterior > 0)
  ),
  CONSTRAINT ck_historial_minimo_nuevo  CHECK (precio_minimo_nuevo <= precio_nuevo),
  CONSTRAINT ck_historial_motivo        CHECK (char_length(btrim(motivo)) >= 5)
);

CREATE INDEX ix_historial_precios_calzado ON historial_precios (calzado_id, fecha DESC);

-- ─────────────────────────────── 7. ventas y detalle_ventas ───────────────────────────────

CREATE TABLE ventas (
  id                      UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
  folio                   VARCHAR(30)    NOT NULL,
  sucursal_id             UUID           NOT NULL REFERENCES sucursales (id),
  vendedor_id             UUID           NOT NULL REFERENCES empleados (id),
  cliente_id              UUID           REFERENCES clientes (id),
  metodo_pago             VARCHAR(20)    NOT NULL,
  subtotal                NUMERIC(10,2)  NOT NULL,
  descuento               NUMERIC(10,2)  NOT NULL DEFAULT 0,
  total                   NUMERIC(10,2)  NOT NULL,
  estado                  VARCHAR(12)    NOT NULL DEFAULT 'COMPLETADA',
  operacion_offline_uuid  UUID,
  fecha                   TIMESTAMPTZ    NOT NULL DEFAULT now(),
  devuelta_en             TIMESTAMPTZ,
  devuelta_por            UUID           REFERENCES empleados (id),
  motivo_devolucion       VARCHAR(250),
  CONSTRAINT uq_ventas_folio             UNIQUE (folio),
  CONSTRAINT uq_ventas_operacion_offline UNIQUE (operacion_offline_uuid),
  CONSTRAINT ck_ventas_folio             CHECK (folio ~ '^V-[A-Z0-9]{2,6}-[0-9]{8}-[0-9]{4,}$'),
  CONSTRAINT ck_ventas_metodo_pago       CHECK (metodo_pago IN ('EFECTIVO', 'TRANSFERENCIA', 'TERMINAL_EXTERNA')),
  CONSTRAINT ck_ventas_estado            CHECK (estado IN ('COMPLETADA', 'DEVUELTA')),
  CONSTRAINT ck_ventas_montos            CHECK (subtotal >= 0 AND descuento >= 0 AND descuento <= subtotal),
  CONSTRAINT ck_ventas_total             CHECK (total = subtotal - descuento),
  -- La devolución (total, una sola vez) deja rastro completo.
  CONSTRAINT ck_ventas_devolucion CHECK (
    (estado = 'COMPLETADA' AND devuelta_en IS NULL AND devuelta_por IS NULL AND motivo_devolucion IS NULL)
    OR
    (estado = 'DEVUELTA' AND devuelta_en IS NOT NULL AND devuelta_por IS NOT NULL AND motivo_devolucion IS NOT NULL)
  )
);

CREATE INDEX ix_ventas_sucursal_fecha ON ventas (sucursal_id, fecha DESC);
CREATE INDEX ix_ventas_vendedor_fecha ON ventas (vendedor_id, fecha DESC);
CREATE INDEX ix_ventas_cliente        ON ventas (cliente_id) WHERE cliente_id IS NOT NULL;
CREATE INDEX ix_ventas_devueltas      ON ventas (sucursal_id, devuelta_en) WHERE estado = 'DEVUELTA';

CREATE TABLE detalle_ventas (
  id              UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
  venta_id        UUID           NOT NULL REFERENCES ventas (id) ON DELETE CASCADE,
  calzado_id      UUID           NOT NULL REFERENCES calzado (id),
  cantidad        INTEGER        NOT NULL,
  precio_publico  NUMERIC(10,2)  NOT NULL,
  precio_final    NUMERIC(10,2)  NOT NULL,
  importe         NUMERIC(10,2)  NOT NULL,
  CONSTRAINT ck_detalle_cantidad      CHECK (cantidad > 0),
  CONSTRAINT ck_detalle_precios       CHECK (precio_publico > 0 AND precio_final > 0 AND precio_final <= precio_publico),
  CONSTRAINT ck_detalle_importe       CHECK (importe = precio_final * cantidad)
);

CREATE INDEX ix_detalle_ventas_venta   ON detalle_ventas (venta_id);
CREATE INDEX ix_detalle_ventas_calzado ON detalle_ventas (calzado_id);

-- ─────────────────────────────── 8. apartados y abonos_apartado ───────────────────────────────

CREATE TABLE apartados (
  id                      UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
  folio                   VARCHAR(30)    NOT NULL,
  cliente_id              UUID           NOT NULL REFERENCES clientes (id),
  sucursal_id             UUID           NOT NULL REFERENCES sucursales (id),
  calzado_id              UUID           NOT NULL REFERENCES calzado (id),
  vendedor_id             UUID           NOT NULL REFERENCES empleados (id),
  precio_total            NUMERIC(10,2)  NOT NULL,
  anticipo_minimo         NUMERIC(10,2)  NOT NULL,
  total_abonado           NUMERIC(10,2)  NOT NULL DEFAULT 0,
  saldo_restante          NUMERIC(10,2)  NOT NULL,
  estado                  VARCHAR(10)    NOT NULL DEFAULT 'VIGENTE',
  fecha_creacion          TIMESTAMPTZ    NOT NULL DEFAULT now(),
  fecha_limite            TIMESTAMPTZ,
  cancelado_en            TIMESTAMPTZ,
  motivo_cancelacion      VARCHAR(250),
  operacion_offline_uuid  UUID,
  CONSTRAINT uq_apartados_folio             UNIQUE (folio),
  CONSTRAINT uq_apartados_operacion_offline UNIQUE (operacion_offline_uuid),
  CONSTRAINT ck_apartados_folio             CHECK (folio ~ '^A-[A-Z0-9]{2,6}-[0-9]{8}-[0-9]{4,}$'),
  CONSTRAINT ck_apartados_estado            CHECK (estado IN ('VIGENTE', 'LIQUIDADO', 'CANCELADO')),
  CONSTRAINT ck_apartados_precio            CHECK (precio_total > 0),
  CONSTRAINT ck_apartados_anticipo          CHECK (anticipo_minimo > 0 AND anticipo_minimo <= precio_total),
  CONSTRAINT ck_apartados_abonado           CHECK (total_abonado >= 0 AND total_abonado <= precio_total),
  CONSTRAINT ck_apartados_saldo             CHECK (saldo_restante = precio_total - total_abonado),
  CONSTRAINT ck_apartados_fecha_limite      CHECK (fecha_limite IS NULL OR fecha_limite >= fecha_creacion),
  CONSTRAINT ck_apartados_liquidado         CHECK (estado <> 'LIQUIDADO' OR saldo_restante = 0),
  CONSTRAINT ck_apartados_cancelacion CHECK (
    (estado = 'CANCELADO' AND cancelado_en IS NOT NULL AND motivo_cancelacion IS NOT NULL)
    OR
    (estado <> 'CANCELADO' AND cancelado_en IS NULL AND motivo_cancelacion IS NULL)
  )
);

CREATE INDEX ix_apartados_sucursal_estado ON apartados (sucursal_id, estado, fecha_creacion DESC);
CREATE INDEX ix_apartados_cliente         ON apartados (cliente_id);
CREATE INDEX ix_apartados_calzado         ON apartados (calzado_id);

CREATE TABLE abonos_apartado (
  id                      UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
  apartado_id             UUID           NOT NULL REFERENCES apartados (id) ON DELETE CASCADE,
  monto                   NUMERIC(10,2)  NOT NULL,
  metodo_pago             VARCHAR(20)    NOT NULL,
  usuario_id              UUID           NOT NULL REFERENCES empleados (id),
  fecha                   TIMESTAMPTZ    NOT NULL DEFAULT now(),
  operacion_offline_uuid  UUID,
  CONSTRAINT uq_abonos_operacion_offline UNIQUE (operacion_offline_uuid),
  CONSTRAINT ck_abonos_monto             CHECK (monto > 0),
  CONSTRAINT ck_abonos_metodo_pago       CHECK (metodo_pago IN ('EFECTIVO', 'TRANSFERENCIA', 'TERMINAL_EXTERNA'))
);

CREATE INDEX ix_abonos_apartado ON abonos_apartado (apartado_id, fecha);
CREATE INDEX ix_abonos_fecha    ON abonos_apartado (fecha);

-- ─────────────────────────────── 9. movimientos_almacen ───────────────────────────────

CREATE TABLE movimientos_almacen (
  id                      UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  sucursal_id             UUID          NOT NULL REFERENCES sucursales (id),
  calzado_id              UUID          NOT NULL REFERENCES calzado (id),
  calzado_destino_id      UUID          REFERENCES calzado (id),
  usuario_id              UUID          NOT NULL REFERENCES empleados (id),
  tipo                    VARCHAR(12)   NOT NULL,
  cantidad                INTEGER       NOT NULL,
  motivo                  VARCHAR(250)  NOT NULL,
  fecha                   TIMESTAMPTZ   NOT NULL DEFAULT now(),
  operacion_offline_uuid  UUID,
  CONSTRAINT uq_movimientos_operacion_offline UNIQUE (operacion_offline_uuid),
  CONSTRAINT ck_movimientos_tipo     CHECK (tipo IN ('ENTRADA', 'MERMA', 'DANADO', 'CAMBIO_TALLA')),
  CONSTRAINT ck_movimientos_cantidad CHECK (cantidad > 0),
  CONSTRAINT ck_movimientos_motivo   CHECK (char_length(btrim(motivo)) >= 5),
  -- Solo CAMBIO_TALLA lleva calzado destino, y debe ser un SKU distinto.
  CONSTRAINT ck_movimientos_destino CHECK (
    (tipo = 'CAMBIO_TALLA' AND calzado_destino_id IS NOT NULL AND calzado_destino_id <> calzado_id)
    OR
    (tipo <> 'CAMBIO_TALLA' AND calzado_destino_id IS NULL)
  )
);

CREATE INDEX ix_movimientos_sucursal_fecha ON movimientos_almacen (sucursal_id, fecha DESC);
CREATE INDEX ix_movimientos_calzado        ON movimientos_almacen (calzado_id);

-- ─────────────────────────────── 10. traspasos ───────────────────────────────

CREATE TABLE traspasos (
  id                   UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  sucursal_origen_id   UUID          NOT NULL REFERENCES sucursales (id),
  sucursal_destino_id  UUID          NOT NULL REFERENCES sucursales (id),
  calzado_id           UUID          NOT NULL REFERENCES calzado (id),
  cantidad             INTEGER       NOT NULL,
  solicitante_id       UUID          NOT NULL REFERENCES empleados (id),
  autorizador_id       UUID          REFERENCES empleados (id),
  estado               VARCHAR(10)   NOT NULL DEFAULT 'PENDIENTE',
  motivo_rechazo       VARCHAR(250),
  fecha_solicitud      TIMESTAMPTZ   NOT NULL DEFAULT now(),
  fecha_resolucion     TIMESTAMPTZ,
  CONSTRAINT ck_traspasos_sucursales CHECK (sucursal_origen_id <> sucursal_destino_id),
  CONSTRAINT ck_traspasos_cantidad   CHECK (cantidad > 0),
  CONSTRAINT ck_traspasos_estado     CHECK (estado IN ('PENDIENTE', 'AUTORIZADO', 'RECHAZADO')),
  -- Auditoría: toda resolución registra quién y cuándo; el rechazo exige motivo.
  CONSTRAINT ck_traspasos_resolucion CHECK (
    (estado = 'PENDIENTE'  AND autorizador_id IS NULL     AND fecha_resolucion IS NULL     AND motivo_rechazo IS NULL)
    OR
    (estado = 'AUTORIZADO' AND autorizador_id IS NOT NULL AND fecha_resolucion IS NOT NULL AND motivo_rechazo IS NULL)
    OR
    (estado = 'RECHAZADO'  AND autorizador_id IS NOT NULL AND fecha_resolucion IS NOT NULL AND motivo_rechazo IS NOT NULL)
  ),
  CONSTRAINT ck_traspasos_fechas CHECK (fecha_resolucion IS NULL OR fecha_resolucion >= fecha_solicitud)
);

CREATE INDEX ix_traspasos_origen     ON traspasos (sucursal_origen_id, fecha_solicitud DESC);
CREATE INDEX ix_traspasos_destino    ON traspasos (sucursal_destino_id, fecha_solicitud DESC);
CREATE INDEX ix_traspasos_pendientes ON traspasos (fecha_solicitud) WHERE estado = 'PENDIENTE';

-- ─────────────────────────────── 11. cortes_caja ───────────────────────────────

CREATE TABLE cortes_caja (
  id                   UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
  sucursal_id          UUID           NOT NULL REFERENCES sucursales (id),
  usuario_id           UUID           NOT NULL REFERENCES empleados (id),
  -- Día de negocio calculado en America/Mexico_City.
  fecha_corte          DATE           NOT NULL,
  total_efectivo       NUMERIC(12,2)  NOT NULL DEFAULT 0,
  total_transferencia  NUMERIC(12,2)  NOT NULL DEFAULT 0,
  total_terminal       NUMERIC(12,2)  NOT NULL DEFAULT 0,
  total_abonos         NUMERIC(12,2)  NOT NULL DEFAULT 0,
  total_devoluciones   NUMERIC(12,2)  NOT NULL DEFAULT 0,
  total_neto           NUMERIC(12,2)  NOT NULL DEFAULT 0,
  numero_ventas        INTEGER        NOT NULL DEFAULT 0,
  cerrado_en           TIMESTAMPTZ    NOT NULL DEFAULT now(),
  CONSTRAINT uq_cortes_sucursal_dia UNIQUE (sucursal_id, fecha_corte),
  CONSTRAINT ck_cortes_totales CHECK (
    total_efectivo >= 0 AND total_transferencia >= 0 AND total_terminal >= 0
    AND total_abonos >= 0 AND total_devoluciones >= 0 AND numero_ventas >= 0
  ),
  CONSTRAINT ck_cortes_neto CHECK (
    total_neto = total_efectivo + total_transferencia + total_terminal + total_abonos - total_devoluciones
  )
);

-- ─────────────────────────────── 12. tokens_recuperacion ───────────────────────────────
-- Código temporal generado por un Dueño o Gerente y entregado en persona (hallazgo 7.9).

CREATE TABLE tokens_recuperacion (
  id            UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  empleado_id   UUID          NOT NULL REFERENCES empleados (id),
  token_hash    VARCHAR(100)  NOT NULL,
  generado_por  UUID          NOT NULL REFERENCES empleados (id),
  expira_en     TIMESTAMPTZ   NOT NULL,
  usado         BOOLEAN       NOT NULL DEFAULT FALSE,
  creado_en     TIMESTAMPTZ   NOT NULL DEFAULT now(),
  CONSTRAINT ck_tokens_expiracion CHECK (expira_en > creado_en)
);

CREATE INDEX ix_tokens_vigentes ON tokens_recuperacion (empleado_id, expira_en) WHERE NOT usado;

-- ─────────────────────────────── 13. sesiones ───────────────────────────────
-- Sesiones JWT verificables en el servidor: logout real y ventana deslizante de 15 min (7.1).

CREATE TABLE sesiones (
  jti            VARCHAR(64)   PRIMARY KEY,
  empleado_id    UUID          NOT NULL REFERENCES empleados (id),
  rol            VARCHAR(12)   NOT NULL,
  sucursal_id    UUID          REFERENCES sucursales (id),
  ultimo_acceso  TIMESTAMPTZ   NOT NULL DEFAULT now(),
  expira_en      TIMESTAMPTZ   NOT NULL,
  revocada       BOOLEAN       NOT NULL DEFAULT FALSE,
  creado_en      TIMESTAMPTZ   NOT NULL DEFAULT now(),
  CONSTRAINT ck_sesiones_rol        CHECK (rol IN ('DUENO', 'GERENTE', 'VENDEDOR', 'ALMACENISTA')),
  CONSTRAINT ck_sesiones_expiracion CHECK (expira_en > ultimo_acceso)
);

CREATE INDEX ix_sesiones_empleado_activas ON sesiones (empleado_id) WHERE NOT revocada;
CREATE INDEX ix_sesiones_expira_en        ON sesiones (expira_en);

-- ─────────────────────────────── 14. folios_consecutivos ───────────────────────────────
-- Respaldo del puerto `GeneradorFolio`: consecutivo atómico por sucursal, tipo y día de negocio.
-- Uso previsto dentro de la transacción de la venta o el apartado:
--   INSERT INTO folios_consecutivos (sucursal_id, tipo, dia, ultimo) VALUES ($1, $2, $3, 1)
--   ON CONFLICT (sucursal_id, tipo, dia) DO UPDATE SET ultimo = folios_consecutivos.ultimo + 1
--   RETURNING ultimo;

CREATE TABLE folios_consecutivos (
  sucursal_id  UUID         NOT NULL REFERENCES sucursales (id),
  tipo         VARCHAR(10)  NOT NULL,
  dia          DATE         NOT NULL,
  ultimo       INTEGER      NOT NULL,
  CONSTRAINT pk_folios_consecutivos PRIMARY KEY (sucursal_id, tipo, dia),
  CONSTRAINT ck_folios_tipo         CHECK (tipo IN ('VENTA', 'APARTADO')),
  CONSTRAINT ck_folios_ultimo       CHECK (ultimo > 0)
);

-- ─────────────────────────────── Triggers de auditoría ───────────────────────────────

CREATE TRIGGER tg_sucursales_actualizado_en
  BEFORE UPDATE ON sucursales FOR EACH ROW EXECUTE FUNCTION fn_tocar_actualizado_en();
CREATE TRIGGER tg_empleados_actualizado_en
  BEFORE UPDATE ON empleados FOR EACH ROW EXECUTE FUNCTION fn_tocar_actualizado_en();
CREATE TRIGGER tg_clientes_actualizado_en
  BEFORE UPDATE ON clientes FOR EACH ROW EXECUTE FUNCTION fn_tocar_actualizado_en();
CREATE TRIGGER tg_calzado_actualizado_en
  BEFORE UPDATE ON calzado FOR EACH ROW EXECUTE FUNCTION fn_tocar_actualizado_en();
CREATE TRIGGER tg_existencias_actualizado_en
  BEFORE UPDATE ON existencias_sucursal FOR EACH ROW EXECUTE FUNCTION fn_tocar_actualizado_en();
CREATE TRIGGER tg_configuracion_actualizado_en
  BEFORE UPDATE ON configuracion_sucursal FOR EACH ROW EXECUTE FUNCTION fn_tocar_actualizado_en();
