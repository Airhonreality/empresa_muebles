'use server'
// Long-polling con LISTEN/NOTIFY de Postgres (t-132, ver arnes/lineas/ola7/tecnico/m07b_reactividad_multiusuario.md).
// Reemplaza el setInterval(3s) ciego de t-131: en vez de "¿pasó algo? no." cada pocos segundos,
// esta acción se queda esperando (acotada a MAX_WAIT_MS) hasta que el trigger SQL de
// drizzle/v3/0004_veta_notify_trigger.sql avisa por el canal 'veta_changes', o hasta que
// expira el tiempo máximo — lo que ocurra primero.
import { sql } from 'drizzle-orm'
import { client, db } from '@/lib/db/client'
import { protegerAccion } from '@/lib/auth/accion'

// Acotado con margen bajo cualquier límite de duración de función de Vercel (Hobby/Pro).
// El límite real de la función se declara con `export const maxDuration` en app/layout.tsx
// (una función 'use server' no puede exportar nada que no sea una función async — Next.js lo
// rechaza en build). Verificar ese valor contra el límite configurado en el dashboard de Vercel
// antes de subir MAX_WAIT_MS.
const MAX_WAIT_MS = 20_000
const NOTIFY_DEBOUNCE_MS = 100

export interface LongPollResult {
  // true solo si se resolvió por un NOTIFY real del trigger (o por el chequeo puntual al
  // suscribirse) — el llamador SIEMPRE debe traer el snapshot completo en ese caso, sin
  // volver a comparar `version` contra nada. false = se agotó el tiempo de espera sin novedad.
  changed: boolean
  version: string
  // Tablas de negocio que dispararon NOTIFY en este ciclo (payload "tabla:op" del trigger
  // 0004). Vacío si el ciclo se resolvió por timeout o por el atajo de versión al
  // suscribirse (ocasiones en que NO hay payload). El consumidor lo usa para invalidar
  // SOLO los queries escopados a esas tablas (F1: fin del refetch global sobre el cotizador).
  tablas: string[]
}

/**
 * Espera hasta que el canal 'veta_changes' avise un cambio real (INSERT/UPDATE/DELETE en
 * cualquiera de las 64 tablas de negocio, vía el trigger de la migración 0004), o hasta
 * MAX_WAIT_MS. `version` viene de fetchVersionTokenAction() — una aproximación barata (no
 * cubre las 64 tablas, ver comentario en hydrate.ts) que solo se usa acá como atajo para no
 * esperar si algo ya cambió antes de suscribirse. La señal de verdad es `changed`: cuando es
 * true fue un NOTIFY real (o el atajo lo detectó), y el llamador debe refrescar sin condicionarlo
 * a comparar versiones — la comparación de versión NO alcanza para decidir esto por sí sola.
 * `tablas` (emitidas por el trigger en el payload, ej. "items_variante:UPDATE") permite al
 * llamador invalidar con precisión el server-state que realmente tocó el cambio.
 */
