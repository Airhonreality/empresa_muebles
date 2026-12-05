import { useState } from 'react'

/**
 * Estado del formulario "Ítem a medida (sin catálogo)" de una variante. Extraído de
 * VarianteContenido sin cambios de comportamiento: los valores persisten entre aperturas
 * igual que antes (viven en el orquestador, que siempre está montado).
 */
export function useItemLibreVariante() {
  const [creando, setCreando] = useState(false)
  const [nombre, setNombre] = useState('')
  const [cantidad, setCantidad] = useState('1')
  const [precio, setPrecio] = useState('0')
  const [esRef, setEsRef] = useState(false)
  return { creando, setCreando, nombre, setNombre, cantidad, setCantidad, precio, setPrecio, esRef, setEsRef }
}
