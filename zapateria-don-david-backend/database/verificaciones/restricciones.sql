-- =====================================================================================
-- Zapatería Don David · Verificación manual de restricciones (agente 03)
--
-- Uso (después de `npm run migrate` y `npm run seed`):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/verificaciones/restricciones.sql
--
-- Todo corre dentro de BEGIN … ROLLBACK: no modifica datos. Cada bloque intenta una
-- operación prohibida y falla con EXCEPTION si el motor NO la rechaza.
-- =====================================================================================

BEGIN;

-- 1. Stock negativo: ck_existencias_cantidad (cantidad >= 0).
DO $$
BEGIN
  UPDATE existencias_sucursal
     SET cantidad = cantidad - 1000
   WHERE sucursal_id = '11111111-1111-4111-8111-000000000001'
     AND calzado_id  = '44444444-4444-4444-8444-000000000001';
  RAISE EXCEPTION 'FALLO: se permitió dejar stock negativo';
EXCEPTION WHEN check_violation THEN
  RAISE NOTICE 'OK  stock negativo rechazado (ck_existencias_cantidad)';
END $$;

-- 2. Precio mínimo mayor que el público: ck_calzado_minimo_publico.
DO $$
BEGIN
  UPDATE calzado SET precio_minimo = precio_publico + 1
   WHERE id = '44444444-4444-4444-8444-000000000001';
  RAISE EXCEPTION 'FALLO: se permitió precio_minimo > precio_publico';
EXCEPTION WHEN check_violation THEN
  RAISE NOTICE 'OK  precio_minimo > precio_publico rechazado (ck_calzado_minimo_publico)';
END $$;

-- 3. SKU duplicado (marca + modelo + color + talla, sin distinguir mayúsculas).
DO $$
BEGIN
  INSERT INTO calzado (marca, modelo, color, talla, costo_adquisicion, precio_publico, precio_minimo)
  VALUES ('PASOS FIRMES', 'oxford clásico', 'negro', 26.0, 1, 10, 5);
  RAISE EXCEPTION 'FALLO: se permitió un SKU duplicado';
EXCEPTION WHEN unique_violation THEN
  RAISE NOTICE 'OK  SKU duplicado rechazado (uq_calzado_sku)';
END $$;

-- 4. Operación offline repetida: uq_ventas_operacion_offline.
DO $$
DECLARE
  v_uuid UUID := gen_random_uuid();
BEGIN
  INSERT INTO ventas (folio, sucursal_id, vendedor_id, metodo_pago, subtotal, descuento, total, operacion_offline_uuid)
  VALUES ('V-CEN-20261210-9001', '11111111-1111-4111-8111-000000000001',
          '22222222-2222-4222-8222-000000000003', 'EFECTIVO', 100, 0, 100, v_uuid);
  INSERT INTO ventas (folio, sucursal_id, vendedor_id, metodo_pago, subtotal, descuento, total, operacion_offline_uuid)
  VALUES ('V-CEN-20261210-9002', '11111111-1111-4111-8111-000000000001',
          '22222222-2222-4222-8222-000000000003', 'EFECTIVO', 100, 0, 100, v_uuid);
  RAISE EXCEPTION 'FALLO: se permitió repetir una operación offline';
EXCEPTION WHEN unique_violation THEN
  RAISE NOTICE 'OK  operación offline duplicada rechazada (uq_ventas_operacion_offline)';
END $$;

-- 5. Traspaso autorizado sin autorizador: ck_traspasos_resolucion.
DO $$
BEGIN
  UPDATE traspasos SET estado = 'AUTORIZADO', fecha_resolucion = now()
   WHERE id = '77777777-7777-4777-8777-000000000001';
  RAISE EXCEPTION 'FALLO: se autorizó un traspaso sin autorizador';
EXCEPTION WHEN check_violation THEN
  RAISE NOTICE 'OK  traspaso sin autorizador rechazado (ck_traspasos_resolucion)';
END $$;

-- 6. Saldo de apartado incoherente: ck_apartados_saldo.
DO $$
BEGIN
  UPDATE apartados SET total_abonado = total_abonado + 100
   WHERE id = '55555555-5555-4555-8555-000000000001';
  RAISE EXCEPTION 'FALLO: se permitió un saldo_restante incoherente';
EXCEPTION WHEN check_violation THEN
  RAISE NOTICE 'OK  saldo incoherente rechazado (ck_apartados_saldo)';
END $$;

-- 7. Empleado no-Dueño sin sucursal: ck_empleados_sucursal.
DO $$
BEGIN
  UPDATE empleados SET sucursal_id = NULL WHERE id = '22222222-2222-4222-8222-000000000003';
  RAISE EXCEPTION 'FALLO: se permitió un vendedor sin sucursal';
EXCEPTION WHEN check_violation THEN
  RAISE NOTICE 'OK  vendedor sin sucursal rechazado (ck_empleados_sucursal)';
END $$;

ROLLBACK;
