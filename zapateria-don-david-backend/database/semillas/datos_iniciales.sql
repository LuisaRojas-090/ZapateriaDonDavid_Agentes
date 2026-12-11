-- =====================================================================================
-- Zapatería Don David · Semillas iniciales (agente 03, Fase 2)
--
-- SOLO PARA DESARROLLO Y PRUEBAS. Se ejecuta con `npm run seed` dentro de una transacción
-- y es idempotente (ON CONFLICT DO NOTHING): correrla dos veces no duplica datos.
--
-- Usuarios de prueba (contraseña de los cuatro: DonDavid2026, bcrypt con 10 rondas):
--   DUENO        dueno@zapateriadondavid.test          (sin sucursal: alcance global)
--   GERENTE      gerente.centro@zapateriadondavid.test (Sucursal Centro)
--   VENDEDOR     vendedor.centro@zapateriadondavid.test (Sucursal Centro)
--   ALMACENISTA  almacen.centro@zapateriadondavid.test (Sucursal Centro)
--
-- Reglas comerciales PROVISIONALES (hallazgo 7.16): 10 % de rebaja máxima y 20 % de anticipo.
-- Los apartados vigentes ya descontaron su unidad reservada de `existencias_sucursal`.
-- Los UUID son fijos (v4 válidos) para que las pruebas puedan referenciarlos.
-- =====================================================================================

-- ─────────────────────────────── Sucursales ───────────────────────────────

INSERT INTO sucursales (id, clave, nombre, domicilio, telefono, whatsapp, horario, activa) VALUES
  ('11111111-1111-4111-8111-000000000001', 'CEN', 'Sucursal Centro',
   'Av. Juárez 120, Col. Centro', '5551000001', '525551000001',
   'Lunes a sábado de 10:00 a 20:00; domingo de 11:00 a 17:00', TRUE),
  ('11111111-1111-4111-8111-000000000002', 'NTE', 'Sucursal Norte',
   'Blvd. de los Insurgentes 845, Col. Lindavista', '5551000002', '525551000002',
   'Lunes a sábado de 10:00 a 20:00', TRUE),
  ('11111111-1111-4111-8111-000000000003', 'SUR', 'Sucursal Sur',
   'Calz. de Tlalpan 2310, Col. Coapa', '5551000003', '525551000003',
   'Lunes a domingo de 10:00 a 21:00', TRUE),
  ('11111111-1111-4111-8111-000000000004', 'OTE', 'Sucursal Oriente',
   'Av. Ignacio Zaragoza 1500, Col. Juan Escutia', '5551000004', NULL,
   'Martes a domingo de 11:00 a 19:00', TRUE)
ON CONFLICT DO NOTHING;

-- ─────────────────────────────── Empleados (uno por rol) ───────────────────────────────

INSERT INTO empleados (id, nombre_completo, correo, password_hash, telefono, rol, sucursal_id, activo) VALUES
  ('22222222-2222-4222-8222-000000000001', 'David Ramírez Ortega', 'dueno@zapateriadondavid.test',
   '$2b$10$sxVgFj1kodvYSLYtJJcGReAzKFm9QGFVJRf5MEWbJ2ZlZkfO2Kspa', '5552000001', 'DUENO', NULL, TRUE),
  ('22222222-2222-4222-8222-000000000002', 'Laura Méndez Castillo', 'gerente.centro@zapateriadondavid.test',
   '$2b$10$sxVgFj1kodvYSLYtJJcGReAzKFm9QGFVJRf5MEWbJ2ZlZkfO2Kspa', '5552000002', 'GERENTE',
   '11111111-1111-4111-8111-000000000001', TRUE),
  ('22222222-2222-4222-8222-000000000003', 'Jorge Salinas Vega', 'vendedor.centro@zapateriadondavid.test',
   '$2b$10$sxVgFj1kodvYSLYtJJcGReAzKFm9QGFVJRf5MEWbJ2ZlZkfO2Kspa', '5552000003', 'VENDEDOR',
   '11111111-1111-4111-8111-000000000001', TRUE),
  ('22222222-2222-4222-8222-000000000004', 'Marco Torres Luna', 'almacen.centro@zapateriadondavid.test',
   '$2b$10$sxVgFj1kodvYSLYtJJcGReAzKFm9QGFVJRf5MEWbJ2ZlZkfO2Kspa', '5552000004', 'ALMACENISTA',
   '11111111-1111-4111-8111-000000000001', TRUE)
