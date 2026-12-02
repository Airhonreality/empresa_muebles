'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  useActualizarCabeceraPlantillaMutation, useActualizarPlantillaEspacioMutation, useCrearPlantillaEspacioMutation,
  useCrearVariantePlantillaMutation, useEliminarPlantillaVarianteMutation, useVariantesPlantillaQuery,
} from '@/lib/data/queries/usePlantillasQueries'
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
 *  estancia. Las variantes vienen de useVariantesPlantillaQuery; cada escritura invalida esa consulta
 *  (ver usePlantillasQueries.ts) y avisa al padre cuando hubo cambio. */
export function usePlantillaEstanciaModal(plantillaIdInicial: string | undefined, onCambio: () => void) {
  const [plantillaId, setPlantillaId] = useState<string | undefined>(plantillaIdInicial)
  const [varianteSeleccionada, setVarianteSeleccionada] = useState<string | null>(null)
  const [nombre, setNombre] = useState('')
  const [tipoEspacio, setTipoEspacio] = useState<string>(TIPOS_ESPACIO[0].codigo)
  const [edicionVariante, setEdicionVariante] = useState<EdicionVariante | null>(null)
  const [errorAccion, setError] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  // Cabecera (nombre y tipo) ya tomada de la variante base para esta plantilla; evita pisar lo que el usuario escribe.
  const cabeceraTomadaPara = useRef<string | null>(null)

  const consulta = useVariantesPlantillaQuery(plantillaId)
  const variantes = useMemo(() => consulta.data ?? [], [consulta.data])
  // La selección guardada vale solo si sigue existiendo; si no, se usa la primera variante.
  const varianteId = variantes.some((v) => v.id === varianteSeleccionada) ? varianteSeleccionada : (variantes[0]?.id ?? null)
  const varianteActiva = variantes.find((v) => v.id === varianteId) ?? null
  const errorConsulta = consulta.error
    ? mensajeError(consulta.error)
    : plantillaId && consulta.isSuccess && variantes.length === 0
      ? 'La plantilla ya no existe.'
      : null
  const error = errorAccion ?? errorConsulta

  const crearPlantilla = useCrearPlantillaEspacioMutation()
  const actualizarCabecera = useActualizarCabeceraPlantillaMutation()
  const crearVariante = useCrearVariantePlantillaMutation()
  const actualizarVariante = useActualizarPlantillaEspacioMutation()
  const eliminarVarianteMut = useEliminarPlantillaVarianteMutation()

  // H10: si cambia la plantilla con el modal montado, se descarta el estado de la plantilla previa.
  useEffect(() => {
    setPlantillaId(plantillaIdInicial)
    setVarianteSeleccionada(null)
    setEdicionVariante(null)
    setError(null)
    cabeceraTomadaPara.current = null
  }, [plantillaIdInicial])

  // Primera carga de la plantilla: nombre y tipo salen de la variante base.
  useEffect(() => {
    const base = variantes[0]
    if (!plantillaId || !base || cabeceraTomadaPara.current === plantillaId) return
    cabeceraTomadaPara.current = plantillaId
    setNombre(base.nombre)
    setTipoEspacio(base.tipoEspacio)
  }, [plantillaId, variantes])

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
      const creada = await crearPlantilla.mutateAsync({ nombre: nombreLimpio, tipoEspacio, nombreVariante: 'Inicial' })
      setPlantillaId(creada.id)
      setVarianteSeleccionada(creada.id)
      return
    }
    await actualizarCabecera.mutateAsync({ plantillaId, cabecera: { nombre: nombreLimpio, tipoEspacio } })
  })

  const seleccionarVariante = (id: string) => {
    setVarianteSeleccionada(id)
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
      const creada = await crearVariante.mutateAsync({ nombre: base.nombre, tipoEspacio: base.tipoEspacio, nombreVariante: texto })
      setVarianteSeleccionada(creada.id)
    } else {
      if (!varianteActiva) return
      await actualizarVariante.mutateAsync({ id: varianteActiva.id, patch: { nombreVariante: texto } })
      setVarianteSeleccionada(varianteActiva.id)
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
    await eliminarVarianteMut.mutateAsync(varianteActiva.id)
    setEdicionVariante(null)
    setVarianteSeleccionada(null)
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
