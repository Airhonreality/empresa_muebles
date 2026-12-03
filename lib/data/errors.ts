// lib/data/errors.ts
// Errores de negocio reutilizables — sin 'use server', importables desde
// cualquier lado (servidor, cliente, tests).

/**
 * Error de negocio para eliminaciones de variantes rechazadas por la Guardia de
 * Integridad (ZN-003): no se borran variantes que ya entraron a producción
 * (tienen BOM en bom_material o módulos propios en modulos).
 */
export class VarianteNoEliminableError extends Error {
  constructor(motivo: string) {
    super(motivo)
    this.name = 'VarianteNoEliminableError'
  }
}
/**
 * Código estable de documento duplicado en personas (`personas_documento_unique`).
 * Viaja en `message` además de en `codigo`: las acciones de servidor de Next no siempre conservan
 * la clase ni sus propiedades al llegar al cliente, así que la pantalla compara el código, nunca el texto visible.
 */
export const CODIGO_DOCUMENTO_DUPLICADO = 'DOCUMENTO_DUPLICADO' as const

/** Error tipado: ya existe una persona activa o inactiva con ese documento. */
export class DocumentoDuplicado extends Error {
  readonly codigo = CODIGO_DOCUMENTO_DUPLICADO
  constructor() {
    super(CODIGO_DOCUMENTO_DUPLICADO)
    this.name = 'DocumentoDuplicado'
  }
}

/** Verdadero si el error es de documento duplicado, por código (no por texto del mensaje visible). */
export function esDocumentoDuplicado(err: unknown): boolean {
  if (!(err instanceof Error)) return false
  const codigo = (err as { codigo?: unknown }).codigo
  return codigo === CODIGO_DOCUMENTO_DUPLICADO || err.message === CODIGO_DOCUMENTO_DUPLICADO
}

/**
 * Verdadero si el error de Postgres es la violación del índice único de documento de personas
 * (postgres.js: code '23505' y constraint_name). Pura: sin base, testeable directamente.
 */
export function esViolacionDocumentoDuplicado(err: unknown): boolean {
  const e = err as { code?: string; constraint_name?: string } | undefined
  return e?.code === '23505' && e?.constraint_name === 'personas_documento_unique'
}
