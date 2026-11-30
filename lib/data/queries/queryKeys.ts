// Claves de cache del server-state del cotizador (A6, plan_cotizador_tanstack_query.md §1 QueryKeys).
// Un solo nodo de cache por proyecto; los slices se derivan por select/useMemo, no como
// queries independientes (una cache para coherencia de página).

export const cotizadorKeys = {
  all: ['cotizador'] as const,
  detalle: (proyectoId: string) => ['cotizador', proyectoId] as const,
} as const

// Estado de publicación de la propuesta (decisión axiomática 2026-09-10, Decisión 2 — t-156):
// nodo de cache separado del snapshot del cotizador — no comparte staleTime/invalidación con
// items/espacios, cambia solo cuando alguien le da "Publicar"/"Crear nueva versión".
export const propuestaVersionKeys = {
  estadoPublicacion: (proyectoId: string) => ['propuesta-publicacion', proyectoId] as const,
  listado: (proyectoId: string) => ['propuesta-versiones', proyectoId] as const,
} as const

// Testimonios (Fase 2, primer piloto de migración fuera del DataStore legacy).
export const testimoniosKeys = {
  listado: ['testimonios'] as const,
} as const

// Galería / renders conceptuales (Fase 2, segunda pantalla migrada fuera del DataStore legacy).
export const rendersConceptualesKeys = {
  listado: ['renders-conceptuales'] as const,
} as const

// Catálogo de espacios arquitectónicos (Fase 2).
export const catalogoEspaciosKeys = {
  listado: ['catalogo-espacios-arquitectonicos'] as const,
} as const
// Finanzas (t-185): un solo nodo escopado — cuentas, movimientos y catálogos de apoyo.
// El bridge invalida `all` cuando el NOTIFY toca una tabla de finanzas.
export const finanzasKeys = {
  all: ['finanzas'] as const,
  snapshot: ['finanzas', 'snapshot'] as const,
} as const

// Ficha de proyecto (t-186): snapshot escopado del ciclo de producción del proyecto.
export const proyectoKeys = {
  detalle: (proyectoId: string) => ['proyecto', proyectoId] as const,
} as const

// Catálogo, clientes y lista del cotizador: las claves viven aquí (módulo sin 'use client') y NO en los
// *-compat.tsx, que son Client Components. Los layouts de servidor las usan en prefetchQuery; si las
// importaran desde un módulo 'use client', Next entregaría una referencia de cliente y `.all` sería
// undefined: la query dehidratada llega sin queryKey y rompe la persistencia (query-provider.tsx).
export const catalogoKeys = { all: ['catalogo', 'snapshot'] as const } as const
export const clientesKeys = { all: ['clientes', 'snapshot'] as const } as const
export const cotizadorListaKeys = { all: ['cotizador-lista'] as const } as const
