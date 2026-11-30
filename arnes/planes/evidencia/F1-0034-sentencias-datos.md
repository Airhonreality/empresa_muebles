# F1 — Sentencias de datos de 0034 (pendiente de decisión del director)

Archivo: `drizzle/v3/0034_grupos_contenedores.sql`. Estado: **no registrado** en `schema_migrations`.
Motivo: el verificador de línea base da `no_verificable` (objetos presentes: 36; sentencias de datos: 1).

## Sentencia de datos única

Línea 114 del archivo, `INSERT ... SELECT` sobre `contenedores_descriptivos`, con `ON CONFLICT ("espacio_variante_id") DO NOTHING`:

```sql
INSERT INTO "contenedores_descriptivos" ("espacio_variante_id", "descripcion", "fotosEspacio", "fotosDisenio", "fotosReferencia")
SELECT "id", "descripcion",
  COALESCE("fotosEspacio", '[]'::jsonb), COALESCE("fotosDisenio", '[]'::jsonb), COALESCE("fotosReferencia", '[]'::jsonb)
FROM "espacio_variantes"
WHERE "descripcion" IS NOT NULL
  OR COALESCE("fotosEspacio", '[]'::jsonb) <> '[]'::jsonb
  OR COALESCE("fotosDisenio", '[]'::jsonb) <> '[]'::jsonb
  OR COALESCE("fotosReferencia", '[]'::jsonb) <> '[]'::jsonb
ON CONFLICT ("espacio_variante_id") DO NOTHING;
```

El propio archivo indica que copia (no mueve) datos de `espacio_variantes` y que es re-ejecutable.

## Comprobación de efecto en producción (solo lectura, transacción READ ONLY)

Salida real del script de lectura (conteos):

```
contenedores_total                         147
contenedores_espacio (espacio_variante_id) 147
variantes_con_contenido                    139
variantes_sin_contenedor_con_contenido       0
```

Lectura: el efecto de la sentencia está presente. Toda variante con contenido tiene su contenedor. Sin embargo, esto no demuestra que la sentencia se haya ejecutado (podría haber sido copia manual), así que la decisión sigue siendo del director.

## Resolución

- **No se registra** con `marcar`. Pendiente de decisión del director.
- Con la línea base (`drizzle/v3/baseline/0001_linea_base_produccion.sql`, ver `M0-baseline.md`) el esquema de 0034 queda cubierto como estado, y el efecto de datos queda documentado aquí.