export const longPollVersionAction = protegerAccion({ permiso: "erp:acceso" }, async function longPollVersionAction(clientVersion: string, signal?: AbortSignal): Promise<LongPollResult> {
  return new Promise((resolve, reject) => {
    let settled = false
    let unlistenFn: (() => void) | undefined
    let flushTimer: ReturnType<typeof setTimeout> | undefined
    // Tablas notificadas en este ciclo. El trigger emite "TG_TABLE_NAME:TG_OP" por notify;
    // si llegan varios NOTIFY coalescidos antes de que el ciclo cierre, se acumulan todas.
    const tablas = new Set<string>()

    const timer = setTimeout(() => {
      void finish(tablas.size > 0)
    }, MAX_WAIT_MS)

    // Desconexión del navegador (cambio de ruta, cierre de pestaña): cerrar la suscripción LISTEN ya,
    // en vez de retener una conexión de Postgres hasta el timeout. Sin esto, cada navegación deja un
    // poll colgado y el pool del servidor se agota ("sorry, too many clients already").
    signal?.addEventListener('abort', () => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (flushTimer) clearTimeout(flushTimer)
      try {
        unlistenFn?.()
      } catch {
        // la conexión de listen ya pudo cerrarse; no es fatal
      }
      resolve({ changed: false, version: clientVersion, tablas: [] })
    }, { once: true })

    async function finish(changed: boolean) {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (flushTimer) clearTimeout(flushTimer)
      try {
        unlistenFn?.()
      } catch {
        // el cliente de postgres puede haber cerrado la conexión de listen ya — no es fatal
      }
      try {
        const version = await fetchVersionTokenAction()
        resolve({ changed, version, tablas: [...tablas] })
      } catch (err) {
        reject(err instanceof Error ? err : new Error(String(err)))
      }
    }

    client
      .listen('veta_changes', (payload: string) => {
        // payload del trigger 0004: "TG_TABLE_NAME:TG_OP" (ej. "items_variante:UPDATE").
        const tabla = payload?.split(':')[0]
        if (tabla) tablas.add(tabla)
        if (!settled && !flushTimer) {
          flushTimer = setTimeout(() => {
            void finish(true)
          }, NOTIFY_DEBOUNCE_MS)
        }
      })
      .then(async (sub) => {
        unlistenFn = () => { void sub.unlisten() }
        // Si ya se resolvió por timeout mientras se establecía la suscripción (timeout muy corto), cerrar y salir.
        if (settled) {
          unlistenFn()
          return
        }
        // Atajo: cubre cambios ocurridos entre la última versión conocida del cliente y el
        // momento en que la suscripción quedó activa. Es un best-effort (la aproximación de
        // fetchVersionTokenAction no cubre las 64 tablas) — si no detecta nada acá, cualquier
        // escritura real en cualquier tabla sigue disparando un NOTIFY genuino más adelante.
        const current = await fetchVersionTokenAction()
        if (current !== clientVersion) await finish(true)
      })
      .catch((err) => {
        if (!settled) {
          settled = true
          clearTimeout(timer)
          reject(err instanceof Error ? err : new Error(String(err)))
        }
      })
  })
});

// Versión barata de los datos de negocio (ver el comentario de la función). Lo usa el long-poll y el
// bus de cambios para fijar la versión de referencia.
export const fetchVersionTokenAction = protegerAccion({ permiso: "erp:acceso" }, async function fetchVersionTokenAction(): Promise<string> {
  // Query barata: MAX(updated_at) de proyectos (toca casi todo flujo de negocio) +
  // COUNT(*) de un puñado de tablas de alto volumen de escritura, sumados en una
  // sola fila. No es un hash exhaustivo de las 55 tablas (eso volvería el poll tan
  // caro como el snapshot completo) — es suficiente para detectar "algo cambió"
  // en la enorme mayoría de los flujos (cotizador, gates, finanzas, compras).
  const rows = await db.execute(sql`
    SELECT
      (SELECT COALESCE(MAX(updated_at), '1970-01-01'::timestamptz) FROM proyectos)::text AS max_updated,
      (
        (SELECT COUNT(*) FROM proyectos) + (SELECT COUNT(*) FROM espacio_variantes) +
        (SELECT COUNT(*) FROM items_variante) + (SELECT COUNT(*) FROM contratos) +
        (SELECT COUNT(*) FROM checks_produccion) + (SELECT COUNT(*) FROM novedades_criticas) +
        (SELECT COUNT(*) FROM schemas_proyecto) + (SELECT COUNT(*) FROM verificaciones) +
        (SELECT COUNT(*) FROM ordenes_compra) + (SELECT COUNT(*) FROM movimientos_financieros) +
        (SELECT COUNT(*) FROM instalaciones) + (SELECT COUNT(*) FROM casos_garantia)
      )::text AS total
  `)
  const row = rows[0] as { max_updated: string; total: string } | undefined
  return `${row?.max_updated ?? '0'}:${row?.total ?? '0'}`
});
