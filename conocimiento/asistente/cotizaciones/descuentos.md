---
titulo: Descuento comercial en una cotización
dueno: "area-cotizaciones"
revisado: 2026-12-19
permiso: cotizador:escribir
---

# Descuento comercial en una cotización

## Qué es

- El descuento comercial de un proyecto es un **porcentaje de 0 a 100**, con máximo 2 decimales. Se guarda en el campo `descuentoComercial`.
- El servidor rechaza cualquier valor fuera de ese rango (por ejemplo -5 o 150) y no crea ni cambia nada.

## Quién puede aplicarlo

- Cualquier usuario que entra al ERP puede aplicar un descuento, con los permisos que ya tiene para editar la cotización. No se requiere rol admin.
- Si no se indica descuento, la cotización queda sin descuento (valor 0).

## Límite

- El único límite es el rango 0 a 100. No hay tope por el total de materiales.
- En esta versión el asistente no aplica descuentos; se hace en el cotizador.

## Cómo se calcula

- Subtotal = materiales + mano de obra + costos operativos + imprevistos − descuento + ajuste. Cada concepto se redondea a pesos enteros antes de sumar.
- Total = subtotal + IVA.
- Pendiente de decisión: hoy el cálculo (`calcularTotalesCotizacion` en `lib/dinero/calculo.ts`) todavía resta el valor como pesos, no como porcentaje del subtotal. Hasta que se decida la fórmula, el total no aplica el porcentaje.
