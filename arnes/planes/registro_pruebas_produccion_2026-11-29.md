# Registro de pruebas en producción — 2026-11-29

Registro obligatorio de toda fila creada o borrada en la base de producción durante el plan maestro de resolución de conflictos (`arnes/planes/plan_maestro_resolucion_conflictos.md`, §0.1).

## Constancia (§0.1)

Registrado por el Supervisor el 2026-11-29: las pruebas se hacen contra la base de producción porque las escrituras de prueba no son destructivas. Se acepta que se creen filas de prueba y que se borren después. Condiciones obligatorias:

1. Cada registro de prueba lleva la marca `PRUEBA-MCP-<AAAAMMDD>-<n>` en un campo de texto (nombre o descripción).
2. Cada identificador creado se anota en este archivo **antes** de confirmar la siguiente operación.
3. La limpieza borra **solo** por identificador de esta lista, nunca por filtro (`WHERE nombre LIKE ...` está prohibido).
4. Ningún script de prueba contiene `DROP`, `TRUNCATE`, `DELETE` sin `WHERE id = …`, ni `UPDATE` masivo.
5. Antes de borrar, se verifica que la fila tiene la marca; si no la tiene, no se borra y se reporta.

## Operaciones

Columnas: `fecha_hora` · `operacion` · `tabla` · `id` · `marca` · `estado` (`creado` / `borrado` / `verificado_cero`).

| fecha_hora | operacion | tabla | id | marca | estado |
|---|---|---|---|---|---|
