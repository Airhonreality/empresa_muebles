import type { Metadata } from 'next'
import { ErpShell } from '@/components/veta/erp-shell'
import { QueryProvider } from '@/components/erp/query-provider'
import { ToastProvider } from '@/components/veta/toast-provider'
import { requireSesionEmpleado } from '@/lib/auth/session'
import { AsistenteProvider } from '@/components/asistente/AsistenteProvider'

export const metadata: Metadata = {
  title: 'ERP — Veta Dorada',
  robots: 'noindex, nofollow',
}

// Duración máxima de función para las páginas y acciones bajo /erp. El long-poll de reactividad (t-132)
// declara la suya en app/api/reactividad/longpoll/route.ts.
export const maxDuration = 25
export const dynamic = 'force-dynamic'

export default async function ErpLayout({ children }: { children: React.ReactNode }) {
  const sesion = await requireSesionEmpleado()
  return (
    <QueryProvider>
      <ToastProvider>
        <ErpShell usuario={sesion ? { nombre: sesion.nombre, rol: sesion.rol } : null}>{children}</ErpShell>
        {sesion && <AsistenteProvider puedeConfigurar={sesion.rol === 'admin'} />}
      </ToastProvider>
    </QueryProvider>
  )
}
