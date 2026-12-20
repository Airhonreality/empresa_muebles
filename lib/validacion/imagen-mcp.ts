// Fotos que llegan por MCP (ficha de espacios): la misma forma que guarda el ERP (lib/imagen/tipos.ts:
// url, alt, pie y valores) con dos reglas que aplican a la IA:
//  1) la URL es del bucket público y de la carpeta del campo: solo entran archivos que devolvió archivos.subir
//     con el destino de ese campo (lib/r2/bucket.ts);
//  2) cada valor está declarado en el slot del campo (lib/imagen/slots/cotizador.ts) y respeta su tipo y su tope.
// El ERP no aplica (1) y no tiene tope de fotos: el MCP sí, a propósito (ver docs/paridad/ficha.md).
import { z } from 'zod'
import type { CamposSlot, SlotImagen, TipoCampo } from '@/lib/imagen/tipos'
import { LIMITES } from '@/lib/imagen/persistencia'
import { archivosAceptadosDelBucket, esUrlDeCarpetaDeNuestroBucket } from '@/lib/r2/bucket'

/** Tope de fotos por campo en una sola operación. El ERP no pone tope; la IA sí, para no enviar listas sin control. */
export const MAX_FOTOS_MCP = 30

/** Motivo por el que un valor no cumple su declaración, o null si cumple. */
export function motivoValorCampo(declaracion: TipoCampo, valor: string | boolean): string | null {
  if (declaracion.tipo === 'booleano') return typeof valor === 'boolean' ? null : 'debe ser verdadero o falso'
  if (typeof valor !== 'string') return 'debe ser texto'
  if (declaracion.tipo === 'texto') {
    const tope = declaracion.maxLength ?? LIMITES.valorTexto
    return valor.length <= tope ? null : `supera los ${tope} caracteres`
  }
  return declaracion.opciones.includes(valor) ? null : `debe ser una de: ${declaracion.opciones.join(', ')}`
}

/** Forma de una foto de un campo declarado: url, alt, pie y valores (los de la columna jsonb). */
export function esquemaFotoMcp(slot: SlotImagen, carpeta: string) {
  const campos: CamposSlot = slot.campos ?? {}
  return z
    .strictObject({
      url: z.string().trim().min(1).max(500),
      alt: z.string().trim().max(LIMITES.alt).optional(),
      pie: z.string().trim().max(LIMITES.pie).optional(),
      valores: z.record(z.string().min(1).max(60), z.union([z.string(), z.boolean()])).optional(),
    })
    .superRefine((foto, ctx) => {
      if (!esUrlDeCarpetaDeNuestroBucket(foto.url, carpeta)) {
        ctx.addIssue({
          code: 'custom',
          path: ['url'],
          message: `La foto debe venir de archivos.subir con el destino de este campo (carpeta ${carpeta}, bucket público).`,
        })
      }
      for (const [clave, valor] of Object.entries(foto.valores ?? {})) {
        // Propiedad propia, no `campos[clave]`: "constructor" o "toString" heredarían de Object y romperían la validación.
        const declarado = Object.prototype.hasOwnProperty.call(campos, clave)
        if (!declarado) {
          ctx.addIssue({ code: 'custom', path: ['valores', clave], message: `"${clave}" no es un valor declarado para este campo.` })
          continue
        }
        const motivo = motivoValorCampo(campos[clave], valor)
        if (motivo) ctx.addIssue({ code: 'custom', path: ['valores', clave], message: `"${clave}" ${motivo}.` })
      }
    })
}

/** Lista de fotos de un campo: reemplaza la lista completa del campo (igual que el ERP). */
export function esquemaFotosCampoMcp(slot: SlotImagen, carpeta: string) {
  // El tope del slot manda cuando es menor (el ERP lo aplica en la pantalla); el MCP nunca pasa de MAX_FOTOS_MCP.
  const tope = Math.min(slot.max ?? MAX_FOTOS_MCP, MAX_FOTOS_MCP)
  return z.array(esquemaFotoMcp(slot, carpeta)).max(tope, `Máximo ${tope} fotos por campo.`).optional()
}

/** Lo mismo que esquemaFotosCampoMcp, y además una misma url no puede repetirse: la galería guardaría una sola copia sin avisar. */
export function esquemaFotosCampoMcpSinRepetir(slot: SlotImagen, carpeta: string) {
  return esquemaFotosCampoMcp(slot, carpeta).superRefine((lista, ctx) => {
    if (lista && new Set(lista.map((f) => f.url)).size !== lista.length) {
      ctx.addIssue({ code: 'custom', message: 'Una misma foto no puede repetirse en la lista.' })
    }
  })
}

/**
 * Una sola foto (una url) que tiene que estar directamente en la carpeta de su destino, en nuestro bucket. No se aceptan
 * URLs de fuera: el ERP y la web pública la muestran tal cual. `mensaje` le dice al modelo qué destino usar.
 */
export function esquemaFotoUnicaMcp(carpeta: string, mensaje: string) {
  return z.url('La imagen debe ser una URL').max(500).refine((u) => esUrlDeCarpetaDeNuestroBucket(u, carpeta), mensaje)
}

/**
 * Lista de archivos de un campo (fichas técnicas, planos): URLs de la carpeta del campo, sin repetir.
 * Además de la regla de carpeta, cada URL tiene que pasar el mismo filtro que el ERP usa al guardar
 * (archivosAceptadosDelBucket, lib/r2/bucket.ts). Si no pasa, se rechaza aquí, antes de escribir, en
 * vez de guardarse sin que nadie lo note.
 */
export function esquemaArchivosCampoMcp(carpeta: string) {
  const url = z
    .string()
    .trim()
    .min(1)
    .max(500)
    .superRefine((u, ctx) => {
      if (!esUrlDeCarpetaDeNuestroBucket(u, carpeta)) {
        ctx.addIssue({
          code: 'custom',
          message: `El archivo debe venir de archivos.subir con el destino de este campo (carpeta ${carpeta}, bucket público).`,
        })
        return
      }
      if (archivosAceptadosDelBucket([u]).length !== 1) {
        ctx.addIssue({ code: 'custom', message: 'El ERP no conservaría este archivo al guardarlo. Revisar la configuración de R2 (CF_R2_PUBLIC_DOMAIN).' })
      }
    })
  return z
    .array(url)
    .max(MAX_FOTOS_MCP, `Máximo ${MAX_FOTOS_MCP} archivos por campo.`)
    .superRefine((lista, ctx) => {
      if (new Set(lista).size !== lista.length) ctx.addIssue({ code: 'custom', message: 'Hay archivos repetidos en la lista.' })
    })
    .optional()
}
