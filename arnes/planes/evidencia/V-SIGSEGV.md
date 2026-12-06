# V-SIGSEGV: medición del SIGSEGV intermitente de `m3-lote-concurrencia.integracion.ts` (riesgo 10)

**Fecha de medición:** 2026-12-05
**Commit medido:** `2b3eaf29` (rama `dev`, clon `/home/airhon/Proyectos/clones/verif-sigsegv`)
**Entorno:** Docker 29.10.1, imagen `postgres:18`, Node vía `npx tsx`, `node_modules` simbólico al del repo principal.

## Comando exacto

Cada corrida replica el mecanismo de `scripts/test-integracion.ts` (contenedor `postgres:18` efímero con `-p 127.0.0.1::5432`, espera de `SELECT 1` dos veces, `PRUEBA_INT_DATABASE_URL` apuntando al contenedor, destrucción con `docker rm -f` al final), pero para **un solo archivo**, no para la suite completa:

```bash
for n in $(seq 1 50); do
  /home/airhon/Proyectos/clones/verif-sigsegv-scripts/correr-una.sh $n lib/db/__pruebas__/m3-lote-concurrencia.integracion.ts
done
```

Dentro de `correr-una.sh`, la invocación del test es:
`PRUEBA_INT_DATABASE_URL=<url del contenedor> DATABASE_URL=<placeholder no conectable> npx tsx lib/db/__pruebas__/m3-lote-concurrencia.integracion.ts`

El placeholder de `DATABASE_URL` sigue la regla de AGENTS.md (solo satisface la construcción del cliente al importar). Ninguna corrida tocó producción ni `.env*`.

Se eligió correr solo el archivo (y no la suite completa) porque el criterio del riesgo 10 es la concurrencia de ese archivo. Cada corrida tardó ~7-10 s, así que el lote completo tardó ~6 min en secuencia.

Además se hizo una corrida de calibración (`0`, fuera del conteo de 50): exit 0, 7.3 s.

## Resultados: 50 corridas secuenciales, base efímera propia por corrida

Columnas: número, exit code, duración en segundos, `Segmentation`/139 presente (sí/no), última línea de salida.

| # | exit | s | seg/139 | última línea |
|---|---|---|---|---|
| 1 | 0 | 6.7 | no | ok DX-03 8 rondas ... (8 movimientos, saldo 1800036) |
| 2 | 0 | 6.6 | no | idem |
| 3 | 0 | 6.7 | no | idem |
| 4 | 0 | 7.6 | no | idem |
| 5 | 0 | 7.8 | no | idem |
| 6 | 0 | 7.7 | no | idem |
| 7 | 0 | 8.7 | no | idem |
| 8 | 0 | 7.0 | no | idem |
| 9 | 0 | 7.0 | no | idem |
| 10 | 0 | 7.7 | no | idem |
| 11 | 0 | 8.8 | no | idem |
| 12 | 0 | 9.3 | no | idem |
| 13 | 0 | 7.8 | no | idem |
| 14 | 0 | 7.7 | no | idem |
| 15 | 0 | 7.2 | no | idem |
| 16 | 0 | 6.8 | no | idem |
| 17 | 0 | 6.5 | no | idem |
| 18 | 0 | 7.4 | no | idem |
| 19 | 0 | 7.6 | no | idem |
| 20 | 0 | 7.8 | no | idem |
| 21 | 0 | 8.8 | no | idem |
| 22 | 0 | 8.9 | no | idem |
| 23 | 0 | 8.0 | no | idem |
| 24 | 0 | 7.1 | no | idem |
| 25 | 0 | 6.6 | no | idem |
| 26 | 0 | 9.2 | no | idem |
| 27 | 0 | 7.3 | no | idem |
| 28 | 0 | 7.3 | no | idem |
| 29 | 0 | 9.4 | no | idem |
| 30 | 0 | 8.9 | no | idem |
| 31 | 0 | 7.9 | no | idem |
| 32 | 0 | 8.0 | no | idem |
| 33 | 0 | 8.3 | no | idem |
| 34 | 0 | 9.1 | no | idem |
| 35 | 0 | 8.1 | no | idem |
| 36 | 0 | 7.9 | no | idem |
| 37 | 0 | 8.3 | no | idem |
| 38 | 0 | 8.3 | no | idem |
| 39 | 0 | 7.1 | no | idem |
| 40 | 0 | 7.0 | no | idem |
| 41 | 0 | 10.2 | no | idem |
| 42 | 0 | 9.2 | no | idem |
| 43 | 0 | 7.7 | no | idem |
| 44 | 0 | 9.4 | no | idem |
| 45 | 0 | 7.8 | no | idem |
| 46 | 0 | 8.8 | no | idem |
| 47 | 0 | 8.6 | no | idem |
| 48 | 0 | 9.4 | no | idem |
| 49 | 0 | 7.9 | no | idem |
| 50 | 0 | 7.7 | no | idem |

Fuente cruda: `/home/airhon/Proyectos/clones/verif-sigsegv-scripts/resultados.txt`; logs completos en `/home/airhon/Proyectos/clones/verif-sigsegv-scripts/logs/`.

## Conteo final

- **50/50 en verde** (exit 0 en las 50). 0 fallos, 0 exit 139, 0 "Segmentation" en los logs.
- Duración: mín 6.5 s, máx 10.2 s, media aproximada 8.1 s.

## Criterio de cierre

Según el criterio acordado (50/50 en verde => cerrar riesgo 10), **el resultado cumple el criterio**. Pero ver la sección "NO verificado": esta medición no reproduce el entorno de la corrida original que falló, así que **no basta por sí sola para cerrar el riesgo**; eso es decisión del Supervisor.

## Causa

No hubo fallos, así que no se identificó causa ni se propuso corrección. No se tocó código de producción.

## NO verificado

- **No se reprodujo el fallo original.** La corrida que cayó con 139 fue en el lote 6 con un código y entorno anteriores; esta medición es sobre el commit `2b3eaf29`. Un 0/50 no demuestra que el código de entonces esté libre de la causa.
- **No se corrió la suite completa** (`npm run test:integracion`); solo el archivo de concurrencia, con el mismo mecanismo de contenedor efímero por corrida. Un SIGSEGV que dependa de la interacción entre archivos no está cubierto.
- **Frecuencia baja:** 1 de 5 en la observación original es ~20%; 0 de 50 con ese rate tiene probabilidad aproximada de (0.8)^50 ≈ 1.4e-5 si la tasa fuera 20%. Si la tasa real fuera mucho menor (p. ej. 1 en 100 o menos), 50 corridas verdes no la descartan.
- **Entorno no equivalente:** el host, la versión de Node y la carga de CPU durante la corrida original no se reproducen.
- **No se midió el addon nativo** ni el cierre del pool en otras condiciones (no se intentó forzar carga concurrente adicional).
- **No se verificó si el código de la corrida original contenía el mismo archivo** (el historial de `m3-lote-concurrencia` no se auditó).
