import {
  Contact,
  Calculator,
  BarChart3,
  ClipboardList,
  Receipt,
  Package,
  Palette,
  Building2,
} from 'lucide-react'

export interface NavItem {
  href: string
  label: string
  icon: React.ReactNode
}

export interface NavSection {
  title?: string
  items: NavItem[]
}

// Solo rutas con page.tsx real (foco núcleo: cotizador, catálogo, clientes, finanzas, proveedores).
export const ERP_NAV_SECTIONS: NavSection[] = [
  {
    items: [
      { href: '/erp/clientes', label: 'Clientes', icon: <Contact className="h-4 w-4" /> },
      { href: '/erp/cotizador', label: 'Cotizador', icon: <Calculator className="h-4 w-4" /> },
    ],
  },
  {
    title: 'Finanzas',
    items: [
      { href: '/erp/finanzas', label: 'Finanzas', icon: <BarChart3 className="h-4 w-4" /> },
      { href: '/erp/finanzas/obligaciones', label: 'Obligaciones', icon: <ClipboardList className="h-4 w-4" /> },
      { href: '/erp/finanzas/cuentas-cobro', label: 'Cuentas de cobro', icon: <Receipt className="h-4 w-4" /> },
    ],
  },
  {
    title: 'Catálogo',
    items: [
      { href: '/erp/catalogo', label: 'Catálogo', icon: <Package className="h-4 w-4" /> },
      { href: '/erp/catalogo/acabados', label: 'Acabados', icon: <Palette className="h-4 w-4" /> },
      { href: '/erp/proveedores', label: 'Proveedores', icon: <Building2 className="h-4 w-4" /> },
    ],
  },
]