ON CONFLICT DO NOTHING;

-- ─────────────────────────── Reglas comerciales por sucursal ───────────────────────────

INSERT INTO configuracion_sucursal (sucursal_id, pct_max_descuento, pct_anticipo_minimo, actualizado_por)
SELECT id, 10, 20, '22222222-2222-4222-8222-000000000001'
FROM sucursales
WHERE id IN (
  '11111111-1111-4111-8111-000000000001', '11111111-1111-4111-8111-000000000002',
  '11111111-1111-4111-8111-000000000003', '11111111-1111-4111-8111-000000000004'
)
ON CONFLICT DO NOTHING;

-- ─────────────────────────────── Clientes ───────────────────────────────

INSERT INTO clientes (id, nombre_completo, telefono, observaciones) VALUES
  ('33333333-3333-4333-8333-000000000001', 'María Fernanda López Díaz', '5553000001',
   'Prefiere que le avisen por WhatsApp.'),
  ('33333333-3333-4333-8333-000000000002', 'Roberto Aguilar Peña', '5553000002', NULL),
  ('33333333-3333-4333-8333-000000000003', 'Ana Sofía Cruz Morales', '5553000003',
   'Cliente frecuente de calzado escolar.')
ON CONFLICT DO NOTHING;

-- ─────────────────────────────── Catálogo de calzado ───────────────────────────────

INSERT INTO calzado (id, marca, modelo, color, talla, costo_adquisicion, precio_publico, precio_minimo,
                     precio_fijo, en_oferta, visible_catalogo, descripcion) VALUES
  -- Oxford de vestir (3 tallas).
  ('44444444-4444-4444-8444-000000000001', 'Pasos Firmes', 'Oxford Clásico', 'Negro', 26.0, 700.00, 1399.00, 1250.00,
   FALSE, FALSE, TRUE, 'Oxford de piel con suela antiderrapante.'),
  ('44444444-4444-4444-8444-000000000002', 'Pasos Firmes', 'Oxford Clásico', 'Negro', 27.0, 700.00, 1399.00, 1250.00,
   FALSE, FALSE, TRUE, 'Oxford de piel con suela antiderrapante.'),
  ('44444444-4444-4444-8444-000000000003', 'Pasos Firmes', 'Oxford Clásico', 'Negro', 28.0, 700.00, 1399.00, 1250.00,
   FALSE, FALSE, TRUE, 'Oxford de piel con suela antiderrapante.'),
  -- Zapatilla en oferta (2 tallas).
  ('44444444-4444-4444-8444-000000000004', 'Brisa', 'Zapatilla Lía', 'Nude', 23.0, 420.00, 899.00, 799.00,
   FALSE, TRUE, TRUE, 'Zapatilla de tacón medio, plantilla acolchada.'),
  ('44444444-4444-4444-8444-000000000005', 'Brisa', 'Zapatilla Lía', 'Nude', 24.0, 420.00, 899.00, 799.00,
   FALSE, TRUE, TRUE, 'Zapatilla de tacón medio, plantilla acolchada.'),
  -- Tenis de precio fijo: precio_minimo = precio_publico (sin rebaja).
  ('44444444-4444-4444-8444-000000000006', 'Urbano', 'Tenis Run 2', 'Blanco', 25.0, 550.00, 999.00, 999.00,
   TRUE, FALSE, TRUE, 'Tenis ligero para uso diario.'),
  ('44444444-4444-4444-8444-000000000007', 'Urbano', 'Tenis Run 2', 'Blanco', 26.0, 550.00, 999.00, 999.00,
   TRUE, FALSE, TRUE, 'Tenis ligero para uso diario.'),
  ('44444444-4444-4444-8444-000000000008', 'Urbano', 'Tenis Run 2', 'Blanco', 27.0, 550.00, 999.00, 999.00,
   TRUE, FALSE, TRUE, 'Tenis ligero para uso diario.'),
  -- Bota en medias tallas.
  ('44444444-4444-4444-8444-000000000009', 'Don David', 'Bota Vaquera', 'Café', 26.5, 1100.00, 2299.00, 1999.00,
   FALSE, FALSE, TRUE, 'Bota vaquera de piel hecha a mano.'),
  ('44444444-4444-4444-8444-000000000010', 'Don David', 'Bota Vaquera', 'Café', 27.5, 1100.00, 2299.00, 1999.00,
   FALSE, FALSE, TRUE, 'Bota vaquera de piel hecha a mano.'),
  -- Escolar aún oculto en el catálogo web.
  ('44444444-4444-4444-8444-000000000011', 'Pequeños Pasos', 'Escolar Velcro', 'Negro', 18.0, 280.00, 549.00, 499.00,
   FALSE, FALSE, FALSE, 'Zapato escolar con cierre de velcro.'),
  ('44444444-4444-4444-8444-000000000012', 'Pequeños Pasos', 'Escolar Velcro', 'Negro', 20.0, 280.00, 549.00, 499.00,
   FALSE, FALSE, FALSE, 'Zapato escolar con cierre de velcro.')
