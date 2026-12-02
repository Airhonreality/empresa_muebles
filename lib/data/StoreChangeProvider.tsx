'use client'
// Bus de cambios de la base de datos para el árbol de componentes (reactividad multi-usuario).
// Reemplaza al store de datos (retirado): ya no hidrata ni mantiene un snapshot de datos. Cada pantalla
// lee sus datos por consultas TanStack Query escopadas; este provider solo avisa QUÉ tablas
// cambiaron, para que cada consulta se invalide con precisión (useInvalidarAlCambiarTablas y los
// *SnapBridge). Piezas:
//   1. Long-polling acotado + LISTEN/NOTIFY de Postgres (GET /api/reactividad/longpoll, que llama a
//      longPollVersionAction). Va por GET y no por server action para no bloquear las escrituras.
//   2. Pestaña líder (navigator.locks) + BroadcastChannel: solo la líder mantiene el long-poll
//      abierto y reparte las señales a sus hermanas.
//   3. Pausa por inactividad: sin actividad humana en ninguna pestaña durante IDLE_TIMEOUT_MS no se
//      abren long-polls; al volver la actividad se emite una señal conservadora (tablas vacías =
//      "pudo cambiar cualquier cosa") para no dejar puntos ciegos.
import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { fetchVersionTokenAction, type LongPollResult } from './actions/longpoll'

/** Última señal de cambio: tablas que dispararon NOTIFY (vacío = "todo pudo cambiar") y cuándo. */
export interface StoreChangeInfo {
  tablas: string[]
  at: number
}

const StoreChangeContext = createContext<StoreChangeInfo>({ tablas: [], at: 0 })

/** Long-poll por GET (ruta fuera de la cola de server actions). Lanza si la respuesta no es 200;
 *  el bucle del líder lo trata como fallo y reintenta. */
async function pedirLongPoll(version: string): Promise<LongPollResult> {
  const res = await fetch(`/api/reactividad/longpoll?version=${encodeURIComponent(version)}`, {
    cache: 'no-store',
    credentials: 'same-origin',
  })
  if (!res.ok) throw new Error(`long-poll HTTP ${res.status}`)
  return (await res.json()) as LongPollResult
}

const LEADER_LOCK_NAME = 'veta-erp-longpoll-leader'
const BROADCAST_CHANNEL_NAME = 'veta_erp_reactividad'
const IDLE_TIMEOUT_MS = 12 * 60 * 1000 // 12 min sin actividad humana (ninguna pestaña) -> pausa
const ACTIVITY_BROADCAST_THROTTLE_MS = 5000
const ACTIVITY_EVENTS = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'wheel', 'scroll'] as const

type BroadcastMessage =
  | { type: 'tables'; tablas: string[]; version: string }
  | { type: 'activity'; at: number }

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export function StoreChangeProvider({ children }: { children: React.ReactNode }) {
  const versionRef = useRef<string>('0')
  const [storeChange, setStoreChange] = useState<StoreChangeInfo>({ tablas: [], at: 0 })

  useEffect(() => {
    if (typeof window === 'undefined') return

    let cancelled = false
    let lastActivityAt = Date.now()
    let lastActivityBroadcastAt = 0

    const channel = 'BroadcastChannel' in window ? new BroadcastChannel(BROADCAST_CHANNEL_NAME) : null

    function emitir(tablas: string[], version: string): void {
      if (cancelled) return
      versionRef.current = version
      setStoreChange({ tablas, at: Date.now() })
      channel?.postMessage({ type: 'tables', tablas, version } satisfies BroadcastMessage)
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
        if (msg.type === 'tables') {
          if (cancelled) return
          versionRef.current = msg.version
          setStoreChange({ tablas: msg.tablas, at: Date.now() })
        } else if (msg.type === 'activity' && msg.at > lastActivityAt) {
          lastActivityAt = msg.at
        }
      }
    }

    // Punto de partida: solo fija la versión de referencia (sin emitir señal, no hubo cambio).
    // `conAviso` (al volver de una pausa) emite una señal conservadora porque pudo haber cambios
    // mientras esta pestaña no escuchaba.
    async function catchUp(conAviso: boolean): Promise<void> {
      try {
        const version = await fetchVersionTokenAction()
        if (cancelled) return
        if (conAviso) emitir([], version)
        else versionRef.current = version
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
      await catchUp(false)

      while (!cancelled) {
        const idleFor = Date.now() - lastActivityAt
        if (idleFor >= IDLE_TIMEOUT_MS) {
          // Nadie tocó nada en ninguna pestaña de este navegador: no abrimos long-poll.
          await waitForActivity()
          if (cancelled) return
          await catchUp(true)
          continue
        }

        try {
          const result = await pedirLongPoll(versionRef.current)
          if (cancelled) return
          if (result.changed) {
            emitir(result.tablas, result.version)
          } else {
            // Timeout sin cambios reales: se reabre de inmediato.
            versionRef.current = result.version
          }
        } catch (err) {
          console.error('Long-poll de reactividad falló, reintentando en unos segundos', err)
          await sleep(2000)
        }
      }
    }

    // Elección de pestaña líder: solo la pestaña que sostiene este lock corre el long-poll.
    // navigator.locks libera el lock cuando la pestaña se cierra o navega.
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
  }, [])

  return <StoreChangeContext.Provider value={storeChange}>{children}</StoreChangeContext.Provider>
}

/** Lee la última señal de cambio del bus global (tablas del NOTIFY + timestamp). Cada consulta
 * escopada la usa para invalidarse solo cuando cambian las tablas que lee. */
export function useStoreChange(): StoreChangeInfo {
  return useContext(StoreChangeContext)
}
