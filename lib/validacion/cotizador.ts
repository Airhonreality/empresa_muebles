// Schemas Zod del borde de escritura del cotizador — Lote 1 (crítico: dinero/contratos) del plan
// archivado `plan_zod_validacion_runtime.md`. Cubre ítems, espacios/jornadas, parámetros
// financieros y cliente: las acciones que más directamente tocan plata y las primeras en
// perderse si se cae en silencio (ver diagnóstico de UI del cotizador, 2026-09-30).
//
// Deliberadamente conservador en el formato de ids: NO se exige `z.uuid()` en ids/llaves
// foráneas porque datos de prueba/semilla existentes (ver lib/data/queries/optimistic.test.ts)
// usan ids no-UUID (`'esp-1'`, `'it-1'`); exigir UUID rechazaría payloads legítimos que la propia
// base de datos no considera inválidos. Se valida forma y tipo, no una convención de id.
import { z } from 'zod'

/** Campo numérico guardado como texto (columnas `numeric` de Postgres) — no negativo y finito.
 *  Rechazar acá un `"abc"` o un negativo da un error claro en vez de dejar que Postgres lo
 *  rechace más tarde con un mensaje críptico, o peor, que `Number(...)` lo convierta en NaN/0
 *  en silencio más adelante en el camino. */
const numeroDecimalTexto = z
  .string()
  .refine((v) => Number.isFinite(Number(v)) && Number(v) >= 0, {
    message: 'debe ser un número no negativo',
  })

/* t-195: monto en pesos enteros, no negativo, dentro de numeric(14,2) (máx. 12 dígitos enteros).
   Acepta "250000" o "250000.00" (lo que devuelve Postgres); rechaza decimales reales. */
const montoCopTexto = z
  .string()
  .regex(/^\d{1,12}(\.0{1,2})?$/, { message: 'debe ser un monto en pesos enteros (sin decimales), máximo 12 dígitos' })

const idNoVacio = z.string().trim().min(1, 'no puede estar vacío')
const textoOpcional = z.string().nullable().optional()

const fuenteReferencialEnum = z.enum(['electrodomestico', 'obra_civil', 'servicio_tercero', 'otro'])

const camposPersonalizadosSchema = z.array(z.object({ clave: z.string(), valor: z.string() }))

// --- Ítems ---

export const itemCrearSchema = z.object({
  id: idNoVacio.optional(),
  varianteId: idNoVacio,
  catalogoId: idNoVacio.nullable(),
  cantidad: numeroDecimalTexto,
  precioUnitario: montoCopTexto.optional(),
  nombrePersonalizado: textoOpcional,
  anulado: z.boolean().optional(),
  esReferencial: z.boolean().optional(),
  fuenteReferencial: fuenteReferencialEnum.nullable().optional(),
  grupoReferencial: textoOpcional,
  comentario: textoOpcional,
  grupoItemId: textoOpcional,
  fotoUrl: textoOpcional,
  marca: textoOpcional,
  referencia: textoOpcional,
  color: textoOpcional,
  dimensiones: textoOpcional,
  acabado: textoOpcional,
  espesor: textoOpcional,
  camposPersonalizados: camposPersonalizadosSchema.optional(),
  // 🆕 Jornadas por item (Fase 3.2, 2026-10-29)
  jornadasDesarrolloTecnico: numeroDecimalTexto.optional(),
  jornadasEnsamblajeTaller: numeroDecimalTexto.optional(),
  jornadasInstalacionObra: numeroDecimalTexto.optional(),
})
export type ItemCrearInput = z.infer<typeof itemCrearSchema>

export const itemActualizarSchema = z.object({
  catalogoId: idNoVacio.nullable().optional(),
  cantidad: numeroDecimalTexto.optional(),
  precioUnitario: montoCopTexto.optional(),
  nombrePersonalizado: textoOpcional,
  anulado: z.boolean().optional(),
  esReferencial: z.boolean().optional(),
  fuenteReferencial: fuenteReferencialEnum.nullable().optional(),
  grupoReferencial: textoOpcional,
  comentario: textoOpcional,
  grupoItemId: textoOpcional,
  fotoUrl: textoOpcional,
  marca: textoOpcional,
  referencia: textoOpcional,
  color: textoOpcional,
  dimensiones: textoOpcional,
  acabado: textoOpcional,
  espesor: textoOpcional,
  camposPersonalizados: camposPersonalizadosSchema.optional(),
  // 🆕 Jornadas por item (Fase 3.2, 2026-10-29)
  jornadasDesarrolloTecnico: numeroDecimalTexto.optional(),
  jornadasEnsamblajeTaller: numeroDecimalTexto.optional(),
  jornadasInstalacionObra: numeroDecimalTexto.optional(),
})
export type ItemActualizarInput = z.infer<typeof itemActualizarSchema>