ON CONFLICT DO NOTHING;

-- ─────────────────────────────── Existencias por sucursal ───────────────────────────────
-- Matriz: una fila por SKU con las unidades de Centro, Norte, Sur y Oriente.

INSERT INTO existencias_sucursal (sucursal_id, calzado_id, cantidad)
SELECT s.sucursal_id::uuid, m.calzado_id::uuid, s.cantidad
FROM (VALUES
  ('44444444-4444-4444-8444-000000000001', 4, 3, 2, 1),
  ('44444444-4444-4444-8444-000000000002', 0, 5, 2, 1),
  ('44444444-4444-4444-8444-000000000003', 2, 1, 0, 1),
  ('44444444-4444-4444-8444-000000000004', 6, 2, 3, 0),
  ('44444444-4444-4444-8444-000000000005', 4, 2, 3, 2),  -- Centro: 5 − 1 reservada (apartado 2)
  ('44444444-4444-4444-8444-000000000006', 8, 4, 5, 3),
  ('44444444-4444-4444-8444-000000000007', 10, 6, 6, 4),
  ('44444444-4444-4444-8444-000000000008', 7, 5, 4, 2),
  ('44444444-4444-4444-8444-000000000009', 1, 1, 2, 0),  -- Centro: 2 − 1 reservada (apartado 1)
  ('44444444-4444-4444-8444-000000000010', 0, 1, 3, 1),
  ('44444444-4444-4444-8444-000000000011', 12, 8, 10, 6),
  ('44444444-4444-4444-8444-000000000012', 9, 6, 7, 5)
) AS m (calzado_id, centro, norte, sur, oriente)
CROSS JOIN LATERAL (VALUES
  ('11111111-1111-4111-8111-000000000001', m.centro),
  ('11111111-1111-4111-8111-000000000002', m.norte),
  ('11111111-1111-4111-8111-000000000003', m.sur),
  ('11111111-1111-4111-8111-000000000004', m.oriente)
) AS s (sucursal_id, cantidad)
ON CONFLICT (sucursal_id, calzado_id) DO NOTHING;

-- ─────────────────────────────── Historial de precios ───────────────────────────────

INSERT INTO historial_precios (id, calzado_id, usuario_id, sucursal_id, precio_anterior, precio_nuevo,
                               precio_minimo_anterior, precio_minimo_nuevo, motivo, fecha) VALUES
  ('88888888-8888-4888-8888-000000000001', '44444444-4444-4444-8444-000000000001',
   '22222222-2222-4222-8222-000000000002', '11111111-1111-4111-8111-000000000001',
   1299.00, 1399.00, 1150.00, 1250.00, 'Ajuste por aumento del proveedor.', '2026-11-20 10:15:00-06')
