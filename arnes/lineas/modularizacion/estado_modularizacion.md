# Estado — Línea de modularización

Actualizado: 2026-11-27.

## Qué se sabe
- Plan y axioma en `plan_modularizacion.md`.
- Auditoría de monstruos en curso (agente de solo lectura). Resultado se archivará en `archivo/auditoria_monstruos_2026-11-27.md`.
- Monstruo principal conocido: cotizador (`app/erp/(modern)/cotizador/[proyectoId]/page.tsx`, ~3.566 líneas). Dentro, `VarianteContenido` mide ~1.570 líneas.

## Qué está bloqueado
- Integración a `dev`: requiere checkpoint del Supervisor (dev = producción en Vercel).
- Extracción del editor de estancia del cotizador: requiere prueba en navegador antes de integrar.

## Próxima acción permitida
1. Recibir y revisar la auditoría de monstruos.
2. Crear el clon `../empresa_muebles_modular` y la rama `modularizacion/cotizador`.
3. Escribir pruebas de caracterización del cotizador antes de extraer.