// --- Espacios / jornadas ---

/** Forma persistida de una foto del espacio (t-200): URL + alt/pie/valores opcionales. */
const imagenGuardadaSchema = z.object({
  url: z.string(),
  alt: z.string().max(200).optional(),
  pie: z.string().max(160).optional(),
  valores: z.record(z.string(), z.union([z.string(), z.boolean()])).optional(),
})
/** Acepta la forma vieja (URL) y la nueva (objeto) mientras conviven en la base. */
const fotoEntradaSchema = z.union([z.string(), imagenGuardadaSchema])

export const espacioCrearSchema = z.object({
  id: idNoVacio.optional(),
  proyectoId: idNoVacio,
  nombreEspacio: z.string().trim().min(1, 'no puede estar vacío'),
  nombreVariante: z.string().trim().min(1).optional(),
  tipoEspacio: textoOpcional,
  descripcion: textoOpcional,
  activa: z.boolean().optional(),
  visibleEnPropuestaPublica: z.boolean().optional(),
  orden: z.number().int().nonnegative().optional(),
  jornadasDesarrolloTecnico: numeroDecimalTexto.optional(),
  jornadasEnsamblajeTaller: numeroDecimalTexto.optional(),
  jornadasInstalacionObra: numeroDecimalTexto.optional(),
  fotosEspacio: z.array(fotoEntradaSchema).optional(),
  fotosDisenio: z.array(fotoEntradaSchema).optional(),
  fotosReferencia: z.array(fotoEntradaSchema).optional(),
  imagenesEspacio: z.array(imagenGuardadaSchema).optional(),
  imagenesDisenio: z.array(imagenGuardadaSchema).optional(),
  imagenesReferencia: z.array(imagenGuardadaSchema).optional(),
})
export type EspacioCrearInput = z.infer<typeof espacioCrearSchema>

export const espacioActualizarSchema = z.object({
  nombreEspacio: z.string().trim().min(1, 'no puede estar vacío').optional(),
  nombreVariante: z.string().trim().min(1).optional(),
  tipoEspacio: textoOpcional,
  descripcion: textoOpcional,
  activa: z.boolean().optional(),
  visibleEnPropuestaPublica: z.boolean().optional(),
  fotosEspacio: z.array(fotoEntradaSchema).optional(),
  fotosDisenio: z.array(fotoEntradaSchema).optional(),
  fotosReferencia: z.array(fotoEntradaSchema).optional(),
  imagenesEspacio: z.array(imagenGuardadaSchema).optional(),
  imagenesDisenio: z.array(imagenGuardadaSchema).optional(),
  imagenesReferencia: z.array(imagenGuardadaSchema).optional(),
})
export type EspacioActualizarInput = z.infer<typeof espacioActualizarSchema>

export const jornadasSchema = z.object({
  jornadasDesarrolloTecnico: numeroDecimalTexto,
  jornadasEnsamblajeTaller: numeroDecimalTexto,
  jornadasInstalacionObra: numeroDecimalTexto,
})
export type JornadasInput = z.infer<typeof jornadasSchema>

// --- Parámetros financieros ---

export const parametrosFinancierosSchema = z.object({
  aplicaIva: z.boolean().optional(),
  porcentajeIva: numeroDecimalTexto.optional(),
  garantiaAnios: z.number().int().nonnegative().optional(),
  costosOperativos: montoCopTexto.optional(),
  imprevistosInstalacion: montoCopTexto.optional(),
  descuentoComercial: montoCopTexto.optional(),
  ajusteArbitrario: montoCopTexto.optional(),
})
export type ParametrosFinancierosInput = z.infer<typeof parametrosFinancierosSchema>

// --- Cliente ---

export const clienteCrearSchema = z.object({
  id: idNoVacio.optional(),
  nombre: z.string().trim().min(1, 'no puede estar vacío'),
  documento: textoOpcional,
  telefono: textoOpcional,
  email: textoOpcional,
  domicilio: textoOpcional,
})
export type ClienteCrearInput = z.infer<typeof clienteCrearSchema>

