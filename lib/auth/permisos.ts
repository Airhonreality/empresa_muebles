// Matriz de permisos del ERP: DATOS, no lógica. La única regla de decisión vive en
// lib/auth/accion.ts (protegerAccion). Cada permiso corresponde a un área real del código
// (carpetas de lib/data/actions/ y app/erp/).
//
// La matriz rol→permiso está al final de este archivo (PERMISOS_POR_ROL).
import type { RolCanonico } from '@/lib/data/contracts'

export const PERMISOS = [
  'erp:acceso',
  'cotizador:leer', 'cotizador:escribir',
  'proyectos:leer', 'proyectos:escribir',
  'clientes:leer', 'clientes:escribir',
  'contratos:leer', 'contratos:escribir',
  'catalogo:leer', 'catalogo:escribir',
  'produccion:leer', 'produccion:escribir',
  'compras:leer', 'compras:escribir',
  'taller:leer', 'taller:escribir',
  'garantia:leer', 'garantia:escribir',
  'finanzas:leer', 'finanzas:escribir',
  'equipo:leer', 'equipo:escribir',
  'comercial:leer', 'comercial:escribir',
  'tienda:leer', 'tienda:escribir',
  'marketing:leer', 'marketing:escribir',
  'sistema:leer', 'sistema:escribir',
] as const

export type Permiso = (typeof PERMISOS)[number]

// MATRIZ rol → permiso (2026-12-05). Fuente: inventario de acciones lib/auth/inventario-acciones.json
// (cada permiso con las acciones que lo exigen) y los módulos lib/data/actions/*.ts.
// Decisiones de rol: ver arnes/planes/evidencia/DT-SEC-2.md. Pendiente de revisión del Supervisor.
// - admin: todos los permisos.
// - desarrollador: todos los permisos (rol técnico con el acceso que hoy tiene; decisión a revisar).
// - resto: erp:acceso (entrar al ERP) más solo los permisos de su área según el código.
// - sistema:* y equipo:escribir: solo admin (y desarrollador, por la decisión anterior).
// - marketing:*, tienda:* y equipo:leer/sistema:leer no tienen rol canónico dueño: solo admin y desarrollador.
// protegerAccion (lib/auth/accion.ts) no cambia: solo decide la lectura de esta matriz.
const ACCESO_ERP: Permiso = 'erp:acceso'
const TODOS: readonly Permiso[] = PERMISOS

export const PERMISOS_POR_ROL: Record<RolCanonico, readonly Permiso[]> = {
  admin: TODOS,
  desarrollador: TODOS,
  comercial: [
    ACCESO_ERP,
    'cotizador:leer', 'cotizador:escribir',
    'proyectos:leer', 'proyectos:escribir',
    'clientes:leer', 'clientes:escribir',
    'contratos:escribir',
    'catalogo:leer',
    'comercial:leer', 'comercial:escribir',
  ],
  compras: [ACCESO_ERP, 'compras:leer', 'compras:escribir'],
  taller: [
    ACCESO_ERP,
    'taller:leer', 'taller:escribir',
    'produccion:leer', 'produccion:escribir',
    'garantia:leer', 'garantia:escribir',
  ],
  finanzas: [ACCESO_ERP, 'finanzas:leer', 'finanzas:escribir'],
  supervisora_qa: [
    ACCESO_ERP,
    'produccion:leer', 'produccion:escribir',
    'garantia:leer', 'garantia:escribir',
  ],
}
