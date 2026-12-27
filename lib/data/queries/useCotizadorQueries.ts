// Hooks TanStack Query del cotizador (A6, plan_cotizador_tanstack_query.md §1 DESPUÉS).
// 'use client': useQuery sobre obtenerSnapshotCotizadorAction (una sola read action escopada)
// y useMutation a las Server Actions con onMutate optimista / onError rollback / onSettled
// invalidación selectiva. Nada de esto llama notify() ni dispara fetchSnapshotAction (64 tablas).
//
// Nota de escrituras: van directo a la Server Action + setQueryData (no al DataStore). La
// propagación cross-usuario sigue por la DB trigger → snap bridge invalida ['cotizador', id].
'use client'

import { useMutation, useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query'
import { useMutationOptGenerico, upsertPorId, eliminarPorId } from './factory'
import {
  crearProductoCatalogoAction,
  actualizarProductoCatalogoAction,
  actualizarProyectoAction,
  duplicarGrupoAction,
  actualizarContenedorDescriptivoGrupoAction,
  materializarPlantillaAction,
  insertarPlantillaEnVarianteAction,
} from '@/lib/data/actions/core'
import { crearProveedorAction } from '@/lib/data/actions/f6'
import { cambiarEtapaLeadAction, obtenerLeadDeProyectoAction } from '@/lib/data/actions/leads'
import { crearNotaReunionAction } from '@/lib/data/actions/core'
import { obtenerSnapshotCotizadorAction } from '@/lib/data/actions/lecturas-cotizador'
import {
  obtenerEstadoPublicacionPropuestaAction,
  listarVersionesPropuestaAction,
  type EstadoPublicacionPropuesta,
} from '@/lib/data/actions/public'
import type { PropuestaVersion } from '@/lib/data'
import { cotizadorKeys, leadProyectoKeys, propuestaVersionKeys } from './queryKeys'
import { encolarCotizador } from './outbox-cotizador'
import {
  agregarArtefacto,
  agregarEspacio,
  agregarItem,
  actualizarArtefacto,
  actualizarCliente,
  actualizarContrato,
  actualizarEspacio,
  actualizarItem,
  actualizarJornadas,
  actualizarProyecto,
  construirArtefactoOptimista,
  construirItemOptimista,
  eliminarEspacio,
  eliminarItem,
  revertirItem,
  revertirEspacio,
  revertirArtefacto,
  revertirProyecto,
  revertirCliente,
  revertirContrato,
  marcarEspacioActiva,
  upsertArtefacto,
  upsertCliente,
  upsertContrato,
  upsertEspacio,
  upsertItem,
  upsertProyecto,
  type InputArtefactoOptimista,
  type InputEspacioOptimista,
  type InputItemOptimista,
  fusionarPendientes,
  registrarItemPendiente,
  liberarItemPendiente,
  obtenerItemsPendientes,
} from './optimistic'
import type { CotizadorSnapshot } from './types'
import type { EspacioArtefacto, EspacioVariante, GrupoItem, ItemVariante, Proyecto, Cliente, Contrato, DatosContratoNuevo, DatosContratoEdicion, CatalogoAcabado, ProductoCatalogo, Proveedor, Lead } from '../contracts'

export function useCotizadorSnapshot(proyectoId: string) {
  return useQuery<CotizadorSnapshot>({
    queryKey: cotizadorKeys.detalle(proyectoId),
    queryFn: async () => {
      const snap = await obtenerSnapshotCotizadorAction(proyectoId)
      return fusionarPendientes(snap, obtenerItemsPendientes(proyectoId))
    },
    // El bridge invalida por tabla; 30 s evita refetch redundante al montar/navegar.
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    retry: 1,
    // Un refetch que momentáneamente no trae data (p.ej. tras GC de cache) NO debe vaciar la
    // pantalla — se queda con los datos anteriores hasta que llegan los nuevos.
    placeholderData: keepPreviousData,
  })
}

// --- Items (B2) ---

export function useCrearItemMutation(proyectoId: string) {
  return useMutationOptGenerico<CotizadorSnapshot, InputItemOptimista, ItemVariante>(
    cotizadorKeys.detalle(proyectoId),
    (input) =>
      encolarCotizador('crearItemAction', proyectoId, {
        id: input.id,
        varianteId: input.varianteId,
        catalogoId: input.catalogoId,
        cantidad: input.cantidad,
        precioUnitario: input.precioUnitario ?? '0',
        nombrePersonalizado: input.nombrePersonalizado,
        esReferencial: input.esReferencial,
        fuenteReferencial: input.fuenteReferencial,
        grupoReferencial: input.grupoReferencial,
        comentario: input.comentario,
        grupoItemId: input.grupoItemId,
        fotoUrl: input.fotoUrl,
        marca: input.marca,
        referencia: input.referencia,
        color: input.color,
        dimensiones: input.dimensiones,
        acabado: input.acabado,
        espesor: input.espesor,
        camposPersonalizados: input.camposPersonalizados,
      }),
    (snap, input) => agregarItem(snap, construirItemOptimista(input)),
    (snap, r) => upsertItem(snap, r),
    {
      onMutateExtra: (input) => registrarItemPendiente(proyectoId, construirItemOptimista(input)),
      onSettledExtra: (input) => liberarItemPendiente(proyectoId, input.id),
      revertirOptimista: (actual, input, previo) => revertirItem(actual, input.id, previo),
    },
  )
}

export function useActualizarItemMutation(proyectoId: string) {
  return useMutationOptGenerico<
    CotizadorSnapshot,
    { id: string; patch: Partial<Pick<ItemVariante, 'catalogoId' | 'cantidad' | 'precioUnitario' | 'nombrePersonalizado' | 'anulado' | 'esReferencial' | 'fuenteReferencial' | 'grupoReferencial' | 'comentario' | 'grupoItemId' | 'fotoUrl' | 'marca' | 'referencia' | 'color' | 'dimensiones' | 'acabado' | 'espesor' | 'camposPersonalizados'>> },
    ItemVariante | null
  >(
    cotizadorKeys.detalle(proyectoId),
    ({ id, patch }) => encolarCotizador('actualizarItemAction', proyectoId, id, patch),
    (snap, { id, patch }) => actualizarItem(snap, id, patch),
    (snap, r) => (r ? upsertItem(snap, r) : snap),
    { revertirOptimista: (actual, { id }, previo) => revertirItem(actual, id, previo) },
  )
}

export function useEliminarItemMutation(proyectoId: string) {
  return useMutationOptGenerico<CotizadorSnapshot, { id: string }, boolean>(
    cotizadorKeys.detalle(proyectoId),
    ({ id }) => encolarCotizador('eliminarItemAction', proyectoId, id),
    (snap, { id }) => eliminarItem(snap, id),
    undefined,
    {
      invalidarSiempre: true,
      revertirOptimista: (actual, { id }, previo) => revertirItem(actual, id, previo),
    },
  )
}

// --- Espacios / variantes (B3) ---

export function useCrearEspacioMutation(proyectoId: string) {
  return useMutationOptGenerico<CotizadorSnapshot, InputEspacioOptimista, EspacioVariante>(
    cotizadorKeys.detalle(proyectoId),
    (input) =>
      encolarCotizador('crearEspacioAction', proyectoId, {
        id: input.id,
        proyectoId,
        nombreEspacio: input.nombreEspacio,
        nombreVariante: input.nombreVariante,
        tipoEspacio: input.tipoEspacio,
        descripcion: input.descripcion,
        visibleEnPropuestaPublica: input.visibleEnPropuestaPublica,
        orden: input.orden,
        jornadasDesarrolloTecnico: input.jornadasDesarrolloTecnico,
        jornadasEnsamblajeTaller: input.jornadasEnsamblajeTaller,
        jornadasInstalacionObra: input.jornadasInstalacionObra,
      }),
    (snap, input) => agregarEspacio(snap, { ...input, proyectoId }),
    (snap, r) => upsertEspacio(snap, r),
    { revertirOptimista: (actual, input, previo) => revertirEspacio(actual, input.id, previo) },
  )
}

export function useActualizarEspacioMutation(proyectoId: string) {
  return useMutationOptGenerico<
    CotizadorSnapshot,
    { id: string; patch: Partial<Pick<EspacioVariante, 'nombreEspacio' | 'nombreVariante' | 'tipoEspacio' | 'descripcion' | 'activa' | 'visibleEnPropuestaPublica' | 'fotosEspacio' | 'fotosDisenio' | 'fotosReferencia' | 'imagenesEspacio' | 'imagenesDisenio' | 'imagenesReferencia'>> },
    EspacioVariante | null
  >(
    cotizadorKeys.detalle(proyectoId),
    ({ id, patch }) => encolarCotizador('actualizarEspacioAction', proyectoId, id, patch),
    (snap, { id, patch }) => actualizarEspacio(snap, id, patch),
    (snap, r) => (r ? upsertEspacio(snap, r) : snap),
    // Autoguardado de "Detalles del espacio": serializa todas las escrituras de espacios para
    // que un rename y un autosave concurrentes no se pisen (última llamada gana, en orden).
    { revertirOptimista: (actual, { id }, previo) => revertirEspacio(actual, id, previo), scopeId: 'escritura-espacios' },
  )
}

export function useMarcarEspacioActivaMutation(proyectoId: string) {
  return useMutationOptGenerico<CotizadorSnapshot, { id: string }, EspacioVariante | null>(
    cotizadorKeys.detalle(proyectoId),
    ({ id }) => encolarCotizador('marcarActivaEspacioAction', proyectoId, id),
    (snap, { id }) => marcarEspacioActiva(snap, id),
    (snap, r) => (r ? upsertEspacio(snap, r) : snap),
    { revertirOptimista: (actual, { id }, previo) => revertirEspacio(actual, id, previo) },
  )
}

export function useEliminarEspacioMutation(proyectoId: string) {
  return useMutationOptGenerico<CotizadorSnapshot, { id: string }, boolean>(
    cotizadorKeys.detalle(proyectoId),
    ({ id }) => encolarCotizador('eliminarEspacioAction', proyectoId, id),
    (snap, { id }) => eliminarEspacio(snap, id),
    undefined,
    { invalidarSiempre: true },
  )
}

export function useActualizarJornadasMutation(proyectoId: string) {
  return useMutationOptGenerico<
    CotizadorSnapshot,
    { id: string; jornadas: { jornadasDesarrolloTecnico: string; jornadasEnsamblajeTaller: string; jornadasInstalacionObra: string } },
    EspacioVariante | null
  >(
    cotizadorKeys.detalle(proyectoId),
    ({ id, jornadas }) => encolarCotizador('actualizarJornadasAction', proyectoId, id, jornadas),
    (snap, { id, jornadas }) => actualizarJornadas(snap, id, jornadas),
    (snap, r) => (r ? upsertEspacio(snap, r) : snap),
    { revertirOptimista: (actual, { id }, previo) => revertirEspacio(actual, id, previo) },
  )
}

export function useDuplicarEspacioMutation(proyectoId: string) {
  // Duplicar no es trivialmente optimizable (ids clonados nuevos); refetch selectivo.
  return useMutationOptGenerico<CotizadorSnapshot, { id: string; opciones: { vacio: boolean; nuevoNombreEspacio?: string } }, EspacioVariante | null>(
    cotizadorKeys.detalle(proyectoId),
    ({ id, opciones }) => encolarCotizador('duplicarEspacioAction', proyectoId, id, opciones),
    (snap) => snap,
    undefined,
    { invalidarSiempre: true },
  )
}

// --- Proyecto (parámetros financieros / renombres, B3) ---

export function useActualizarParametrosFinancierosMutation(proyectoId: string) {
  return useMutationOptGenerico<
    CotizadorSnapshot,
    { id: string; partial: Partial<Pick<Proyecto, 'aplicaIva' | 'porcentajeIva' | 'garantiaAnios' | 'costosOperativos' | 'imprevistosInstalacion' | 'descuentoComercial' | 'ajusteArbitrario'>> },
    Proyecto | null
  >(
    cotizadorKeys.detalle(proyectoId),
    ({ id, partial }) => encolarCotizador('actualizarParametrosFinancierosAction', proyectoId, id, partial),
    (snap, { id, partial }) => actualizarProyecto(snap, id, partial),
    (snap, r) => (r ? upsertProyecto(snap, r) : snap),
    { revertirOptimista: (actual, { id }, previo) => revertirProyecto(actual, id, previo) },
  )
}

export function useActualizarEstadoProyectoMutation(proyectoId: string) {
  return useMutationOptGenerico<CotizadorSnapshot, { id: string; estado: string }, Proyecto | null>(
    cotizadorKeys.detalle(proyectoId),
    ({ id, estado }) =>
      encolarCotizador('actualizarEstadoProyectoAction', proyectoId, id, estado).then((r) => {
        // Transición rechazada: se lanza con el motivo para que la mutación revierta el optimismo
        // y el header lo muestre (antes el null volvía en silencio).
        if (!r.ok) throw new Error(r.motivo)
        return r.proyecto
      }),
    (snap, { id, estado }) => actualizarProyecto(snap, id, { estado: estado as Proyecto['estado'] }),
    (snap, r) => (r ? upsertProyecto(snap, r) : snap),
    { revertirOptimista: (actual, { id }, previo) => revertirProyecto(actual, id, previo) },
  )
}

// --- Artefactos (B3) ---

export function useCrearArtefactoMutation(proyectoId: string) {
  return useMutationOptGenerico<CotizadorSnapshot, InputArtefactoOptimista, EspacioArtefacto>(
    cotizadorKeys.detalle(proyectoId),
    (input) =>
      encolarCotizador('crearArtefactoAction', proyectoId, {
        id: input.id,
        espacioVarianteId: input.espacioVarianteId,
        categoria: input.categoria,
        dimensionesMm: input.dimensionesMm,
        tipoSpecifique: input.tipoSpecifique,
        ubicacion: input.ubicacion,
        descripcion: input.descripcion,
        fotoUrls: input.fotoUrls,
        archivosUrls: input.archivosUrls,
        requiereVerificacion: input.requiereVerificacion,
      }),
    (snap, input) => agregarArtefacto(snap, construirArtefactoOptimista(input)),
    (snap, r) => upsertArtefacto(snap, r),
    { revertirOptimista: (actual, input, previo) => revertirArtefacto(actual, input.id, previo) },
  )
}

export function useActualizarArtefactoMutation(proyectoId: string) {
  return useMutationOptGenerico<
    CotizadorSnapshot,
    { id: string; patch: Partial<Pick<EspacioArtefacto, 'dimensionesMm' | 'tipoSpecifique' | 'ubicacion' | 'descripcion' | 'fotoUrls' | 'archivosUrls'>> },
    EspacioArtefacto | null
  >(
    cotizadorKeys.detalle(proyectoId),
    ({ id, patch }) => encolarCotizador('actualizarArtefactoAction', proyectoId, id, patch),
    (snap, { id, patch }) => actualizarArtefacto(snap, id, patch),
    (snap, r) => (r ? upsertArtefacto(snap, r) : snap),
    { revertirOptimista: (actual, { id }, previo) => revertirArtefacto(actual, id, previo) },
  )
}

// --- Grupos de ítems de cotización (t-157, 2026-09-10) — árbol Espacio → Grupo → Subgrupo →
// Ítems. Igual que duplicarEspacio arriba: no trivialmente optimizable con un merge local
// simple (ids server-generados, reordenamiento de hermanos), así que se resuelve con
// invalidación selectiva del snapshot en vez de un aplicarOptimista real — consistente con el
// resto del cluster de "escrituras poco frecuentes" del cotizador.

export function useCrearGrupoItemMutation(proyectoId: string) {
  return useMutationOptGenerico<CotizadorSnapshot, { espacioVarianteId: string; nombre: string; padreId: string | null }, GrupoItem>(
    cotizadorKeys.detalle(proyectoId),
    ({ espacioVarianteId, nombre, padreId }) => encolarCotizador('crearGrupoItemAction', proyectoId, espacioVarianteId, nombre, padreId),
    (snap) => snap,
    undefined,
    { invalidarSiempre: true },
  )
}

export function useActualizarGrupoItemMutation(proyectoId: string) {
  return useMutationOptGenerico<
    CotizadorSnapshot,
    { id: string; cambios: Partial<Pick<GrupoItem, 'nombre' | 'padreId' | 'orden'>> },
    GrupoItem | null
  >(
    cotizadorKeys.detalle(proyectoId),
    ({ id, cambios }) => encolarCotizador('actualizarGrupoItemAction', proyectoId, id, cambios),
    (snap) => snap,
    undefined,
    { invalidarSiempre: true },
  )
}

export function useEliminarGrupoItemMutation(proyectoId: string) {
  return useMutationOptGenerico<CotizadorSnapshot, { id: string }, boolean>(
    cotizadorKeys.detalle(proyectoId),
    ({ id }) => encolarCotizador('eliminarGrupoItemAction', proyectoId, id),
    (snap) => snap,
    undefined,
    { invalidarSiempre: true },
  )
}

// WS-G2-0: clonar grupo, convertir grupo en producto de catálogo y editar el contenedor
// descriptivo. Las tres crean o cambian filas del snapshot del cotizador, así que invalidan
// siempre su clave al asentar (sin reconciliación local: el resultado real lo trae el refetch).
export function useDuplicarGrupoMutation(proyectoId: string) {
  return useMutationOptGenerico<CotizadorSnapshot, { id: string }, Awaited<ReturnType<typeof duplicarGrupoAction>>>(
    cotizadorKeys.detalle(proyectoId),
    ({ id }) => encolarCotizador('duplicarGrupoAction', proyectoId, id),
    (snap) => snap,
    undefined,
    { invalidarSiempre: true },
  )
}

// WS-G2-0: materializar una plantilla crea un espacio nuevo en el cotizador (inserta filas en el snapshot).
export function useMaterializarPlantillaMutation(proyectoId: string) {
  return useMutationOptGenerico<CotizadorSnapshot, { plantillaEspacioId: string }, Awaited<ReturnType<typeof materializarPlantillaAction>>>(
    cotizadorKeys.detalle(proyectoId),
    ({ plantillaEspacioId }) => encolarCotizador('materializarPlantillaAction', proyectoId, plantillaEspacioId, proyectoId),
    (snap) => snap,
    undefined,
    { invalidarSiempre: true },
  )
}

// WS-G2-0: insertar una plantilla de espacio dentro de una variante existente (grupos e ítems).
export function useInsertarPlantillaEnVarianteMutation(proyectoId: string) {
  return useMutationOptGenerico<CotizadorSnapshot, { plantillaEspacioId: string; espacioVarianteId: string }, Awaited<ReturnType<typeof insertarPlantillaEnVarianteAction>>>(
    cotizadorKeys.detalle(proyectoId),
    ({ plantillaEspacioId, espacioVarianteId }) => encolarCotizador('insertarPlantillaEnVarianteAction', proyectoId, plantillaEspacioId, espacioVarianteId),
    (snap) => snap,
    undefined,
    { invalidarSiempre: true },
  )
}

export function useActualizarContenedorDescriptivoGrupoMutation(proyectoId: string) {
  return useMutationOptGenerico<CotizadorSnapshot, { id: string; cambios: Parameters<typeof actualizarContenedorDescriptivoGrupoAction>[1] }, Awaited<ReturnType<typeof actualizarContenedorDescriptivoGrupoAction>>>(
    cotizadorKeys.detalle(proyectoId),
    ({ id, cambios }) => encolarCotizador('actualizarContenedorDescriptivoGrupoAction', proyectoId, id, cambios),
    (snap) => snap,
    undefined,
    { invalidarSiempre: true },
  )
}

// --- Acabados de espacio de cotización (t-172, 2026-09-30) — mismo criterio que grupos de
// ítems arriba: escritura poco frecuente (se guarda al cerrar el picker), se resuelve con
// invalidación selectiva en vez de un merge optimista local.

export function useReemplazarAcabadosEspacioMutation(proyectoId: string) {
  return useMutationOptGenerico<
    CotizadorSnapshot,
    { espacioVarianteId: string; items: { acabadoId: string; descripcionUso: string }[] },
    import('../contracts').EspacioVarianteAcabado[]
  >(
    cotizadorKeys.detalle(proyectoId),
    ({ espacioVarianteId, items }) => encolarCotizador('reemplazarAcabadosEspacioAction', proyectoId, espacioVarianteId, items),
    (snap) => snap,
    undefined,
    // Reemplaza todos los acabados del espacio (delete+insert): serializado para que dos
    // autoguardados seguidos no se intercalen.
    { invalidarSiempre: true, scopeId: 'escritura-acabados' },
  )
}

/** Alta rápida de un acabado nuevo en el catálogo, sin salir del cotizador ("+ Nuevo acabado"). */
export function useCrearAcabadoCatalogoMutation(proyectoId: string) {
  return useMutationOptGenerico<CotizadorSnapshot, Partial<CatalogoAcabado> & { nombre: string }, CatalogoAcabado>(
    cotizadorKeys.detalle(proyectoId),
    (values) => encolarCotizador('crearCatalogoAcabadoAction', proyectoId, values),
    (snap) => snap,
    undefined,
    { invalidarSiempre: true },
  )
}

// --- Propuesta versionada (decisión axiomática 2026-09-10, Decisión 2 — t-156) ---
// --- Clientes / contrato (t-166) ---
//
// Hasta t-166 el modal de contrato escribía por el DataStore global (drizzle) mientras esta
// pantalla lee por el snapshot de TanStack: la edición del cliente llegaba a Postgres pero
// tardaba hasta el siguiente ciclo de long-poll (≤4s) en verse. Estas mutations cierran ese
// desajuste — escriben y reconcilian contra el MISMO cache que la pantalla lee.

/** Edita el maestro del cliente y lo refleja al instante en la pantalla. */
export function useActualizarClienteMutation(proyectoId: string) {
  return useMutationOptGenerico<
    CotizadorSnapshot,
    { id: string; partial: Partial<Pick<Cliente, 'nombre' | 'documento' | 'telefono' | 'email' | 'domicilio'>> },
    Cliente | null
  >(
    cotizadorKeys.detalle(proyectoId),
    ({ id, partial }) => encolarCotizador('actualizarClienteAction', proyectoId, id, partial),
    (snap, { id, partial }) => actualizarCliente(snap, id, partial),
    (snap, r) => (r ? upsertCliente(snap, r) : snap),
    { revertirOptimista: (actual, { id }, previo) => revertirCliente(actual, id, previo) },
  )
}

/** t-169: alta de cliente desde el modal de contrato. Sin parche optimista: el id lo genera el
 *  servidor y no se puede adivinar, así que hasta la respuesta no hay nada que dibujar. Es el
 *  hermano faltante de `useActualizarClienteMutation` — sin él, un proyecto sin cliente
 *  vinculado no tenía forma de salir del modal. */
export function useCrearClienteMutation(proyectoId: string) {
  return useMutationOptGenerico<
    CotizadorSnapshot,
    { nombre: string; documento: string | null; telefono: string | null; email: string | null; domicilio: string | null },
    Cliente
  >(
    cotizadorKeys.detalle(proyectoId),
    (data) => encolarCotizador('crearClienteAction', proyectoId, data),
    (snap) => snap,
    (snap, r) => upsertCliente(snap, r),
  )
}

/** t-169: vincula el cliente elegido/creado al proyecto. Es el paso que deja de bloquear la
 *  validación: sin `proyecto.clienteId` el contrato no se puede emitir. */
export function useVincularClienteProyectoMutation(proyectoId: string) {
  return useMutationOptGenerico<CotizadorSnapshot, { id: string; clienteId: string }, Proyecto | null>(
    cotizadorKeys.detalle(proyectoId),
    ({ id, clienteId }) => encolarCotizador('actualizarProyectoAction', proyectoId, id, { clienteId }),
    (snap, { id, clienteId }) => actualizarProyecto(snap, id, { clienteId }),
    (snap, r) => (r ? upsertProyecto(snap, r) : snap),
    { revertirOptimista: (actual, { id }, previo) => revertirProyecto(actual, id, previo) },
  )
}

/** Alta de contrato. Sin actualización optimista: el id y el código los genera el servidor
 *  y no se pueden adivinar, así que hasta la respuesta no hay nada que dibujar. */
export function useCrearContratoMutation(proyectoId: string) {
  return useMutationOptGenerico<CotizadorSnapshot, DatosContratoNuevo, Contrato>(
    cotizadorKeys.detalle(proyectoId),
    (data) => encolarCotizador('crearContratoAction', proyectoId, data),
    (snap) => snap,
    (snap, r) => upsertContrato(snap, r),
  )
}

/** Edición de contrato — la vía que hace posible corregir o reemitir sin chocar con el
 *  UNIQUE de `codigo_contrato`. El parche optimista incluye los hitos para que el plan de
 *  pagos del modal no salte al plan viejo mientras viaja la escritura. */
export function useActualizarContratoMutation(proyectoId: string) {
  return useMutationOptGenerico<CotizadorSnapshot, { id: string; data: DatosContratoEdicion }, Contrato | null>(
    cotizadorKeys.detalle(proyectoId),
    ({ id, data }) => encolarCotizador('actualizarContratoAction', proyectoId, id, data),
    (snap, { id, data }) => actualizarContrato(snap, id, data as Partial<Contrato>, data.hitos),
    (snap, r) => (r ? upsertContrato(snap, r) : snap),
    { revertirOptimista: (actual, { id }, previo) => revertirContrato(actual, id, previo) },
  )
}

// Nodo de cache independiente del snapshot del cotizador (propuestaVersionKeys, no cotizadorKeys):
// publicar no toca items/espacios, solo agrega una fila en propuestas_versiones.

/** Estado del botón dinámico del header: label "Publicar" (nunca se publicó) vs. "Crear nueva
 * versión" (ya existe al menos una), más el timestamp humano de la última publicación. */
export function useEstadoPublicacionPropuesta(proyectoId: string) {
  return useQuery<EstadoPublicacionPropuesta>({
    queryKey: propuestaVersionKeys.estadoPublicacion(proyectoId),
    queryFn: () => obtenerEstadoPublicacionPropuestaAction(proyectoId),
    staleTime: 0,
  })
}

/** Congela un snapshot nuevo (botón "Publicar"/"Crear nueva versión"). Acepta un nombre libre
 * opcional (2026-09-11, control de versiones amigable — ej. "Ajuste post-reunión") en vez de
 * depender solo del número de versión. Al asentar, invalida el estado de publicación y el
 * listado para que el botón, el timestamp y la lista de versiones se actualicen solos. No toca
 * cotizadorKeys.detalle — publicar no cambia nada del snapshot editable. */
export function usePublicarPropuestaMutation(proyectoId: string) {
  const queryKey = propuestaVersionKeys.listado(proyectoId)
  const qc = useQueryClient()
  return useMutationOptGenerico<PropuestaVersion[], string | undefined, PropuestaVersion>(
    queryKey,
    (nombre) => encolarCotizador('publicarPropuestaAction', proyectoId, proyectoId, nombre ?? null),
    (lista, nombre) => {
      const maxVersion = lista.reduce((max, v) => Math.max(max, v.version), 0)
      const optimista: PropuestaVersion = {
        id: `temp-version-${Date.now()}`,
        proyectoId,
        version: maxVersion + 1,
        nombre: nombre?.trim() || null,
        snapshotJson: {},
        publicadaEn: new Date().toISOString(),
        publicadaPorId: null,
      }
      return upsertPorId(lista, optimista)
    },
    (lista, real) => upsertPorId(lista.filter((v) => !v.id.startsWith('temp-version-')), real),
    {
      onSettledExtra: () => {
        void qc.invalidateQueries({ queryKey: propuestaVersionKeys.estadoPublicacion(proyectoId) })
      },
    },
  )
}

/** Histórico completo de versiones publicadas (orden ascendente v1, v2, v3...) — alimenta el
 * modal de control de versiones (2026-09-11). */
export function useVersionesPropuesta(proyectoId: string) {
  return useQuery<PropuestaVersion[]>({
    queryKey: propuestaVersionKeys.listado(proyectoId),
    queryFn: () => listarVersionesPropuestaAction(proyectoId),
  })
}

/** Elimina una versión de prueba del histórico (2026-09-11: pedido explícito de Javier — las
 * versiones de prueba pueden contaminar el histórico que ve el cliente final). Invalida listado
 * Y estado de publicación: si se borró la última, el botón/timestamp deben reflejar la anterior
 * (o volver a "Publicar" si no queda ninguna). */
export function useEliminarVersionPropuestaMutation(proyectoId: string) {
  const queryKey = propuestaVersionKeys.listado(proyectoId)
  const qc = useQueryClient()
  return useMutationOptGenerico<PropuestaVersion[], string, boolean>(
    queryKey,
    (id) => encolarCotizador('eliminarVersionPropuestaAction', proyectoId, id),
    (lista, id) => eliminarPorId(lista, id),
    undefined,
    {
      invalidarSiempre: true,
      onSettledExtra: () => {
        void qc.invalidateQueries({ queryKey: propuestaVersionKeys.estadoPublicacion(proyectoId) })
      },
    },
  )
}

export function useCrearProductoCatalogoMutation(proyectoId: string) {
  return useMutationOptGenerico<
    CotizadorSnapshot,
    Parameters<typeof crearProductoCatalogoAction>[0],
    ProductoCatalogo | null
  >(
    cotizadorKeys.detalle(proyectoId),
    (data) => encolarCotizador('crearProductoCatalogoAction', proyectoId, data),
    (snap) => snap,
    (snap, row) => (row ? { ...snap, catalogo: upsertPorId(snap.catalogo, row) } : snap),
  )
}

export function useActualizarProductoCatalogoMutation(proyectoId: string) {
  return useMutationOptGenerico<
    CotizadorSnapshot,
    { id: string; patch: Parameters<typeof actualizarProductoCatalogoAction>[1] },
    ProductoCatalogo | null
  >(
    cotizadorKeys.detalle(proyectoId),
    ({ id, patch }) => encolarCotizador('actualizarProductoCatalogoAction', proyectoId, id, patch),
    (snap, { id, patch }) => ({
      ...snap,
      catalogo: snap.catalogo.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    }),
    (snap, row) => (row ? { ...snap, catalogo: upsertPorId(snap.catalogo, row) } : snap),
    {
      revertirOptimista: (actual, { id }, previo) => {
        const anterior = previo.catalogo.find((p) => p.id === id)
        return anterior
          ? { ...actual, catalogo: upsertPorId(actual.catalogo, anterior) }
          : actual
      },
    },
  )
}

export function useEliminarProductoCatalogoMutation(proyectoId: string) {
  return useMutationOptGenerico<CotizadorSnapshot, string, boolean>(
    cotizadorKeys.detalle(proyectoId),
    (id) => encolarCotizador('eliminarProductoCatalogoAction', proyectoId, id),
    (snap, id) => ({ ...snap, catalogo: snap.catalogo.filter((p) => p.id !== id) }),
    undefined,
    {
      invalidarSiempre: true,
      revertirOptimista: (actual, id, previo) => {
        const anterior = previo.catalogo.find((p) => p.id === id)
        return anterior
          ? { ...actual, catalogo: upsertPorId(actual.catalogo, anterior) }
          : actual
      },
    },
  )
}

export function useCrearProveedorCotizadorMutation(proyectoId: string) {
  return useMutationOptGenerico<
    CotizadorSnapshot,
    Parameters<typeof crearProveedorAction>[0],
    Proveedor
  >(
    cotizadorKeys.detalle(proyectoId),
    (data) => encolarCotizador('crearProveedorAction', proyectoId, data),
    (snap) => snap,
    (snap, row) => ({ ...snap, proveedores: upsertPorId(snap.proveedores, row) }),
  )
}

export function useActualizarProyectoMutation(proyectoId: string) {
  return useMutationOptGenerico<
    CotizadorSnapshot,
    { id: string; partial: Parameters<typeof actualizarProyectoAction>[1] },
    Proyecto | null
  >(
    cotizadorKeys.detalle(proyectoId),
    ({ id, partial }) => encolarCotizador('actualizarProyectoAction', proyectoId, id, partial),
    (snap, { id, partial }) => actualizarProyecto(snap, id, partial),
    (snap, row) => (row ? upsertProyecto(snap, row) : snap),
    { revertirOptimista: (actual, { id }, previo) => revertirProyecto(actual, id, previo) },
  )
}

// Lote 4.12: nota de reunión de la presentación del cotizador. Sin clave: notas_reunion no está en
// CotizadorSnapshot; la presentación no lee la lista de notas desde caché.
export function useCrearNotaReunionMutation() {
  return useMutation({
    mutationFn: (data: Parameters<typeof crearNotaReunionAction>[0]) => crearNotaReunionAction(data),
  })
}

// --- Lead ligado al proyecto (desplegable "Etapa del lead" en la cotización) ---

export function useLeadDeProyectoQuery(proyectoId: string) {
  return useQuery<Lead | null>({
    queryKey: leadProyectoKeys.porProyecto(proyectoId),
    queryFn: () => obtenerLeadDeProyectoAction({ proyectoId }),
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  })
}

/** Cambia la etapa del lead ligado. Al asentar invalida solo el nodo del lead del proyecto. */
export function useCambiarEtapaLeadMutation(proyectoId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { leadId: string; etapa: string }) => cambiarEtapaLeadAction(input),
    onSettled: () => queryClient.invalidateQueries({ queryKey: leadProyectoKeys.porProyecto(proyectoId) }),
  })
}
