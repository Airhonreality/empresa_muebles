// lib/asistente/composicion.ts
// Cableado real del asistente para las rutas de app/api/asistente/**. Es el único punto que une
// los manejadores de ruta.ts con Drizzle (repositorio.ts) y con el cifrado.
import { cifrar } from './cifrado'
import { crearCatalogo, obtenerCatalogoOpenRouter, type CatalogoModelos, type ProveedorConCatalogo } from './catalogo-modelos'
import { herramientasHabilitables } from '../ops/adaptadores/comun'
import { cargarDocumentosDe, type Documento } from './conocimiento'
import { DOCUMENTOS_CONOCIMIENTO } from './conocimiento-generado'
import {
  agregarClaveProveedor,
  cargarConfiguracion,
  conversaciones,
  depsProduccion,
  eliminarClaveProveedor,
  guardarValorConfiguracion,
  leerConfiguracionAdmin,
  propuestasPendientes,
} from './repositorio'
import { atenderMensaje } from './servicio'
import type { SesionEmpleado } from '../auth/session'
import type { DepsCatalogoHttp, DepsClaves, DepsConfiguracion } from './ruta'
import { probarClaveProduccion, type DepsPruebaClave } from './ruta'

const TAMANO_DETALLE = 200

/** Base de conocimiento: módulo generado desde conocimiento/asistente (scripts/generar-conocimiento.ts). Sin lectura de disco. */
const DOCUMENTOS: Documento[] = cargarDocumentosDe(DOCUMENTOS_CONOCIMIENTO)

export const atender = (p: { usuario: SesionEmpleado; conversacionId?: string; mensaje: string }) =>
  atenderMensaje(p, { conversaciones, cargarConfiguracion, turno: depsProduccion(DOCUMENTOS) })

export const listar = (usuarioId: string) => conversaciones.listar(usuarioId)

export async function detalle(conversacionId: string, usuarioId: string) {
  const mensajes = await conversaciones.historial(conversacionId, usuarioId, TAMANO_DETALLE)
  if (mensajes === null) return null
  const propuestas = (await propuestasPendientes(conversacionId, usuarioId)) ?? []
  return { mensajes, propuestas }
}

/** Un catálogo en caché por proveedor (1 hora). Anthropic y Google no tienen listado: ver catalogo-modelos.ts. */
const CATALOGOS: Record<ProveedorConCatalogo, CatalogoModelos> = {
  openrouter: crearCatalogo({ obtener: obtenerCatalogoOpenRouter, ahora: () => new Date() }),
}

export const depsConfiguracion: DepsConfiguracion = {
  leer: () => leerConfiguracionAdmin(),
  guardar: (clave, valor, usuarioId) => guardarValorConfiguracion(clave, valor, usuarioId),
  modelos: (proveedor) => CATALOGOS[proveedor].listar(),
  herramientas: herramientasHabilitables,
  proveedoresConClave: async () => {
    const { claves } = await leerConfiguracionAdmin()
    return [...new Set(claves.filter((k) => k.estado === 'activa' || k.estado === 'enfriada').map((k) => k.proveedor))]
  },
}

export const depsPruebaClave: DepsPruebaClave = {
  probar: probarClaveProduccion,
}

export const depsClaves: DepsClaves = {
  cifrar,
  agregar: (p) => agregarClaveProveedor(p),
  eliminar: (id) => eliminarClaveProveedor(id),
}

export const depsCatalogo: DepsCatalogoHttp = {
  catalogo: (proveedor) => CATALOGOS[proveedor],
}
