'use client'
// Provider de React Context para el store de datos (§3.1d, plan_f10_migracion.md;
// reactividad multi-usuario revisada en t-132 / m07b_reactividad_multiusuario.md).
// Reemplaza el singleton viejo de store.ts para el árbol de componentes cliente:
// - modo 'mock': construye createMockStore() una sola vez (idéntico al comportamiento anterior).
// - modo 'drizzle': recibe el snapshot inicial ya hidratado por el layout raíz (Server Component,
//   sin loading flicker) y mantiene la reactividad multi-usuario con tres piezas:
//   1. Long-polling acotado + LISTEN/NOTIFY de Postgres (GET /api/reactividad/longpoll) — reemplaza el
//      setInterval(3s) ciego de t-131, sin re-consultar la base en loop.
//   2. Elección de pestaña líder (navigator.locks) + BroadcastChannel — solo la pestaña líder
//      mantiene el long-poll abierto; reparte snapshots y señales de actividad a sus hermanas.
//   3. Pausa real por inactividad — sin actividad humana (en NINGUNA pestaña del navegador)
//      durante IDLE_TIMEOUT_MS, se deja de abrir long-polls hasta que vuelva actividad, y al
//      volver se hace un catch-up puntual antes de reabrir el ciclo.
import { createContext, useContext, useEffect, useRef, useState } from 'react'
import type { DataStore } from './contracts'
import type { StoreSnapshot } from './snapshot'
import { createMockStore } from './mock-store'
import { createDrizzleStore, type DrizzleStoreHandle } from './drizzle-impl'
import { fetchSnapshotAction, fetchSnapshotTablesAction, fetchVersionTokenAction } from './actions/hydrate'
import type { LongPollResult } from './longpoll'
import {
  updatesDesdeResultados,
  type SnapshotTableUpdate,
  type SnapshotTablesResponse,
} from './snapshot-tables'

const DataStoreContext = createContext<DataStore | null>(null)

// F1 (invalidación escopada por tabla): el bridge del cotizador necesita saber QUÉ tablas
// dispararon el último version++ para invalidar SOLO los queries escopados a ellas. El
// long-poll ahora devuelve las tablas del NOTIFY (payload "tabla:op" del trigger 0004);
// acá se propagan junto con el snapshot, tanto al aplicar localmente como por BroadcastChannel
// a las pestañas hermanas.
export interface StoreChangeInfo {
  tablas: string[]
  at: number
}
const StoreChangeContext = createContext<StoreChangeInfo>({ tablas: [], at: 0 })

const LEADER_LOCK_NAME = 'veta-erp-longpoll-leader'
const BROADCAST_CHANNEL_NAME = 'veta_erp_reactividad'
const IDLE_TIMEOUT_MS = 12 * 60 * 1000 // 12 min sin actividad humana (ninguna pestaña) -> pausa
const ACTIVITY_BROADCAST_THROTTLE_MS = 5000
const ACTIVITY_EVENTS = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'wheel', 'scroll'] as const

type BroadcastMessage =
  | { type: 'snapshot'; snapshot: StoreSnapshot; tablas: string[] }
  | { type: 'tables'; version: string; tablas: string[]; updates: SnapshotTableUpdate[] }
  | { type: 'activity'; at: number }

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function fetchDeltaConReintento(tablas: string[]): Promise<SnapshotTablesResponse | null> {
  for (let intento = 0; intento < 2; intento++) {
    try {
      return await fetchSnapshotTablesAction(tablas)
    } catch (error) {
      if (intento === 0) {
        await sleep(500)
        continue
      }
      console.error('Delta de reactividad falló, se usa el snapshot completo', error)
    }
  }
  return null
}

// Long-poll por GET, fuera de la cola de server actions de Next (ver lib/data/longpoll.ts).
async function longPollVersion(version: string): Promise<LongPollResult> {
  const res = await fetch(`/api/reactividad/longpoll?version=${encodeURIComponent(version)}`, { cache: 'no-store' })
  if (!res.ok) throw new Error(`long-poll HTTP ${res.status}`)
  return (await res.json()) as LongPollResult
}

