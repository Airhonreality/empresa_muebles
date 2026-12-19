---
titulo: Descuento comercial en una cotización
dueno: "area-cotizaciones"
revisado: 2026-12-19
permiso: cotizador:escribir
---

# Descuento comercial en una cotización

## Qué es

- El descuento comercial de un proyecto es un **monto en pesos, no negativo, sin tope por materiales**. Son pesos enteros (sin centavos). Se guarda en el campo `descuentoComercial` y se resta del subtotal como pesos.
- El servidor rechaza valores negativos, con decimales o que no sean un monto (por ejemplo -5, 1.5 o "diez mil") y no crea ni cambia nada.

## Quién puede aplicarlo

- Cualquier usuario que entra al ERP puede aplicar un descuento, con los permisos que ya tiene para editar la cotización. No se requiere rol admin.
- Si no se indica descuento, la cotización queda sin descuento (valor 0).

## Límite

- El descuento no puede ser mayor que el subtotal de conceptos de la cotización (materiales, mano de obra, costos operativos e imprevistos, más el ajuste), para que el total no quede negativo. Si el descuento es mayor, el servidor lo rechaza y no cambia nada.
- Si la cotización todavía no tiene conceptos, solo se valida que el monto sea no negativo. El tope se aplica cuando hay conceptos.
- En esta versión el asistente no aplica descuentos; se hace en el cotizador.

## Cómo se calcula

- Subtotal = materiales + mano de obra + costos operativos + imprevistos − descuento + ajuste. Cada concepto se redondea a pesos enteros antes de sumar.
- Total = subtotal + IVA.