export const clienteActualizarSchema = z.object({
  nombre: z.string().trim().min(1, 'no puede estar vacío').optional(),
  documento: textoOpcional,
  telefono: textoOpcional,
  email: textoOpcional,
  domicilio: textoOpcional,
})
export type ClienteActualizarInput = z.infer<typeof clienteActualizarSchema>

// --- Plantillas de espacio (patrón prototipo: clase vs instancia) ---

export const plantillaCrearSchema = z.object({
  id: idNoVacio.optional(),
  nombre: z.string().trim().min(1, 'no puede estar vacío'),
  nombreVariante: z.string().trim().min(1, 'no puede estar vacío').optional(),
  tipoEspacio: idNoVacio,
  descripcion: textoOpcional,
  icono: textoOpcional,
  orden: z.number().int().nonnegative().optional(),
  activa: z.boolean().optional(),
  jornadasDesarrolloTecnico: numeroDecimalTexto.optional(),
  jornadasEnsamblajeTaller: numeroDecimalTexto.optional(),
  jornadasInstalacionObra: numeroDecimalTexto.optional(),
})
export type PlantillaCrearInput = z.infer<typeof plantillaCrearSchema>

export const plantillaActualizarSchema = z.object({
  nombre: z.string().trim().min(1, 'no puede estar vacío').optional(),
  nombreVariante: z.string().trim().min(1, 'no puede estar vacío').optional(),
  tipoEspacio: idNoVacio.optional(),
  descripcion: textoOpcional,
  icono: textoOpcional,
  orden: z.number().int().nonnegative().optional(),
  activa: z.boolean().optional(),
  jornadasDesarrolloTecnico: numeroDecimalTexto.optional(),
  jornadasEnsamblajeTaller: numeroDecimalTexto.optional(),
  jornadasInstalacionObra: numeroDecimalTexto.optional(),
})
export type PlantillaActualizarInput = z.infer<typeof plantillaActualizarSchema>

export const plantillaGrupoCrearSchema = z.object({
  id: idNoVacio.optional(),
  plantillaEspacioId: idNoVacio,
  nombre: z.string().trim().min(1, 'no puede estar vacío'),
  padreId: textoOpcional,
  orden: z.number().int().nonnegative().optional(),
  jornadasDesarrolloTecnico: numeroDecimalTexto.optional(),
  jornadasEnsamblajeTaller: numeroDecimalTexto.optional(),
  jornadasInstalacionObra: numeroDecimalTexto.optional(),
})
export type PlantillaGrupoCrearInput = z.infer<typeof plantillaGrupoCrearSchema>

export const plantillaItemCrearSchema = z.object({
  id: idNoVacio.optional(),
  plantillaEspacioId: idNoVacio,
  plantillaGrupoId: textoOpcional,
  catalogoId: textoOpcional,
  nombrePersonalizado: z.string().trim().min(1, 'no puede estar vacío'),
  cantidad: numeroDecimalTexto.optional(),
  precioUnitario: montoCopTexto.optional(),
  esReferencial: z.boolean().optional(),
  fuenteReferencial: fuenteReferencialEnum.nullable().optional(),
  grupoReferencial: textoOpcional,
  orden: z.number().int().nonnegative().optional(),
})
export type PlantillaItemCrearInput = z.infer<typeof plantillaItemCrearSchema>

export const plantillaGrupoActualizarSchema = z.object({
  nombre: z.string().trim().min(1, 'no puede estar vacío').optional(),
  padreId: textoOpcional,
  orden: z.number().int().nonnegative().optional(),
})
export type PlantillaGrupoActualizarInput = z.infer<typeof plantillaGrupoActualizarSchema>

/** Parche de ítem de plantilla. `plantillaGrupoId` = grupo de la plantilla (null = sin grupo).
 *  `precioUnitario` solo se acepta para referencial: la regla se aplica en la acción, con el estado resultante. */
export const plantillaItemActualizarSchema = z.object({
  catalogoId: textoOpcional,
  nombrePersonalizado: z.string().trim().min(1, 'no puede estar vacío').optional(),
  cantidad: numeroDecimalTexto.optional(),
  precioUnitario: montoCopTexto.optional(),
  plantillaGrupoId: textoOpcional,
  esReferencial: z.boolean().optional(),
  fuenteReferencial: fuenteReferencialEnum.nullable().optional(),
  grupoReferencial: textoOpcional,
  orden: z.number().int().nonnegative().optional(),
})
export type PlantillaItemActualizarInput = z.infer<typeof plantillaItemActualizarSchema>