ON CONFLICT DO NOTHING;

-- ─────────────────────────────── Apartados vigentes ───────────────────────────────

INSERT INTO apartados (id, folio, cliente_id, sucursal_id, calzado_id, vendedor_id, precio_total,
                       anticipo_minimo, total_abonado, saldo_restante, estado, fecha_creacion, fecha_limite) VALUES
  -- Bota Vaquera 26.5: anticipo 500 + abono 300 = 800 de 2299.
  ('55555555-5555-4555-8555-000000000001', 'A-CEN-20261201-0001',
   '33333333-3333-4333-8333-000000000001', '11111111-1111-4111-8111-000000000001',
   '44444444-4444-4444-8444-000000000009', '22222222-2222-4222-8222-000000000003',
   2299.00, 459.80, 800.00, 1499.00, 'VIGENTE', '2026-12-01 11:30:00-06', '2026-12-31 20:00:00-06'),
  -- Zapatilla Lía 24: anticipo 200 de 899.
  ('55555555-5555-4555-8555-000000000002', 'A-CEN-20261208-0001',
   '33333333-3333-4333-8333-000000000002', '11111111-1111-4111-8111-000000000001',
   '44444444-4444-4444-8444-000000000005', '22222222-2222-4222-8222-000000000003',
   899.00, 179.80, 200.00, 699.00, 'VIGENTE', '2026-12-08 17:45:00-06', '2027-01-07 20:00:00-06')
ON CONFLICT DO NOTHING;

INSERT INTO abonos_apartado (id, apartado_id, monto, metodo_pago, usuario_id, fecha) VALUES
  ('66666666-6666-4666-8666-000000000001', '55555555-5555-4555-8555-000000000001',
   500.00, 'EFECTIVO', '22222222-2222-4222-8222-000000000003', '2026-12-01 11:30:00-06'),
  ('66666666-6666-4666-8666-000000000002', '55555555-5555-4555-8555-000000000001',
   300.00, 'TRANSFERENCIA', '22222222-2222-4222-8222-000000000003', '2026-12-05 13:10:00-06'),
  ('66666666-6666-4666-8666-000000000003', '55555555-5555-4555-8555-000000000002',
   200.00, 'EFECTIVO', '22222222-2222-4222-8222-000000000003', '2026-12-08 17:45:00-06')
ON CONFLICT DO NOTHING;

-- Mantiene coherente el consecutivo de folios con los apartados sembrados.
INSERT INTO folios_consecutivos (sucursal_id, tipo, dia, ultimo) VALUES
  ('11111111-1111-4111-8111-000000000001', 'APARTADO', '2026-12-01', 1),
  ('11111111-1111-4111-8111-000000000001', 'APARTADO', '2026-12-08', 1)
ON CONFLICT DO NOTHING;

-- ─────────────────────────────── Traspasos pendientes ───────────────────────────────

INSERT INTO traspasos (id, sucursal_origen_id, sucursal_destino_id, calzado_id, cantidad,
                       solicitante_id, estado, fecha_solicitud) VALUES
  -- Centro no tiene Oxford 27; lo pide a Norte.
  ('77777777-7777-4777-8777-000000000001', '11111111-1111-4111-8111-000000000002',
   '11111111-1111-4111-8111-000000000001', '44444444-4444-4444-8444-000000000002', 2,
   '22222222-2222-4222-8222-000000000004', 'PENDIENTE', '2026-12-09 09:20:00-06'),
  -- Centro no tiene Bota 27.5; la pide a Sur.
  ('77777777-7777-4777-8777-000000000002', '11111111-1111-4111-8111-000000000003',
   '11111111-1111-4111-8111-000000000001', '44444444-4444-4444-8444-000000000010', 1,
   '22222222-2222-4222-8222-000000000002', 'PENDIENTE', '2026-12-09 16:05:00-06')
ON CONFLICT DO NOTHING;
