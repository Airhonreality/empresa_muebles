-- Siembra de los valores por defecto de las condiciones comerciales en `parametros` (editables en BD sin
-- tocar código). Los mismos valores están en DEFAULTS_PARAMETROS_CONDICIONES de
-- lib/propuesta/condiciones-comerciales.ts (último respaldo si la fila no existe).
-- Idempotente: ON CONFLICT no toca filas que ya existan, así que un valor editado después NO se pisa.
-- Grupo "condiciones_comerciales". Tipos: numerico para enteros, texto para textos y la lista JSON de abonos.
-- Porcentajes de abono por defecto: 50 / 25 / 25 (suman 100, validados en la app).
INSERT INTO "parametros" ("clave", "grupo", "tipo", "valor_numeric", "valor_texto", "unidad", "descripcion") VALUES
  ('condiciones_garantia_anios', 'condiciones_comerciales', 'numerico', 2, NULL, 'años', 'Garantía por defecto de la estructura modular (años).'),
  ('condiciones_dias_entrega', 'condiciones_comerciales', 'numerico', 49, NULL, 'días', 'Plazo de entrega por defecto (días calendario; se muestra en semanas hábiles).'),
  ('condiciones_abonos', 'condiciones_comerciales', 'texto', NULL, '[{"razon":"Anticipo al firmar contrato","porcentaje":50},{"razon":"Al iniciar instalación","porcentaje":25},{"razon":"Contra entrega y acta de satisfacción","porcentaje":25}]', NULL, 'Abonos por defecto: lista JSON de {razon, porcentaje}; los porcentajes deben sumar 100.'),
  ('condiciones_texto_garantia_modular', 'condiciones_comerciales', 'texto', NULL, 'Se garantiza {anios} por la estructura modular, lo que incluye: la calidad de armado de los cajones, los entrepaños, la alineación de puertas, frentes y fachadas, el afianzamiento de cantos y bordes de muebles, y la instalación de módulos empotrados.', NULL, 'Texto de garantía de la estructura modular. {anios} se reemplaza por la garantía resuelta.'),
  ('condiciones_texto_garantia_herrajes', 'condiciones_comerciales', 'texto', NULL, 'La garantía de los herrajes y accesorios la suministra cada proveedor específico según el proyecto.', NULL, 'Texto de garantía de herrajes y accesorios.')
ON CONFLICT ("clave") DO NOTHING;
