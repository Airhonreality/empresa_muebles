import { StoreChangeProvider } from '@/lib/data/StoreChangeProvider'

export const dynamic = 'force-dynamic'

// Bus de cambios de la base (NOTIFY) para las pantallas del ERP. Las pantallas leen sus datos por consultas
// TanStack Query escopadas; este layout no carga datos.
export default function ModernLayout({ children }: { children: React.ReactNode }) {
  return <StoreChangeProvider>{children}</StoreChangeProvider>
}
