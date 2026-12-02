'use client'
import { useEffect, useState } from 'react'

/** Estado de conectividad del navegador (t-178, cierre del hueco de t-170: persistencia local).
 *  `navigator.onLine` es una señal imperfecta (no garantiza que Internet funcione, solo que hay
 *  una interfaz de red activa) pero es la única disponible sin hacer polling contra un servidor
 *  -- suficiente para avisar al usuario "no tenés señal" en vez de dejarlo adivinar por qué un
 *  cambio no se sincroniza. */
export function useConexion(): boolean {
  // El primer render es `true` en servidor y en cliente (hidratación idéntica). No se lee navigator.onLine en el
  // inicializador: Node >= 21 expone un global `navigator` SIN `onLine`, así que en SSR el valor era undefined
  // y el banner se renderizaba en el servidor pero no en el cliente. El valor real se lee al montar.
  const [online, setOnline] = useState(true)

  useEffect(() => {
    setOnline(navigator.onLine)
    const marcarOnline = () => setOnline(true)
    const marcarOffline = () => setOnline(false)
    window.addEventListener('online', marcarOnline)
    window.addEventListener('offline', marcarOffline)
    return () => {
      window.removeEventListener('online', marcarOnline)
      window.removeEventListener('offline', marcarOffline)
    }
  }, [])

  return online
}
