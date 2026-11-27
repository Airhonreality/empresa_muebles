'use client'

import { useCallback, useEffect, useState } from 'react'
import {
  actualizarCabeceraPlantillaAction, actualizarPlantillaEspacioAction, crearPlantillaEspacioAction,
  crearVariantePlantillaAction, eliminarPlantillaVarianteAction, listarVariantesPlantillaAction,
} from '@/lib/data/actions/core'
import type { PlantillaEspacio } from '@/lib/data/contracts'
import { TIPOS_ESPACIO } from '@/lib/catalogos/tipos-espacio'

/** Edición en curso de un nombre de variante: crear una nueva o renombrar la activa. */
export interface EdicionVariante {
  modo: 'nueva' | 'renombrar'
  texto: string
}

function mensajeError(err: unknown): string {
  return err instanceof Error ? err.message : 'Error inesperado'
}

/** Estado y acciones del editor de plantilla del catálogo: cabecera (nombre y tipo, compartidos por
 *  todas las variantes), variantes (crear, renombrar, eliminar) y la variante activa para el editor de
 *  estancia. Cada acción recarga las variantes desde la base y avisa al padre cuando hubo cambio. */
export function usePlantillaEstanciaModal(plantillaIdInicial: string | undefined, onCambio: () => void) {
  const [plantillaId, setPlantillaId] = useState<string | undefined>(plantillaIdInicial)
  const [variantes, setVariantes] = useState<PlantillaEspacio[]>([])
  const [varianteId, setVarianteId] = useState<string | null>(null)
  const [nombre, setNombre] = useState('')
  const [tipoEspacio, setTipoEspacio] = useState<string>(TIPOS_ESPACIO[0].codigo)
  const [edicionVariante, setEdicionVariante] = useState<EdicionVariante | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)

  const varianteActiva = variantes.find((v) => v.id === varianteId) ?? null

  // H10: si cambia la plantilla con el modal montado, la carga anterior se descarta (flag de cancelación)
  // y el estado de la plantilla previa se limpia antes de cargar la nueva.
  useEffect(() => {
    let cancelado = false
    setPlantillaId(plantillaIdInicial)
    setVariantes([])
    setVarianteId(null)
    setEdicionVariante(null)
    setError(null)
    if (!plantillaIdInicial) return () => { cancelado = true }
    void (async () => {
      try {
        const lista = await listarVariantesPlantillaAction(plantillaIdInicial)
        if (cancelado) return
        const base = lista[0]
        if (!base) {
          setError('La plantilla ya no existe.')
          return
        }
        setVariantes(lista)
        setVarianteId(base.id)
        setNombre(base.nombre)
        setTipoEspacio(base.tipoEspacio)
      } catch (err) {
        if (!cancelado) setError(mensajeError(err))
      }
    })()
    return () => {
      cancelado = true
    }
  }, [plantillaIdInicial])

  const refrescar = useCallback(async (id: string, seleccionarId?: string) => {
    const lista = await listarVariantesPlantillaAction(id)
    setVariantes(lista)
    setVarianteId((previa) => {
      const candidata = seleccionarId ?? previa
      return candidata && lista.some((v) => v.id === candidata) ? candidata : (lista[0]?.id ?? null)
    })
  }, [])

  const ejecutar = async (operacion: () => Promise<void>) => {
    setOcupado(true)
    setError(null)
    try {
      await operacion()
      onCambio()
    } catch (err) {
      setError(mensajeError(err))
    } finally {
      setOcupado(false)
    }
  }

  /** Crea la plantilla (primera variante "Inicial") o actualiza nombre y tipo en todas sus variantes. */
  const guardarCabecera = () => ejecutar(async () => {
    const nombreLimpio = nombre.trim()
    if (!nombreLimpio) throw new Error('El nombre de la plantilla es obligatorio.')
    if (!plantillaId) {
      const creada = await crearPlantillaEspacioAction({ nombre: nombreLimpio, tipoEspacio, nombreVariante: 'Inicial' })
      setPlantillaId(creada.id)
      await refrescar(creada.id, creada.id)
      return
    }
    await actualizarCabeceraPlantillaAction(plantillaId, { nombre: nombreLimpio, tipoEspacio })
    await refrescar(plantillaId)
  })

  const seleccionarVariante = (id: string) => {
    setVarianteId(id)
    setEdicionVariante(null)
  }

  const iniciarNueva = () => setEdicionVariante({ modo: 'nueva', texto: '' })
  const iniciarRenombrar = () => setEdicionVariante({ modo: 'renombrar', texto: varianteActiva?.nombreVariante ?? '' })
  const cancelarEdicionVariante = () => setEdicionVariante(null)
  const setTextoVariante = (texto: string) => setEdicionVariante((previa) => (previa ? { ...previa, texto } : previa))

  /** Confirma la edición de nombre de variante: alta de una variante nueva (vacía) o renombrado. */
  const confirmarVariante = () => ejecutar(async () => {
    if (!edicionVariante || !plantillaId) return
    const texto = edicionVariante.texto.trim()
    if (!texto) throw new Error('El nombre de la variante no puede estar vacío.')
    const duplicada = variantes.some((v) => v.id !== varianteId && v.nombreVariante.toLowerCase() === texto.toLowerCase())
    if (duplicada) throw new Error('Ya existe una variante con ese nombre.')
    const base = variantes[0]
    if (edicionVariante.modo === 'nueva') {
      if (!base) throw new Error('La plantilla no tiene una variante base.')
      const creada = await crearVariantePlantillaAction({ nombre: base.nombre, tipoEspacio: base.tipoEspacio, nombreVariante: texto })
      await refrescar(plantillaId, creada.id)
    } else {
      if (!varianteActiva) return
      await actualizarPlantillaEspacioAction(varianteActiva.id, { nombreVariante: texto })
      await refrescar(plantillaId, varianteActiva.id)
    }
    setEdicionVariante(null)
  })

  /** Borra la variante activa con sus grupos e ítems. Una plantilla conserva al menos una variante. */
  const eliminarVariante = () => ejecutar(async () => {
    if (!plantillaId || !varianteActiva) return
    if (variantes.length <= 1) {
      throw new Error('La plantilla necesita al menos una variante. Para quitarla completa, elimínala desde el listado.')
    }
    if (!window.confirm(`¿Eliminar la variante «${varianteActiva.nombreVariante}»? Se borran sus grupos e ítems.`)) return
    await eliminarPlantillaVarianteAction(varianteActiva.id)
    setEdicionVariante(null)
    await refrescar(plantillaId)
  })

  return {
    plantillaId,
    nombre,
    setNombre,
    tipoEspacio,
    setTipoEspacio,
    guardarCabecera,
    variantes,
    varianteActiva,
    seleccionarVariante,
    edicionVariante,
    setTextoVariante,
    iniciarNueva,
    iniciarRenombrar,
    cancelarEdicionVariante,
    confirmarVariante,
    eliminarVariante,
    ocupado,
    error,
  }
}
