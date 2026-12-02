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

// Garantía (WS-G2-2 lote 3): snapshot escopado de la pantalla ERP de garantía. Un solo nodo; el
// bridge invalida `all` cuando el NOTIFY toca casos, citas, módulos, OT, proyectos o clientes.
export const garantiaKeys = {
  all: ['garantia'] as const,
  snapshot: ['garantia', 'snapshot'] as const,
} as const

// Catálogo de acabados (WS-G2-2 lote 5, pantalla de administración): listado completo, sin snapshot.
export const catalogoAcabadosKeys = {
  all: ['catalogo-acabados'] as const,
  listado: ['catalogo-acabados', 'listado'] as const,
} as const

// Plantillas de espacio (catálogo, editor de plantilla y su editor de estancia; DEUDA-R, lote 6):
// variantes de una plantilla y contenido (grupos e ítems) de una variante. Toda escritura de
// plantilla invalida `all`, así que las dos consultas se refrescan juntas.
export const plantillasKeys = {
  all: ['plantillas'] as const,
  variantes: (plantillaId: string) => ['plantillas', 'variantes', plantillaId] as const,
  contenido: (plantillaEspacioId: string) => ['plantillas', 'contenido', plantillaEspacioId] as const,
} as const

// Herramientas, taller y atributos técnicos (WS-G2-2 lote 5): snapshots escopados por pantalla.
export const herramientasKeys = {
  all: ['herramientas'] as const,
  snapshot: ['herramientas', 'snapshot'] as const,
} as const

export const tallerKeys = {
  all: ['taller'] as const,
  snapshot: ['taller', 'snapshot'] as const,
} as const

export const atributosTecnicosKeys = {
  listado: ['atributos-tecnicos', 'listado'] as const,
} as const

// Compras y proveedores (lote 5): snapshot escopado de las pantallas de compras y proveedores.
export const comprasKeys = {
  all: ['compras'] as const,
  snapshot: ['compras', 'snapshot'] as const,
} as const

// Sesión del empleado (identidad, no dato de negocio).
export const sesionKeys = {
  usuario: ['sesion', 'usuario'] as const,
} as const

// Equipo (personas y roles) y finanzas en lote 5: snapshot de equipo.
export const equipoKeys = {
  all: ['equipo'] as const,
  snapshot: ['equipo', 'snapshot'] as const,
} as const

// Portafolio y pedidos web (lote 5): snapshots escopados de sus pantallas ERP.
export const portafolioKeys = {
  all: ['portafolio'] as const,
  snapshot: ['portafolio', 'snapshot'] as const,
} as const

export const pedidosWebKeys = {
  all: ['pedidos-web'] as const,
  snapshot: ['pedidos-web', 'snapshot'] as const,
} as const

// Tablero comercial, calidad y desarrollo (lote 5).
export const comercialKeys = {
  all: ['comercial'] as const,
  snapshot: ['comercial', 'snapshot'] as const,
} as const

export const calidadKeys = {
  all: ['calidad'] as const,
  detalle: (proyectoId: string) => ['calidad', proyectoId] as const,
} as const

export const desarrolloKeys = {
  all: ['desarrollo'] as const,
  detalle: (proyectoId: string) => ['desarrollo', proyectoId] as const,
} as const
// Catálogo, clientes y lista del cotizador: las claves viven aquí (módulo sin 'use client') y NO en los
// *-compat.tsx, que son Client Components. Los layouts de servidor las usan en prefetchQuery; si las
// importaran desde un módulo 'use client', Next entregaría una referencia de cliente y `.all` sería
// undefined: la query dehidratada llega sin queryKey y rompe la persistencia (query-provider.tsx).
export const catalogoKeys = { all: ['catalogo', 'snapshot'] as const } as const
export const clientesKeys = { all: ['clientes', 'snapshot'] as const } as const
export const cotizadorListaKeys = { all: ['cotizador-lista'] as const } as const
