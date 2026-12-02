import { StoreChangeProvider } from '@/lib/data/StoreChangeProvider'

export const dynamic = 'force-dynamic'

// Bus de cambios de la base (NOTIFY) para las pantallas heredadas del ERP. Ya no hidrata un snapshot:
// cada pantalla lee sus datos por consultas TanStack Query escopadas.
export default function DatastoreLayout({ children }: { children: React.ReactNode }) {
  return <StoreChangeProvider>{children}</StoreChangeProvider>
}
