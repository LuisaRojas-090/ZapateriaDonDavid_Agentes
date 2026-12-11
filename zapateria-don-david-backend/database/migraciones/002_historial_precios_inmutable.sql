-- =====================================================================================
-- Zapatería Don David · Migración 002: bitácora de precios inmutable (agente 05)
--
-- `historial_precios` es una bitácora de auditoría: solo admite INSERT. Cualquier UPDATE,
-- DELETE o TRUNCATE se rechaza en el motor, aunque venga de un cliente SQL ajeno a la API.
-- =====================================================================================

CREATE OR REPLACE FUNCTION fn_historial_precios_inmutable()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'historial_precios es inmutable: no se permite % sobre la bitácora de precios.', TG_OP
    USING ERRCODE = 'restrict_violation';
END;
$$;

CREATE TRIGGER tg_historial_precios_sin_update
  BEFORE UPDATE OR DELETE ON historial_precios
  FOR EACH ROW EXECUTE FUNCTION fn_historial_precios_inmutable();

CREATE TRIGGER tg_historial_precios_sin_truncate
  BEFORE TRUNCATE ON historial_precios
  FOR EACH STATEMENT EXECUTE FUNCTION fn_historial_precios_inmutable();
