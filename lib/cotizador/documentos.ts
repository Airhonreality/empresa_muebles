// Documentos de un proyecto (planos, fichas, enlaces de Drive). Reglas extraídas de lib/data/actions/f7-tienda.ts sin
// cambiar su lógica: las Server Actions del ERP (crearDocumentoProyectoAction, eliminarDocumentoProyectoAction) y las
// operaciones del MCP (ficha.documento_*) llaman a estas mismas funciones. Un documento guarda solo enlaces ya subidos:
// imágenes/archivos del bucket (alojador r2) o un enlace de Drive (alojador drive_veta_erp). `tx` es la base o una transacción.
import { eq } from 'drizzle-orm'
import * as s from '@/lib/db/schema'
import type { AlojadorDocumento, DocumentoProyecto, MacroFaseProyecto } from '@/lib/data/contracts'
import type { FotoRaw } from '@/lib/imagen/tipos'
import { imagenesDocumento } from '@/lib/imagen/interno'
import type { Conexion } from './conexion'

export interface DatosDocumentoCrear {
  proyectoId: string
  etapa: MacroFaseProyecto
  alojador: AlojadorDocumento
  imagenes: FotoRaw[]
  nombre: string
}

/** Devuelve null si ningún enlace es válido para ese alojador (el documento no se crea). */
export async function crearDocumentoEn(tx: Conexion, data: DatosDocumentoCrear): Promise<DocumentoProyecto | null> {
  const imagenes = imagenesDocumento(data.alojador, data.imagenes)
  if (imagenes.length === 0) return null
  const [nuevo] = await tx.insert(s.documentosProyecto).values({
    proyectoId: data.proyectoId, etapa: data.etapa, alojador: data.alojador, imagenes, nombre: data.nombre,
  }).returning()
  return nuevo as unknown as DocumentoProyecto
}

/** Borra el registro del documento. El archivo o enlace ya subido no se borra del almacenamiento. */
export async function eliminarDocumentoEn(tx: Conexion, id: string): Promise<boolean> {
  const [borrado] = await tx.delete(s.documentosProyecto).where(eq(s.documentosProyecto.id, id)).returning()
  return Boolean(borrado)
}