export function DataStoreProvider({
  children,
  mode,
  initialSnapshot,
  eventOnly = false,
}: {
  children: React.ReactNode
  mode: 'mock' | 'drizzle'
  initialSnapshot?: StoreSnapshot
  eventOnly?: boolean
}) {
  const [handle] = useState<DrizzleStoreHandle>(() => {
    if (mode === 'drizzle' && initialSnapshot) {
      return createDrizzleStore(initialSnapshot)
    }
    return {
      store: createMockStore(),
      applySnapshot: () => {},
      applyTables: () => {},
    }
  })
  const versionRef = useRef<string>(initialSnapshot?.version ?? '0')
  const [storeChange, setStoreChange] = useState<StoreChangeInfo>(() => ({
    tablas: initialSnapshot ? [] : [],
    at: 0,
  }))

  useEffect(() => {
    if (mode !== 'drizzle') return
    if (typeof window === 'undefined') return

    let cancelled = false
    let lastActivityAt = Date.now()
    let lastActivityBroadcastAt = 0

    const channel = 'BroadcastChannel' in window ? new BroadcastChannel(BROADCAST_CHANNEL_NAME) : null

    function applyRemoteSnapshot(snapshot: StoreSnapshot, tablas: string[]): void {
      if (cancelled) return
      versionRef.current = snapshot.version
      handle.applySnapshot(snapshot)
      setStoreChange({ tablas, at: Date.now() })
    }

    function broadcastSnapshot(snapshot: StoreSnapshot, tablas: string[]): void {
      channel?.postMessage({ type: 'snapshot', snapshot, tablas } satisfies BroadcastMessage)
    }

    function broadcastTables(updates: SnapshotTableUpdate[], tablas: string[], version: string): void {
      channel?.postMessage({ type: 'tables', version, tablas, updates } satisfies BroadcastMessage)
    }

    function applyRemoteTables(updates: SnapshotTableUpdate[], tablas: string[], version: string): void {
      if (cancelled) return
      versionRef.current = version
      handle.applyTables(updates, version)
      setStoreChange({ tablas, at: Date.now() })
    }

    function onLocalActivity(): void {
      const now = Date.now()
      lastActivityAt = now
      if (now - lastActivityBroadcastAt > ACTIVITY_BROADCAST_THROTTLE_MS) {
        lastActivityBroadcastAt = now
        channel?.postMessage({ type: 'activity', at: now } satisfies BroadcastMessage)
      }
    }

    for (const evt of ACTIVITY_EVENTS) {
      window.addEventListener(evt, onLocalActivity, { passive: true })
    }

    if (channel) {
      channel.onmessage = (event: MessageEvent<BroadcastMessage>) => {
        const msg = event.data
        if (msg.type === 'snapshot') {
          applyRemoteSnapshot(msg.snapshot, msg.tablas)
        } else if (msg.type === 'tables') {
          applyRemoteTables(msg.updates, msg.tablas, msg.version)
        } else if (msg.type === 'activity' && msg.at > lastActivityAt) {
          lastActivityAt = msg.at
        }
      }
    }

    async function catchUp(): Promise<void> {
      if (eventOnly) {
        try {
          versionRef.current = await fetchVersionTokenAction()
        } catch (err) {
          console.error('No se pudo leer la versión inicial de reactividad', err)
        }
        return
      }
      // Deliberadamente incondicional: fetchVersionTokenAction() es una aproximación barata
      // que no cubre las 64 tablas de negocio (ver comentario en hydrate.ts), así que comparar
      // versiones acá podría saltarse un cambio real ocurrido en una tabla fuera de esa lista.
      // catchUp() solo corre en dos momentos poco frecuentes (arranque del líder, reanudar de
      // una pausa por inactividad) — el costo de traer el snapshot completo siempre es
      // aceptable ahí, a cambio de no tener puntos ciegos.
      try {
        const snapshot = await fetchSnapshotAction()
        if (cancelled) return
        versionRef.current = snapshot.version
        handle.applySnapshot(snapshot)
        // catchUp no tiene payload de NOTIFY (nunca hubo uno) → tablas desconocidas = []
        // (el bridge las trata como "relevante", comportamiento conservador sin punto ciego).
        setStoreChange({ tablas: [], at: Date.now() })
        broadcastSnapshot(snapshot, [])
      } catch (err) {
        console.error('Catch-up de reactividad falló, se reintenta en el próximo ciclo', err)
      }
    }

    function waitForActivity(): Promise<void> {
      return new Promise((resolve) => {
        const check = () => {
          if (cancelled || Date.now() - lastActivityAt < IDLE_TIMEOUT_MS) {
            resolve()
            return
          }
          setTimeout(check, 1000)
        }
        check()
      })
    }

    async function runLeaderLoop(): Promise<void> {
      // Al arrancar como líder (o al salir de una pausa) primero nos ponemos al día:
      // puede haber pasado cualquier cosa mientras esta pestaña no era líder o estaba pausada.
      await catchUp()

      while (!cancelled) {
        const idleFor = Date.now() - lastActivityAt
        if (idleFor >= IDLE_TIMEOUT_MS) {
          // Nadie tocó nada en ninguna pestaña de este navegador: no abrimos long-poll.
          // waitForActivity() solo usa timers locales, cero peticiones de red mientras espera.
          await waitForActivity()
          if (cancelled) return
          await catchUp()
          continue
        }

        try {
          const result = await longPollVersion(versionRef.current)
          if (cancelled) return
          if (result.changed) {
            const respuestaDelta =
              result.tablas.length > 0 ? await fetchDeltaConReintento(result.tablas) : null
            const delta = respuestaDelta ? updatesDesdeResultados(respuestaDelta.tablas) : null

            if (respuestaDelta && delta && !delta.requiereCompleto) {
              versionRef.current = respuestaDelta.version
              handle.applyTables(delta.updates, respuestaDelta.version)
              setStoreChange({ tablas: result.tablas, at: Date.now() })
              broadcastTables(delta.updates, result.tablas, respuestaDelta.version)
            } else {
              const snapshot = await fetchSnapshotAction()
              if (cancelled) return
              versionRef.current = snapshot.version
              handle.applySnapshot(snapshot)
              setStoreChange({ tablas: result.tablas, at: Date.now() })
              broadcastSnapshot(snapshot, result.tablas)
            }
          }
          // Si !result.changed, el long-poll volvió por timeout sin cambios reales: se
          // reabre de inmediato, sin esperar nada adicional.
        } catch (err) {
          console.error('Long-poll de reactividad falló, reintentando en unos segundos', err)
          await sleep(2000)
        }
      }
    }

    // Elección de pestaña líder: solo la pestaña que sostiene este lock corre el long-poll.
    // navigator.locks libera el lock automáticamente cuando la pestaña se cierra/navega —
    // otra pestaña en espera lo toma sola, sin protocolo custom de heartbeat.
    if ('locks' in navigator) {
      void navigator.locks
        .request(LEADER_LOCK_NAME, async () => {
          if (cancelled) return
          await runLeaderLoop()
        })
        .catch((err: unknown) => {
          if (!cancelled) console.error('No se pudo adquirir el lock de líder de reactividad', err)
        })
    } else {
      // Navegador sin soporte de navigator.locks: cada pestaña corre su propio long-poll.
      void runLeaderLoop()
    }

    return () => {
      cancelled = true
      for (const evt of ACTIVITY_EVENTS) {
        window.removeEventListener(evt, onLocalActivity)
      }
      if (channel) {
        channel.onmessage = null
        channel.close()
      }
    }
  }, [mode, handle, eventOnly])

  return (
    <DataStoreContext.Provider value={handle.store}>
      <StoreChangeContext.Provider value={storeChange}>{children}</StoreChangeContext.Provider>
    </DataStoreContext.Provider>
  )
}

export function useDataStoreContext(): DataStore {
  const store = useContext(DataStoreContext)
  if (!store) {
    throw new Error('useDataStore() se llamó fuera de <DataStoreProvider>. Envolvé el árbol en app/layout.tsx.')
  }
  return store
}

/** F1: lee la última señal de cambio del bus global (tablas del NOTIFY + timestamp). El
 * cotizador la usa para invalidar SOLO el server-state escopado a esas tablas. */
export function useStoreChange(): StoreChangeInfo {
  return useContext(StoreChangeContext)
}
