'use client'

import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { CotizadorCompatOverride, type CotizadorCompatStore } from '@/lib/data/queries/cotizador-compat'
import { useCatalogoCompat, type CatalogoCompatStore } from '@/lib/data/queries/catalogo-compat'
import {
  actualizarPlantillaGrupoAction, actualizarPlantillaItemAction, crearPlantillaGrupoAction, crearPlantillaItemAction,
  eliminarPlantillaGrupoAction, eliminarPlantillaItemAction, listarContenidoPlantillaAction,
} from '@/lib/data/actions/core'
import type { PlantillaGrupo, PlantillaItem, ProductoCatalogo } from '@/lib/data/contracts'
import {
  grupoPlantillaComoGrupoItem, itemPlantillaComoItemVariante, prepararActualizarItemPlantilla,
  prepararCrearItemPlantilla, type EntradaCrearItemEstancia, type PatchItemEstancia,
} from '@/lib/cotizador/plantilla-estancia'
import type { ProductoVivo } from '@/lib/cotizador/plantilla-items'
import { useToast } from '@/components/veta/toast-provider'

interface ContenidoPlantilla {
  grupos: PlantillaGrupo[]
  items: PlantillaItem[]
}

interface DatosTienda {
  plantillaEspacioId: string
  contenido: ContenidoPlantilla
  productos: ProductoCatalogo[]
  tienda: CatalogoCompatStore
  recargar: () => Promise<void>
  avisarError: (mensaje: string) => void
}

function mensajeError(err: unknown): string {
  return err instanceof Error ? err.message : 'Error inesperado'
}

function aVivo(producto: ProductoCatalogo | undefined): ProductoVivo | undefined {
  return producto ? { descripcion: producto.descripcion, precioPublico: producto.precioPublico } : undefined
}

/** Store del editor de estancia sobre una variante de plantilla. Implementa los métodos que usan los
 *  componentes compartidos del editor. Cada escritura va a una acción de plantilla; si falla, avisa y
 *  no deja datos a medias; después recarga el contenido en cualquier caso. */
function construirStorePlantilla(datos: DatosTienda): CotizadorCompatStore {
  const { plantillaEspacioId, contenido, productos, tienda, recargar, avisarError } = datos
  const productoPorId = new Map(productos.map((p) => [p.id, p]))
  const vivo = (id: string | null | undefined) => (id ? aVivo(productoPorId.get(id)) : undefined)
  const items = contenido.items.map(itemPlantillaComoItemVariante)
  const itemPorId = new Map(items.map((i) => [i.id, i]))
  const grupos = contenido.grupos.map(grupoPlantillaComoGrupoItem)

  const escribir = async <T,>(operacion: () => Promise<T>, respaldo: T): Promise<T> => {
    try {
      return await operacion()
    } catch (err) {
      avisarError(mensajeError(err))
      return respaldo
    } finally {
      await recargar()
    }
  }

  // Forma de store del editor. Solo se implementan los miembros que usa el editor de estancia;
  // el resto de CotizadorCompatStore (proyectos, espacios, contratos...) no aplica a una plantilla.
  const almacen = {
    items: {
      porVariante: (varianteId: string) => items.filter((i) => i.varianteId === varianteId),
      crear: (input: EntradaCrearItemEstancia) =>
        escribir(async () => {
          const datos = prepararCrearItemPlantilla(input, vivo(input.catalogoId))
          const creado = await crearPlantillaItemAction(plantillaEspacioId, input.grupoItemId ?? null, datos)
          return itemPlantillaComoItemVariante(creado)
        }, null),
      actualizar: (id: string, patch: PatchItemEstancia) =>
        escribir(async () => {
          const actual = itemPorId.get(id)
          if (!actual) throw new Error('El ítem ya no existe en la plantilla.')
          const datos = prepararActualizarItemPlantilla(actual, patch, vivo(patch.catalogoId ?? actual.catalogoId))
          const actualizado = await actualizarPlantillaItemAction(id, datos)
          return actualizado ? itemPlantillaComoItemVariante(actualizado) : null
        }, null),
      eliminar: (id: string) => escribir(() => eliminarPlantillaItemAction(id), false),
    },
    gruposItem: {
      porEspacio: (espacioVarianteId: string) => grupos.filter((g) => g.espacioVarianteId === espacioVarianteId),
      crear: (_espacioVarianteId: string, nombre: string, padreId?: string | null) =>
        escribir(async () => grupoPlantillaComoGrupoItem(await crearPlantillaGrupoAction(plantillaEspacioId, nombre, padreId ?? null)), null),
      actualizar: (id: string, cambios: { nombre?: string; padreId?: string | null; orden?: number }) =>
        escribir(async () => {
          const actualizado = await actualizarPlantillaGrupoAction(id, { nombre: cambios.nombre, padreId: cambios.padreId, orden: cambios.orden })
          return actualizado ? grupoPlantillaComoGrupoItem(actualizado) : null
        }, null),
      eliminar: (id: string) => escribir(() => eliminarPlantillaGrupoAction(id), false),
    },
    catalogo: {
      listar: () => tienda.catalogo.listar(),
      crear: (data: Parameters<CatalogoCompatStore['catalogo']['crear']>[0]) => tienda.catalogo.crear(data),
      // H5: el contenido de la plantilla lleva nombre y precio vivos del producto cargados al leer. Tras
      // editar un producto se recarga la plantilla (el store de catálogo no emite evento de cambio).
      actualizar: async (id: string, patch: Parameters<CatalogoCompatStore['catalogo']['actualizar']>[1]) => {
        try {
          return await tienda.catalogo.actualizar(id, patch)
        } finally {
          await recargar()
        }
      },
      eliminar: (id: string) => tienda.catalogo.eliminar(id),
    },
    proveedores: {
      listar: () => tienda.proveedores.listar(),
      crear: (data: Parameters<CatalogoCompatStore['proveedores']['crear']>[0]) => tienda.proveedores.crear(data),
    },
  }
  return almacen as unknown as CotizadorCompatStore
}

export interface EstanciaPlantillaFuenteProps {
  plantillaEspacioId: string
  children: ReactNode
}

/** Provee el store de plantilla al editor de estancia (vía CotizadorCompatOverride). Carga el contenido
 *  de la variante con listarContenidoPlantillaAction y lo recarga tras cada escritura. */
export function EstanciaPlantillaFuente({ plantillaEspacioId, children }: EstanciaPlantillaFuenteProps) {
  const { store: tienda } = useCatalogoCompat()
  const { mostrarError } = useToast()
  const [contenido, setContenido] = useState<ContenidoPlantilla | null>(null)
  const [errorCarga, setErrorCarga] = useState<string | null>(null)

  const recargar = useCallback(async () => {
    try {
      setContenido(await listarContenidoPlantillaAction(plantillaEspacioId))
      setErrorCarga(null)
    } catch (err) {
      setErrorCarga(mensajeError(err))
    }
  }, [plantillaEspacioId])

  useEffect(() => {
    void recargar()
  }, [recargar])

  const productos = tienda.catalogo.listar()
  const store = useMemo(
    () => (contenido ? construirStorePlantilla({ plantillaEspacioId, contenido, productos, tienda, recargar, avisarError: mostrarError }) : null),
    [contenido, plantillaEspacioId, productos, tienda, recargar, mostrarError],
  )

  if (errorCarga) return <p className="text-sm text-red-700">No se pudo cargar la plantilla: {errorCarga}</p>
  if (!store) return <p className="text-sm text-text-muted italic">Cargando plantilla…</p>
  return <CotizadorCompatOverride store={store}>{children}</CotizadorCompatOverride>
}
