// lib/ops/entidades/catalogo-ia.ts
// Operaciones del área catálogo y clientes que faltaban en el MCP (orden del Supervisor: la IA gestiona lo que un
// humano gestiona en el ERP, con las mismas reglas). Cubre: edición de clientes y sus cotizaciones, productos del
// catálogo (consultar, editar precios y datos, anular, proveedor), proveedores (editar, cuentas bancarias y llaves de pago) y parámetros del sistema con
// historial (tarifas por hora, arriendo, días hábiles, porcentajes).
//
// Cada escritura sigue el ciclo de propuesta: proponer valida sin escribir; aplicar corre dentro de la transacción de la
// confirmación y vuelve a validar. Las reglas son las MISMAS que usa la UI: documento único (clientes-reglas.ts), precios
// y stock (productos-reglas.ts), publicación con imagen, pesos enteros para tarifas (lib/utils/monto-entrada.ts).
//
// Lo que ya existía (clientes.buscar/crear/consultar, proveedores.buscar/crear/consultar, catalogo.producto_crear,
// catalogo.productos_buscar) vive en sus archivos de origen y no se duplica aquí.
import { z } from 'zod'
import { asc, desc, eq } from 'drizzle-orm'
import * as s from '@/lib/db/schema'
import { definir, type OperacionDefinida } from '../definir'
import type { Ejecutor } from '../repositorio'
import { buscarEnLista } from '../busqueda'
import { esquemaLimite, limiteDe } from '../limites'
import { EntradaInvalida, ErrorDuplicado, NoEncontrado } from '../errores'
import type { DominioCatalogo } from '../dominios'
import { formatoPesos } from './cotizacion-logica'
import { mensajeDocumentoDuplicado, verificarDocumentoUnico, verificarDocumentoUnicoBloqueado } from '@/lib/validacion/clientes-reglas'
import { MENSAJE_PUBLICAR_SIN_PRECIO_O_IMAGEN, TIPOS_PRODUCTO, validarImagenesProducto, validarPreciosProducto } from '@/lib/validacion/productos-reglas'
import { esquemaCamposPersonalizadosMcp } from './productos'
import { esquemaArchivosCampoMcp, esquemaFotosCampoMcp } from '@/lib/validacion/imagen-mcp'
import { SLOT_PRODUCTO_GALERIA } from '@/lib/imagen/slots/catalogo'
import { galeriaAGuardar } from '@/lib/imagen/galerias'
import { leerImagenes } from '@/lib/imagen/persistencia'
import { PREFIJO_CATALOGO_FICHA_TECNICA, PREFIJO_CATALOGO_PRODUCTO_IMAGEN } from '@/lib/r2/prefijos'
import { MENSAJE_SOLO_PESOS_ENTEROS, parsearMontoEntrada } from '@/lib/utils/monto-entrada'
import {
  actualizarCuentaBancariaProveedor,
  crearCuentaBancariaProveedor,
  eliminarCuentaBancariaProveedor,
  type CamposCuentaProveedor,
  type FilaCuentaProveedor,
} from '@/lib/modules/compras/cuentas-bancarias-proveedor'

const UUID = z.uuid('debe ser un identificador válido')
const CORREO = z
  .string()
  .trim()
  .max(120)
  .refine((v) => v === '' || z.email().safeParse(v).success, { message: 'El correo no es válido' })

// ── Clientes ─────────────────────────────────────────────────────────

const CAMPOS_CLIENTE = ['nombre', 'documento', 'telefono', 'email', 'domicilio'] as const

const esquemaClienteEditar = z
  .object({
    clienteId: z.uuid('clienteId debe ser un identificador válido'),
    nombre: z.string().trim().min(1, 'El nombre del cliente no puede estar vacío').max(120).optional(),
    documento: z.string().trim().max(30).optional(),
    telefono: z.string().trim().max(40).optional(),
    email: CORREO.optional(),
    domicilio: z.string().trim().max(200).optional(),
  })
  .refine((e) => CAMPOS_CLIENTE.some((c) => e[c] !== undefined), { message: 'Indica al menos un dato del cliente que cambiar' })

type EntradaClienteEditar = z.infer<typeof esquemaClienteEditar>

const ETIQUETA_CLIENTE: Record<(typeof CAMPOS_CLIENTE)[number], string> = {
  nombre: 'nombre',
  documento: 'documento',
  telefono: 'teléfono',
  email: 'correo',
  domicilio: 'domicilio',
}

/** Vacío = borrar el dato (null), como en actualizarClienteAction. */
function cambiosCliente(e: EntradaClienteEditar): Partial<typeof s.clientes.$inferInsert> {
  const c: Partial<typeof s.clientes.$inferInsert> = {}
  if (e.nombre !== undefined) c.nombre = e.nombre
  if (e.documento !== undefined) c.documento = e.documento === '' ? null : e.documento
  if (e.telefono !== undefined) c.telefono = e.telefono === '' ? null : e.telefono
  if (e.email !== undefined) c.email = e.email === '' ? null : e.email
  if (e.domicilio !== undefined) c.domicilio = e.domicilio === '' ? null : e.domicilio
  return c
}

async function leerCliente(ex: Ejecutor, id: string): Promise<typeof s.clientes.$inferSelect> {
  const [fila] = await ex.select().from(s.clientes).where(eq(s.clientes.id, id)).limit(1)
  if (!fila) throw new NoEncontrado('No existe un cliente con ese id.')
  return fila
}

function resumenClienteEditar(actual: typeof s.clientes.$inferSelect, e: EntradaClienteEditar): string {
  const partes = CAMPOS_CLIENTE.flatMap((c) => {
    const v = e[c]
    if (v === undefined) return []
    return [`${ETIQUETA_CLIENTE[c]} → ${v === '' ? '(vacío)' : `"${v}"`}`]
  })
  return `Editar cliente "${actual.nombre}": ${partes.join('; ')}.`
}

export const clientesEditar = definir({
  nombre: 'clientes.editar',
  descripcion: `Cambia datos de un cliente existente (nombre, documento, teléfono, correo, domicilio): solo los campos que indiques; un valor vacío borra ese dato. Busca el cliente con clientes.buscar y usa su id. Requiere confirmación. Un documento no puede repetir el de otro cliente: en ese caso te devuelve el id del cliente que ya lo tiene.`,
  dominio: 'clientes',
  tipo: 'escritura',
  permiso: 'clientes:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['clientes'],
  produce: ['clientes'],
  entrada: esquemaClienteEditar,
  salida: z.object({ clienteId: z.string() }),
  proponer: async (entrada, ctx) => {
    const actual = await leerCliente(ctx.ex, entrada.clienteId)
    const doc = entrada.documento?.trim()
    if (doc) {
      const existente = await verificarDocumentoUnico(ctx.ex, doc, entrada.clienteId)
      if (existente) {
        await ctx.producir('clientes', existente)
        throw new ErrorDuplicado(mensajeDocumentoDuplicado(existente), existente)
      }
    }
    return { resumen: resumenClienteEditar(actual, entrada), payload: { entrada } }
  },
  aplicar: async (payload, tx) => {
    const entrada = esquemaClienteEditar.parse((payload as { entrada: unknown }).entrada)
    const doc = entrada.documento?.trim()
    if (doc) {
      // Mismo bloqueo que la UI: dos ediciones concurrentes del mismo documento no pasan ambas la comprobación.
      const existente = await verificarDocumentoUnicoBloqueado(tx, doc, entrada.clienteId)
      if (existente) throw new ErrorDuplicado(mensajeDocumentoDuplicado(existente), existente)
    }
    const [fila] = await tx
      .update(s.clientes)
      .set({ ...cambiosCliente(entrada), updatedAt: new Date().toISOString() })
      .where(eq(s.clientes.id, entrada.clienteId))
      .returning({ id: s.clientes.id })
    if (!fila) throw new NoEncontrado('No existe un cliente con ese id.')
    return { clienteId: fila.id }
  },
})

export const clientesProyectos = definir({
  nombre: 'clientes.proyectos',
  descripcion: `Lista las cotizaciones (proyectos) de un cliente, las más recientes primero: código, nombre, estado y fecha. Usa el id que dio clientes.buscar. Cada cotización devuelta queda disponible para cotizacion.consultar.`,
  dominio: 'clientes',
  tipo: 'lectura',
  permiso: 'clientes:leer',
  superficies: ['chat', 'mcp'],
  produce: ['cotizaciones'],
  entrada: z.strictObject({
    clienteId: UUID,
    limite: esquemaLimite.optional(),
  }),
  salida: z.object({
    total: z.number(),
    proyectos: z.array(
      z.object({
        id: z.string(),
        codigo: z.string().nullable(),
        nombreProyecto: z.string(),
        estado: z.string(),
        creadoEn: z.string(),
      }),
    ),
  }),
  ejecutar: async ({ clienteId, limite }, ctx) => {
    await leerCliente(ctx.ex, clienteId)
    const filas = await ctx.ex
      .select({
        id: s.proyectos.id,
        codigo: s.proyectos.codigo,
        nombreProyecto: s.proyectos.nombreProyecto,
        estado: s.proyectos.estado,
        creadoEn: s.proyectos.createdAt,
      })
      .from(s.proyectos)
      .where(eq(s.proyectos.clienteId, clienteId))
      .orderBy(desc(s.proyectos.createdAt))
    const recortadas = filas.slice(0, limiteDe(limite))
    for (const p of recortadas) await ctx.producir('cotizaciones', p.id)
    return {
      total: filas.length,
      proyectos: recortadas.map((p) => ({ id: p.id, codigo: p.codigo, nombreProyecto: p.nombreProyecto, estado: p.estado, creadoEn: p.creadoEn })),
    }
  },
})

// ── Catálogo de productos ───────────────────────────────────────────

type FilaProducto = typeof s.productosCatalogo.$inferSelect

const esAdmin = (usuario: { rol: string }) => usuario.rol === 'admin'

const PRECIO = /^\d{1,12}(\.\d{1,2})?$/
const MENSAJE_PRECIO = 'el precio debe ser un número mayor o igual que cero, con hasta 2 decimales (texto, sin separadores)'
const precio = z.string().regex(PRECIO, MENSAJE_PRECIO)

const CAMPOS_PRODUCTO = ['descripcion', 'unidadMedida', 'categoriaComercial', 'tipo', 'precioPublico', 'precioDirecto', 'stockActual', 'publicadoWeb', 'imagenes', 'fichaTecnicaUrls', 'camposPersonalizados'] as const

const esquemaProductoEditar = z
  .object({
    productoId: z.uuid('productoId debe ser un identificador válido'),
    descripcion: z.string().trim().min(1, 'La descripción del producto no puede estar vacía').max(200).optional(),
    unidadMedida: z.string().trim().min(1, 'La unidad no puede estar vacía').max(20).optional(),
    categoriaComercial: z.string().trim().max(80).nullable().optional(),
    tipo: z.enum(TIPOS_PRODUCTO, { error: 'tipo debe ser producto_fijo, insumo, herraje o servicio.' }).nullable().optional(),
    precioPublico: precio.optional(),
    precioDirecto: precio.nullable().optional(),
    stockActual: z.number().int().min(0, 'El stock no puede ser negativo').max(1_000_000).optional(),
    publicadoWeb: z.boolean().optional(),
    imagenes: esquemaFotosCampoMcp(SLOT_PRODUCTO_GALERIA, PREFIJO_CATALOGO_PRODUCTO_IMAGEN),
    fichaTecnicaUrls: esquemaArchivosCampoMcp(PREFIJO_CATALOGO_FICHA_TECNICA),
    camposPersonalizados: esquemaCamposPersonalizadosMcp.optional(),
  })
  .refine((e) => CAMPOS_PRODUCTO.some((c) => e[c] !== undefined), { message: 'Indica al menos un dato del producto que cambiar' })

type EntradaProductoEditar = z.infer<typeof esquemaProductoEditar>

async function leerProducto(ex: Ejecutor, id: string): Promise<FilaProducto> {
  const [fila] = await ex.select().from(s.productosCatalogo).where(eq(s.productosCatalogo.id, id)).limit(1)
  if (!fila) throw new NoEncontrado('No existe un producto con ese id.')
  return fila
}

/** Imagen o galería: lo mismo que exige la UI para publicar (R5, t-139). */
const tieneImagen = (p: FilaProducto): boolean => Boolean(p.imagenUrl) || (Array.isArray(p.galeriaImagenesUrl) && p.galeriaImagenesUrl.length > 0)

/** Imágenes en el orden de la pantalla: la principal y luego la galería, con alt y pie cuando los tienen. */
const imagenesDelProducto = (p: FilaProducto) => [
  ...(p.imagenUrl ? [{ url: p.imagenUrl }] : []),
  ...leerImagenes(p.galeriaImagenesUrl).map(({ url, alt, pie }) => ({ url, alt, pie })),
]

/** Estado que quedaría tras el cambio: se valida el resultado final, no solo el parche (como actualizarProductoCatalogoAction). */
function motivoProductoFinal(actual: FilaProducto, e: EntradaProductoEditar): string | null {
  const precioPublico = e.precioPublico ?? actual.precioPublico
  const precioDirecto = e.precioDirecto !== undefined ? e.precioDirecto : actual.precioDirecto
  const stock = e.stockActual ?? actual.stockActual
  const publicadoWeb = e.publicadoWeb ?? actual.publicadoWeb
  const porPrecios = validarPreciosProducto({ precioPublico, precioDirecto, stock })
  if (porPrecios) return porPrecios
  const porImagenes = validarImagenesProducto(e.imagenes)
  if (porImagenes) return porImagenes
  // Publicar exige precio e imagen en el estado final: si el cambio trae imágenes, cuenta la lista nueva (vacía = sin imagen).
  const conImagen = e.imagenes !== undefined ? e.imagenes.length > 0 : tieneImagen(actual)
  if (publicadoWeb && (!precioPublico || !conImagen)) return MENSAJE_PUBLICAR_SIN_PRECIO_O_IMAGEN
  return null
}

function cambiosProducto(e: EntradaProductoEditar): Partial<typeof s.productosCatalogo.$inferInsert> {
  const c: Partial<typeof s.productosCatalogo.$inferInsert> = {}
  if (e.descripcion !== undefined) c.descripcion = e.descripcion
  if (e.unidadMedida !== undefined) c.unidadMedida = e.unidadMedida
  if (e.categoriaComercial !== undefined) c.categoriaComercial = e.categoriaComercial === null || e.categoriaComercial === '' ? null : e.categoriaComercial
  if (e.precioPublico !== undefined) c.precioPublico = e.precioPublico
  if (e.precioDirecto !== undefined) c.precioDirecto = e.precioDirecto
  if (e.stockActual !== undefined) c.stockActual = e.stockActual
  if (e.publicadoWeb !== undefined) c.publicadoWeb = e.publicadoWeb
  if (e.tipo !== undefined) c.tipo = e.tipo
  // Las imágenes reemplazan la lista completa: la primera es la principal (imagenUrl) y el resto va en la galería.
  if (e.imagenes !== undefined) {
    const [principal, ...galeria] = e.imagenes
    c.imagenUrl = principal?.url ?? null
    c.galeriaImagenesUrl = galeriaAGuardar(galeria)
  }
  if (e.fichaTecnicaUrls !== undefined) c.fichaTecnicaUrls = e.fichaTecnicaUrls
  if (e.camposPersonalizados !== undefined) c.camposPersonalizados = e.camposPersonalizados
  return c
}

function resumenProductoEditar(actual: FilaProducto, e: EntradaProductoEditar): string {
  const partes: string[] = []
  if (e.descripcion !== undefined) partes.push(`descripción → "${e.descripcion}"`)
  if (e.unidadMedida !== undefined) partes.push(`unidad → ${e.unidadMedida}`)
  if (e.categoriaComercial !== undefined) partes.push(`categoría → ${e.categoriaComercial || '(ninguna)'}`)
  if (e.precioPublico !== undefined) partes.push(`precio público ${formatoPesos(Number(actual.precioPublico ?? 0))} → ${formatoPesos(Number(e.precioPublico))}`)
  if (e.precioDirecto !== undefined) partes.push(`precio directo → ${e.precioDirecto === null ? '(ninguno)' : formatoPesos(Number(e.precioDirecto))}`)
  if (e.stockActual !== undefined) partes.push(`stock ${actual.stockActual ?? 0} → ${e.stockActual}`)
  if (e.publicadoWeb !== undefined) partes.push(`publicado en la web → ${e.publicadoWeb ? 'sí' : 'no'}`)
  if (e.tipo !== undefined) partes.push(`tipo → ${e.tipo ?? '(ninguno)'}`)
  if (e.imagenes !== undefined) partes.push(`imágenes → ${e.imagenes.length} (reemplazan la lista)`)
  if (e.fichaTecnicaUrls !== undefined) partes.push(`ficha técnica → ${e.fichaTecnicaUrls.length} archivo(s) (reemplazan la lista)`)
  if (e.camposPersonalizados !== undefined) partes.push(`campos personalizados → ${e.camposPersonalizados.length} (reemplazan la lista)`)
  return `Editar producto "${actual.descripcion}" (SKU ${actual.sku}): ${partes.join('; ')}.`
}

export const catalogoProductoConsultar = definir({
  nombre: 'catalogo.producto_consultar',
  descripcion: `Devuelve un producto del catálogo por su id (el que dio catalogo.productos_buscar): descripción, SKU, unidad, categoría, tipo, precio público y directo, stock, proveedor, si está publicado en la web, imágenes (la principal primero, con alt y pie), ficha técnica, si tiene imagen y si está anulado.`,
  dominio: 'catalogo',
  tipo: 'lectura',
  permiso: 'catalogo:leer',
  superficies: ['chat', 'mcp'],
  entrada: z.strictObject({ id: UUID }),
  salida: z.object({
    id: z.string(),
    sku: z.string(),
    descripcion: z.string(),
    unidadMedida: z.string().nullable(),
    categoriaComercial: z.string().nullable(),
    precioPublico: z.string().nullable(),
    precioDirecto: z.string().nullable(),
    stockActual: z.number().nullable(),
    proveedorId: z.string().nullable(),
    publicadoWeb: z.boolean(),
    tipo: z.string().nullable(),
    tieneImagen: z.boolean(),
    imagenes: z.array(z.object({ url: z.string(), alt: z.string().optional(), pie: z.string().optional() })),
    fichaTecnicaUrls: z.array(z.string()),
    camposPersonalizados: z.array(z.object({ clave: z.string(), valor: z.string() })),
    anulado: z.boolean(),
  }),
  ejecutar: async ({ id }, ctx) => {
    const p = await leerProducto(ctx.ex, id)
    return {
      id: p.id,
      sku: p.sku,
      descripcion: p.descripcion,
      unidadMedida: p.unidadMedida,
      categoriaComercial: p.categoriaComercial,
      precioPublico: p.precioPublico,
      precioDirecto: p.precioDirecto,
      stockActual: p.stockActual,
      proveedorId: p.proveedorId,
      publicadoWeb: p.publicadoWeb,
      tipo: p.tipo ?? null,
      tieneImagen: tieneImagen(p),
      imagenes: imagenesDelProducto(p),
      fichaTecnicaUrls: Array.isArray(p.fichaTecnicaUrls) ? p.fichaTecnicaUrls : [],
      camposPersonalizados: Array.isArray(p.camposPersonalizados) ? p.camposPersonalizados : [],
      anulado: p.anulado,
    }
  },
})

export const catalogoProductoEditar = definir({
  nombre: 'catalogo.producto_editar',
  descripcion: `Cambia datos de un producto del catálogo: descripción, unidad, categoría, tipo, precio público, precio directo, stock, publicación en la web, imágenes, ficha técnica y campos personalizados (solo los campos que indiques; las imágenes, la ficha técnica y los campos personalizados reemplazan la lista completa, y la primera imagen es la principal). El proveedor se cambia con catalogo.producto_proveedor. Mismas reglas que la pantalla: precio público mayor que cero, precio directo no mayor que el público, stock no negativo, publicar exige precio e imagen. El SKU no cambia. Las cotizaciones ya hechas no cambian. Requiere confirmación. Solo administradores.`,
  dominio: 'catalogo',
  tipo: 'escritura',
  permiso: 'catalogo:escribir',
  superficies: ['chat', 'mcp'],
  disponible: esAdmin,
  consume: ['productos'],
  entrada: esquemaProductoEditar,
  salida: z.object({ productoId: z.string() }),
  proponer: async (entrada, ctx) => {
    const actual = await leerProducto(ctx.ex, entrada.productoId)
    const motivo = motivoProductoFinal(actual, entrada)
    if (motivo) throw new EntradaInvalida(motivo)
    return { resumen: resumenProductoEditar(actual, entrada), payload: { entrada } }
  },
  aplicar: async (payload, tx) => {
    const entrada = esquemaProductoEditar.parse((payload as { entrada: unknown }).entrada)
    // Fila bloqueada: la validación se repite contra el estado vigente en el momento de confirmar.
    const [actual] = await tx.select().from(s.productosCatalogo).where(eq(s.productosCatalogo.id, entrada.productoId)).for('update')
    if (!actual) throw new NoEncontrado('No existe un producto con ese id.')
    const motivo = motivoProductoFinal(actual, entrada)
    if (motivo) throw new EntradaInvalida(motivo)
    await tx
      .update(s.productosCatalogo)
      .set({ ...cambiosProducto(entrada), updatedAt: new Date().toISOString() })
      .where(eq(s.productosCatalogo.id, entrada.productoId))
    return { productoId: entrada.productoId }
  },
})

const esquemaProductoId = z.strictObject({ productoId: UUID })

export const catalogoProductoAnular = definir({
  nombre: 'catalogo.producto_anular',
  descripcion: `Anula un producto del catálogo: deja de aparecer en las búsquedas de productos para cotizar. Las cotizaciones ya hechas no cambian. Requiere confirmación. Solo administradores.`,
  dominio: 'catalogo',
  tipo: 'escritura',
  permiso: 'catalogo:escribir',
  superficies: ['chat', 'mcp'],
  disponible: esAdmin,
  consume: ['productos'],
  entrada: esquemaProductoId,
  salida: z.object({ productoId: z.string() }),
  proponer: async (entrada, ctx) => {
    const actual = await leerProducto(ctx.ex, entrada.productoId)
    if (actual.anulado) throw new EntradaInvalida('El producto ya está anulado.')
    return {
      resumen: `Anular producto "${actual.descripcion}" (SKU ${actual.sku}). Deja de aparecer en las búsquedas de productos. Las cotizaciones ya hechas no cambian.`,
      payload: { entrada },
    }
  },
  aplicar: async (payload, tx) => {
    const entrada = esquemaProductoId.parse((payload as { entrada: unknown }).entrada)
    const [actual] = await tx.select().from(s.productosCatalogo).where(eq(s.productosCatalogo.id, entrada.productoId)).for('update')
    if (!actual) throw new NoEncontrado('No existe un producto con ese id.')
    if (actual.anulado) throw new EntradaInvalida('El producto ya está anulado.')
    await tx
      .update(s.productosCatalogo)
      .set({ anulado: true, updatedAt: new Date().toISOString() })
      .where(eq(s.productosCatalogo.id, entrada.productoId))
    return { productoId: entrada.productoId }
  },
})

const esquemaProductoProveedor = z.strictObject({ productoId: UUID, proveedorId: UUID })

async function leerProveedor(ex: Ejecutor, id: string): Promise<typeof s.proveedores.$inferSelect> {
  const [fila] = await ex.select().from(s.proveedores).where(eq(s.proveedores.id, id)).limit(1)
  if (!fila) throw new NoEncontrado('No existe un proveedor con ese id.')
  return fila
}

export const catalogoProductoProveedor = definir({
  nombre: 'catalogo.producto_proveedor',
  descripcion: `Asigna un proveedor a un producto del catálogo (reemplaza el que tuviera). Usa el id de proveedores.buscar y el de catalogo.productos_buscar. Requiere confirmación. Solo administradores.`,
  dominio: 'catalogo',
  tipo: 'escritura',
  permiso: 'catalogo:escribir',
  superficies: ['chat', 'mcp'],
  disponible: esAdmin,
  consume: ['productos', 'proveedores'],
  entrada: esquemaProductoProveedor,
  salida: z.object({ productoId: z.string() }),
  proponer: async (entrada, ctx) => {
    const producto = await leerProducto(ctx.ex, entrada.productoId)
    const proveedor = await leerProveedor(ctx.ex, entrada.proveedorId)
    return {
      resumen: `Asignar proveedor "${proveedor.nombre}" al producto "${producto.descripcion}" (SKU ${producto.sku}).`,
      payload: { entrada },
    }
  },
  aplicar: async (payload, tx) => {
    const entrada = esquemaProductoProveedor.parse((payload as { entrada: unknown }).entrada)
    const [actual] = await tx.select().from(s.productosCatalogo).where(eq(s.productosCatalogo.id, entrada.productoId)).for('update')
    if (!actual) throw new NoEncontrado('No existe un producto con ese id.')
    await leerProveedor(tx, entrada.proveedorId)
    await tx
      .update(s.productosCatalogo)
      .set({ proveedorId: entrada.proveedorId, updatedAt: new Date().toISOString() })
      .where(eq(s.productosCatalogo.id, entrada.productoId))
    return { productoId: entrada.productoId }
  },
})

export const catalogoProductoQuitarProveedor = definir({
  nombre: 'catalogo.producto_quitar_proveedor',
  descripcion: `Quita el proveedor asignado a un producto del catálogo. Requiere confirmación. Solo administradores.`,
  dominio: 'catalogo',
  tipo: 'escritura',
  permiso: 'catalogo:escribir',
  superficies: ['chat', 'mcp'],
  disponible: esAdmin,
  consume: ['productos'],
  entrada: esquemaProductoId,
  salida: z.object({ productoId: z.string() }),
  proponer: async (entrada, ctx) => {
    const actual = await leerProducto(ctx.ex, entrada.productoId)
    if (!actual.proveedorId) throw new EntradaInvalida('El producto no tiene proveedor asignado.')
    return { resumen: `Quitar el proveedor del producto "${actual.descripcion}" (SKU ${actual.sku}).`, payload: { entrada } }
  },
  aplicar: async (payload, tx) => {
    const entrada = esquemaProductoId.parse((payload as { entrada: unknown }).entrada)
    const [actual] = await tx.select().from(s.productosCatalogo).where(eq(s.productosCatalogo.id, entrada.productoId)).for('update')
    if (!actual) throw new NoEncontrado('No existe un producto con ese id.')
    if (!actual.proveedorId) throw new EntradaInvalida('El producto no tiene proveedor asignado.')
    await tx
      .update(s.productosCatalogo)
      .set({ proveedorId: null, updatedAt: new Date().toISOString() })
      .where(eq(s.productosCatalogo.id, entrada.productoId))
    return { productoId: entrada.productoId }
  },
})

// ── Proveedores ─────────────────────────────────────────────────────

const TEXTO_PROVEEDOR = ['nit', 'categoria', 'descripcion', 'contactoNombre', 'contactoCargo', 'whatsapp', 'telefonoComercial', 'telefonoAlterno', 'direccionDespacho', 'ciudad', 'medioPago', 'transportadora'] as const
const CAMPOS_PROVEEDOR = ['nombre', 'email', 'diasEntregaDefault', 'tarifaFlete', ...TEXTO_PROVEEDOR] as const

const esquemaProveedorEditar = z
  .object({
    proveedorId: z.uuid('proveedorId debe ser un identificador válido'),
    nombre: z.string().trim().min(1, 'El nombre del proveedor no puede estar vacío').max(120).optional(),
    email: CORREO.nullable().optional(),
    nit: z.string().trim().max(40).nullable().optional(),
    categoria: z.string().trim().max(80).nullable().optional(),
    descripcion: z.string().trim().max(500).nullable().optional(),
    contactoNombre: z.string().trim().max(120).nullable().optional(),
    contactoCargo: z.string().trim().max(120).nullable().optional(),
    whatsapp: z.string().trim().max(40).nullable().optional(),
    telefonoComercial: z.string().trim().max(40).nullable().optional(),
    telefonoAlterno: z.string().trim().max(40).nullable().optional(),
    direccionDespacho: z.string().trim().max(200).nullable().optional(),
    ciudad: z.string().trim().max(80).nullable().optional(),
    medioPago: z.string().trim().max(80).nullable().optional(),
    diasEntregaDefault: z.number().int().min(0, 'Los días de entrega no pueden ser negativos').max(365).nullable().optional(),
    transportadora: z.string().trim().max(120).nullable().optional(),
    tarifaFlete: precio.nullable().optional(),
  })
  .refine((e) => CAMPOS_PROVEEDOR.some((c) => e[c] !== undefined), { message: 'Indica al menos un dato del proveedor que cambiar' })

type EntradaProveedorEditar = z.infer<typeof esquemaProveedorEditar>

/** Vacío = borrar el dato (null). El nombre nunca se borra (es obligatorio). */
function cambiosProveedor(e: EntradaProveedorEditar): Partial<typeof s.proveedores.$inferInsert> {
  const vacioANull = (v: string | null | undefined): string | null | undefined => (v === undefined ? undefined : v === null || v === '' ? null : v)
  const c: Partial<typeof s.proveedores.$inferInsert> = {}
  if (e.nombre !== undefined) c.nombre = e.nombre
  if (e.email !== undefined) c.email = vacioANull(e.email)
  if (e.nit !== undefined) c.nit = vacioANull(e.nit)
  if (e.categoria !== undefined) c.categoria = vacioANull(e.categoria)
  if (e.descripcion !== undefined) c.descripcion = vacioANull(e.descripcion)
  if (e.contactoNombre !== undefined) c.contactoNombre = vacioANull(e.contactoNombre)
  if (e.contactoCargo !== undefined) c.contactoCargo = vacioANull(e.contactoCargo)
  if (e.whatsapp !== undefined) c.whatsapp = vacioANull(e.whatsapp)
  if (e.telefonoComercial !== undefined) c.telefonoComercial = vacioANull(e.telefonoComercial)
  if (e.telefonoAlterno !== undefined) c.telefonoAlterno = vacioANull(e.telefonoAlterno)
  if (e.direccionDespacho !== undefined) c.direccionDespacho = vacioANull(e.direccionDespacho)
  if (e.ciudad !== undefined) c.ciudad = vacioANull(e.ciudad)
  if (e.medioPago !== undefined) c.medioPago = vacioANull(e.medioPago)
  if (e.diasEntregaDefault !== undefined) c.diasEntregaDefault = e.diasEntregaDefault
  if (e.transportadora !== undefined) c.transportadora = vacioANull(e.transportadora)
  if (e.tarifaFlete !== undefined) c.tarifaFlete = e.tarifaFlete
  return c
}

export const proveedoresEditar = definir({
  nombre: 'proveedores.editar',
  descripcion: `Cambia datos de un proveedor existente (nombre, NIT, categoría, contacto, correo, WhatsApp, teléfonos, ciudad, dirección de despacho, medio de pago, días de entrega, transportadora, tarifa de flete): solo los campos que indiques; un valor vacío borra ese dato. Usa el id de proveedores.buscar. Requiere confirmación.`,
  dominio: 'proveedores',
  tipo: 'escritura',
  permiso: 'compras:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['proveedores'],
  entrada: esquemaProveedorEditar,
  salida: z.object({ proveedorId: z.string() }),
  proponer: async (entrada, ctx) => {
    const actual = await leerProveedor(ctx.ex, entrada.proveedorId)
    const cambios = CAMPOS_PROVEEDOR.filter((c) => entrada[c] !== undefined).join(', ')
    return { resumen: `Editar proveedor "${actual.nombre}": ${cambios}.`, payload: { entrada } }
  },
  aplicar: async (payload, tx) => {
    const entrada = esquemaProveedorEditar.parse((payload as { entrada: unknown }).entrada)
    const [fila] = await tx
      .update(s.proveedores)
      .set(cambiosProveedor(entrada))
      .where(eq(s.proveedores.id, entrada.proveedorId))
      .returning({ id: s.proveedores.id })
    if (!fila) throw new NoEncontrado('No existe un proveedor con ese id.')
    return { proveedorId: fila.id }
  },
})

// ── Parámetros del sistema ──────────────────────────────────────────

type Validacion = { ok: true; valor: string } | { ok: false; motivo: string }
interface ReglaParametro {
  /** Tipo de la columna que guarda el valor. Debe coincidir con el tipo de la fila. */
  tipo: 'numerico' | 'texto'
  validar(valor: string): Validacion
}

/** Pesos enteros, como en la pantalla de parámetros (regla t-195). Vacío no se acepta: borraría la tarifa. */
const pesosEnteros: ReglaParametro = {
  tipo: 'texto',
  validar: (v) => {
    const r = parsearMontoEntrada(v)
    if (!r.ok) return { ok: false, motivo: r.error }
    if (r.valor === '') return { ok: false, motivo: 'El valor no puede estar vacío.' }
    if (r.valor.includes('.')) return { ok: false, motivo: MENSAJE_SOLO_PESOS_ENTEROS }
    return { ok: true, valor: r.valor }
  },
}

/** Porcentaje con hasta dos decimales, con punto decimal, sin signo. */
const porcentaje: ReglaParametro = {
  tipo: 'numerico',
  validar: (v) => {
    const t = v.trim()
    if (!/^\d{1,9}(\.\d{1,2})?$/.test(t)) return { ok: false, motivo: 'Escribe un porcentaje sin signo, con hasta 2 decimales y punto decimal (por ejemplo 12.5).' }
    return { ok: true, valor: t }
  },
}

const diasHabiles: ReglaParametro = {
  tipo: 'numerico',
  validar: (v) => {
    const t = v.trim()
    const n = Number(t)
    if (!/^\d{1,2}$/.test(t) || n < 1 || n > 31) return { ok: false, motivo: 'Los días hábiles por mes deben ser un entero entre 1 y 31.' }
    return { ok: true, valor: String(n) }
  },
}

const tipoCosto: ReglaParametro = {
  tipo: 'texto',
  validar: (v) => {
    const t = v.trim()
    return t === 'por_modulos' || t === 'por_tiempo' ? { ok: true, valor: t } : { ok: false, motivo: 'El tipo de costo debe ser "por_modulos" o "por_tiempo".' }
  },
}

/**
 * Parámetros que el MCP puede cambiar: exactamente los que la pantalla de parámetros cambia (finanzas/parametros,
 * PARAM_KEYS). El resto (transiciones, SLA, condiciones) lo gobiernan otras pantallas o sus propias reglas y no se tocan aquí.
 */
export const REGLAS_PARAMETRO: Readonly<Record<string, ReglaParametro>> = {
  valor_hora_desarrollador: pesosEnteros,
  valor_hora_carpintero: pesosEnteros,
  valor_hora_auxiliar: pesosEnteros,
  arriendo_taller_por_dia: pesosEnteros,
  dias_habiles_por_mes: diasHabiles,
  tipo_costo_default: tipoCosto,
  neto_diseno_3d_pct: porcentaje,
  iva_diseno_3d_pct: porcentaje,
  recargo_hora_extra_pct: porcentaje,
  umbral_todo_bien_pct: porcentaje,
  umbral_extremo_pct: porcentaje,
  reduccion_comision_novedad_pct: porcentaje,
  reduccion_comision_extremo_pct: porcentaje,
}

type FilaParametro = typeof s.parametros.$inferSelect

/** Valor guardado en la columna que corresponde al tipo de la fila. */
function valorActual(fila: FilaParametro): string | null {
  return fila.tipo === 'numerico' ? fila.valorNumeric : fila.valorTexto
}

async function leerParametro(ex: Ejecutor, id: string): Promise<FilaParametro> {
  const [fila] = await ex.select().from(s.parametros).where(eq(s.parametros.id, id)).limit(1)
  if (!fila) throw new NoEncontrado('No existe un parámetro con ese id.')
  return fila
}

/** Validación de un cambio, sin escribir. Lanza EntradaInvalida con el motivo en español. */
function planParametro(fila: FilaParametro, valor: string): { nuevo: string; anterior: string | null } {
  const regla = REGLAS_PARAMETRO[fila.clave]
  if (!regla) {
    throw new EntradaInvalida(`El parámetro "${fila.clave}" no se puede cambiar desde el asistente: solo los de la pantalla de parámetros.`)
  }
  if (regla.tipo !== fila.tipo) throw new EntradaInvalida(`El parámetro "${fila.clave}" es de tipo ${fila.tipo}: no se puede cambiar así.`)
  const r = regla.validar(valor)
  if (!r.ok) throw new EntradaInvalida(r.motivo)
  const anterior = valorActual(fila)
  const igual = anterior !== null && (fila.tipo === 'numerico' ? Number(anterior) === Number(r.valor) : anterior === r.valor)
  if (igual) throw new EntradaInvalida(`El parámetro "${fila.clave}" ya vale ${anterior}: no hay nada que cambiar.`)
  return { nuevo: r.valor, anterior }
}

const esquemaParametroFijar = z.strictObject({
  parametroId: UUID,
  valor: z.string().trim().min(1, 'El valor no puede estar vacío').max(40),
  motivo: z.string().trim().max(200).optional(),
})

type EntradaParametroFijar = z.infer<typeof esquemaParametroFijar>

/**
 * Cambia un parámetro y deja su historial. Es la única función que escribe `parametros` desde el MCP: bloquea la fila,
 * valida contra el estado vigente y registra quién cambió qué, en la misma transacción.
 */
export async function fijarParametro(
  tx: Ejecutor,
  entrada: EntradaParametroFijar,
  actor: { usuarioId: string; rol: string },
  ahora: Date,
): Promise<{ parametroId: string; clave: string; valor: string }> {
  const [fila] = await tx.select().from(s.parametros).where(eq(s.parametros.id, entrada.parametroId)).for('update')
  if (!fila) throw new NoEncontrado('No existe un parámetro con ese id.')
  const plan = planParametro(fila, entrada.valor)
  const iso = ahora.toISOString()
  if (fila.tipo === 'numerico') {
    await tx.update(s.parametros).set({ valorNumeric: plan.nuevo, vigenteDesde: iso, updatedAt: iso }).where(eq(s.parametros.id, fila.id))
  } else {
    await tx.update(s.parametros).set({ valorTexto: plan.nuevo, vigenteDesde: iso, updatedAt: iso }).where(eq(s.parametros.id, fila.id))
  }
  await tx.insert(s.parametrosHistorial).values({
    parametroId: fila.id,
    claveSnapshot: fila.clave,
    valorNumericAnterior: fila.tipo === 'numerico' ? fila.valorNumeric : null,
    valorNumericNuevo: fila.tipo === 'numerico' ? plan.nuevo : null,
    valorTextoAnterior: fila.tipo === 'texto' ? fila.valorTexto : null,
    valorTextoNuevo: fila.tipo === 'texto' ? plan.nuevo : null,
    actorId: actor.usuarioId,
    actorRol: actor.rol,
    motivo: entrada.motivo ?? null,
    vigenteDesde: iso,
  })
  return { parametroId: fila.id, clave: fila.clave, valor: plan.nuevo }
}

export const parametrosBuscar = definir({
  nombre: 'parametros.buscar',
  descripcion: `Busca parámetros del sistema por clave o descripción (por ejemplo "hora" para las tarifas). Devuelve id, clave, valor actual, tipo, unidad y si el asistente puede cambiarlo (editable). Usa el id en parametros.fijar.`,
  dominio: 'parametros',
  tipo: 'lectura',
  permiso: 'sistema:leer',
  superficies: ['chat', 'mcp'],
  produce: ['parametros'],
  entrada: z.strictObject({
    texto: z.string().trim().min(1, 'Escribe la clave o parte de la descripción del parámetro').max(80),
    limite: esquemaLimite.optional(),
  }),
  salida: z.object({
    total: z.number(),
    resultados: z.array(
      z.object({
        id: z.string(),
        etiqueta: z.string(),
        valor: z.string().nullable(),
        tipo: z.string(),
        unidad: z.string().nullable(),
        editable: z.boolean(),
      }),
    ),
  }),
  ejecutar: async ({ texto, limite }, ctx) => {
    const filas = await ctx.ex.select().from(s.parametros)
    const { total, resultados } = buscarEnLista(filas, texto, (f) => [f.clave, f.descripcion ?? ''], limiteDe(limite))
    for (const f of resultados) await ctx.producir('parametros', f.id)
    return {
      total,
      resultados: resultados.map((f) => ({
        id: f.id,
        etiqueta: f.clave,
        valor: valorActual(f),
        tipo: f.tipo,
        unidad: f.unidad,
        editable: REGLAS_PARAMETRO[f.clave] !== undefined,
      })),
    }
  },
})

export const parametrosConsultar = definir({
  nombre: 'parametros.consultar',
  descripcion: `Devuelve un parámetro del sistema por su id (el que dio parametros.buscar): clave, valor, tipo, unidad, grupo, descripción y si el asistente puede cambiarlo.`,
  dominio: 'parametros',
  tipo: 'lectura',
  permiso: 'sistema:leer',
  superficies: ['chat', 'mcp'],
  entrada: z.strictObject({ id: UUID }),
  salida: z.object({
    id: z.string(),
    etiqueta: z.string(),
    valor: z.string().nullable(),
    tipo: z.string(),
    unidad: z.string().nullable(),
    grupo: z.string().nullable(),
    descripcion: z.string().nullable(),
    editable: z.boolean(),
  }),
  ejecutar: async ({ id }, ctx) => {
    const f = await leerParametro(ctx.ex, id)
    return {
      id: f.id,
      etiqueta: f.clave,
      valor: valorActual(f),
      tipo: f.tipo,
      unidad: f.unidad,
      grupo: f.grupo,
      descripcion: f.descripcion,
      editable: REGLAS_PARAMETRO[f.clave] !== undefined,
    }
  },
})

export const parametrosFijar = definir({
  nombre: 'parametros.fijar',
  descripcion: `Cambia el valor de un parámetro que la pantalla de parámetros cambia: tarifas por hora por rol (pesos enteros), arriendo del taller por día, días hábiles por mes, tipo de costo por defecto y los porcentajes de diseño 3D, hora extra y comisiones. Queda en el historial con quién y cuándo. Usa el id de parametros.buscar. Requiere confirmación. Solo administración.`,
  dominio: 'parametros',
  tipo: 'escritura',
  permiso: 'sistema:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['parametros'],
  entrada: esquemaParametroFijar,
  salida: z.object({ parametroId: z.string(), clave: z.string(), valor: z.string() }),
  proponer: async (entrada, ctx) => {
    const fila = await leerParametro(ctx.ex, entrada.parametroId)
    const plan = planParametro(fila, entrada.valor)
    const antes = plan.anterior ?? '(sin valor)'
    return { resumen: `Cambiar el parámetro "${fila.clave}" de ${antes} a ${plan.nuevo}.`, payload: { entrada } }
  },
  aplicar: async (payload, tx, ctx) => {
    const entrada = esquemaParametroFijar.parse((payload as { entrada: unknown }).entrada)
    return fijarParametro(tx, entrada, ctx.usuario, ctx.ahora())
  },
})

// ── Cuentas bancarias y llaves de pago del proveedor ────────────────
// La misma regla que la pantalla (lib/data/actions/f6.ts) vive en lib/modules/compras/cuentas-bancarias-proveedor.ts.
// Lo que pide cada tipo (banco, Nequi, Daviplata, Bre-B, otro) y cómo se guarda sale del modal de la pantalla
// (components/negocio/cuentas-bancarias-proveedor-modal.tsx). La pantalla valida eso en el modal, no en el servidor;
// aquí se valida en el servidor, con los mismos mensajes.

const TIPOS_CUENTA = ['banco', 'nequi', 'daviplata', 'bre_b', 'otro'] as const
const TIPOS_CUENTA_BANCO = ['ahorros', 'corriente'] as const
const TIPOS_LLAVE = ['telefono', 'email', 'documento', 'alfanumerica'] as const

const ETIQUETA_TIPO_CUENTA: Readonly<Record<string, string>> = {
  banco: 'cuenta bancaria',
  nequi: 'Nequi',
  daviplata: 'Daviplata',
  bre_b: 'llave Bre-B',
  otro: 'otro medio de pago',
}

const ETIQUETA_CAMPO_CUENTA: Readonly<Record<string, string>> = {
  tipo: 'tipo',
  alias: 'alias',
  bancoId: 'banco',
  tipoCuenta: 'tipo de cuenta',
  numeroCuenta: 'número',
  titular: 'titular',
  documentoTitular: 'documento del titular',
  tipoLlave: 'tipo de llave',
  llave: 'llave',
  esPrincipal: 'principal',
  activa: 'activa',
  notas: 'notas',
}

/** Campos de una cuenta tal como los manda la pantalla. Vacío o null = se borra el dato. */
const CAMPOS_CUENTA = {
  tipo: z.enum(TIPOS_CUENTA, 'El tipo debe ser banco, nequi, daviplata, bre_b u otro'),
  alias: z.string().trim().max(80).nullable().optional(),
  bancoId: UUID.nullable().optional(),
  tipoCuenta: z.enum(TIPOS_CUENTA_BANCO, 'El tipo de cuenta bancaria debe ser ahorros o corriente').nullable().optional(),
  numeroCuenta: z.string().trim().max(40).nullable().optional(),
  titular: z.string().trim().max(120).nullable().optional(),
  documentoTitular: z.string().trim().max(30).nullable().optional(),
  tipoLlave: z.enum(TIPOS_LLAVE, 'El tipo de llave debe ser telefono, email, documento o alfanumerica').nullable().optional(),
  llave: z.string().trim().max(120).nullable().optional(),
  esPrincipal: z.boolean().optional(),
  activa: z.boolean().optional(),
  notas: z.string().trim().max(300).nullable().optional(),
}
const CLAVES_CUENTA = Object.keys(CAMPOS_CUENTA) as Array<keyof typeof CAMPOS_CUENTA>

const esquemaCuentaCrear = z.object({ proveedorId: UUID, ...CAMPOS_CUENTA })

const esquemaCuentaActualizar = z
  .object({
    cuentaBancariaId: UUID,
    ...CAMPOS_CUENTA,
    tipo: CAMPOS_CUENTA.tipo.optional(),
  })
  .refine((e) => CLAVES_CUENTA.some((c) => e[c] !== undefined), { message: 'Indica al menos un dato de la cuenta que cambiar' })

const esquemaCuentaEliminar = z.object({ cuentaBancariaId: UUID })

type EntradaCrearCuenta = z.infer<typeof esquemaCuentaCrear>
type EntradaActualizarCuenta = z.infer<typeof esquemaCuentaActualizar>

/** Valores de un alta nueva antes de aplicar la entrada (los que el modal pone al abrir el formulario). */
function estadoNuevo(tipo: string): CamposCuentaProveedor {
  return {
    tipo,
    alias: null,
    bancoId: null,
    tipoCuenta: null,
    numeroCuenta: null,
    titular: null,
    documentoTitular: null,
    tipoLlave: null,
    llave: null,
    esPrincipal: false,
    activa: true,
    notas: null,
  }
}

/** Cómo guarda la pantalla cada tipo: banco guarda banco, número y tipo de cuenta; los demás, solo su llave. */
function alGuardarComoPantalla(c: CamposCuentaProveedor): CamposCuentaProveedor {
  if (c.tipo === 'banco') return { ...c, llave: null, tipoLlave: null, tipoCuenta: c.tipoCuenta ?? 'ahorros' }
  return { ...c, bancoId: null, tipoCuenta: null, numeroCuenta: null, tipoLlave: c.tipoLlave ?? 'telefono' }
}

/** Estado final: el previo con la entrada encima. undefined = no cambia; null o vacío = se borra el dato. */
function fusionarCuenta(previo: CamposCuentaProveedor, e: Partial<CamposCuentaProveedor>): CamposCuentaProveedor {
  const texto = (valor: string | null | undefined, anterior: string | null): string | null =>
    valor === undefined ? anterior : valor === null || valor === '' ? null : valor
  return alGuardarComoPantalla({
    tipo: e.tipo ?? previo.tipo,
    alias: texto(e.alias, previo.alias),
    bancoId: texto(e.bancoId, previo.bancoId),
    tipoCuenta: texto(e.tipoCuenta, previo.tipoCuenta),
    numeroCuenta: texto(e.numeroCuenta, previo.numeroCuenta),
    titular: texto(e.titular, previo.titular),
    documentoTitular: texto(e.documentoTitular, previo.documentoTitular),
    tipoLlave: texto(e.tipoLlave, previo.tipoLlave),
    llave: texto(e.llave, previo.llave),
    esPrincipal: e.esPrincipal ?? previo.esPrincipal,
    activa: e.activa ?? previo.activa,
    notas: texto(e.notas, previo.notas),
  })
}

/** Qué falta según el tipo, con los mismos mensajes del modal. null = la cuenta está completa. */
function faltaEnCuenta(c: CamposCuentaProveedor): string | null {
  if (c.tipo === 'banco') {
    if (!c.bancoId) return 'Selecciona un banco'
    if (!c.numeroCuenta) return 'El número de cuenta es obligatorio'
    if (!c.titular) return 'El titular es obligatorio'
    return null
  }
  if (c.tipo === 'nequi' || c.tipo === 'daviplata') {
    if (!c.llave) return 'El celular asociado es obligatorio'
    if (!c.titular) return 'El titular es obligatorio'
    return null
  }
  if (c.tipo === 'bre_b') {
    if (!c.llave) return 'La llave Bre-B es obligatoria'
    if (!c.titular) return 'El titular es obligatorio'
    return null
  }
  // Otro medio: al guardar se descarta el número (solo lo tienen los bancos), así que basta alias o llave.
  return !c.alias && !c.llave ? 'Indica al menos un alias o una llave' : null
}

async function leerCuentaBancaria(ex: Ejecutor, id: string): Promise<FilaCuentaProveedor> {
  const [fila] = await ex.select().from(s.proveedorCuentasBancarias).where(eq(s.proveedorCuentasBancarias.id, id)).limit(1)
  if (!fila) throw new NoEncontrado('No existe una cuenta bancaria del proveedor con ese id.')
  return fila
}

async function verificarBanco(ex: Ejecutor, bancoId: string): Promise<void> {
  const [banco] = await ex.select({ activo: s.bancos.activo }).from(s.bancos).where(eq(s.bancos.id, bancoId)).limit(1)
  if (!banco?.activo) throw new NoEncontrado('El banco indicado no existe o está inactivo.')
}

/** Alta: las mismas reglas al proponer y al aplicar (aplicar las vuelve a correr dentro de la transacción). */
async function prepararCuentaNueva(ex: Ejecutor, entrada: EntradaCrearCuenta) {
  const proveedor = await leerProveedor(ex, entrada.proveedorId)
  const estado = fusionarCuenta(estadoNuevo(entrada.tipo), entrada)
  const falta = faltaEnCuenta(estado)
  if (falta) throw new EntradaInvalida(falta)
  if (estado.bancoId) await verificarBanco(ex, estado.bancoId)
  return { proveedor, estado }
}

/** Cambio: valida la cuenta resultante (lo que había más el cambio), no solo el parche. */
async function prepararCuentaExistente(ex: Ejecutor, entrada: EntradaActualizarCuenta) {
  const actual = await leerCuentaBancaria(ex, entrada.cuentaBancariaId)
  const proveedor = await leerProveedor(ex, actual.proveedorId)
  const estado = fusionarCuenta(actual, entrada)
  const falta = faltaEnCuenta(estado)
  if (falta) throw new EntradaInvalida(falta)
  if (estado.bancoId && estado.bancoId !== actual.bancoId) await verificarBanco(ex, estado.bancoId)
  return { actual, proveedor, estado }
}

function etiquetaCuenta(c: { tipo: string; alias: string | null }): string {
  return c.alias ?? ETIQUETA_TIPO_CUENTA[c.tipo] ?? c.tipo
}

/** Enmascara como la pantalla: solo los últimos 4 caracteres. */
function enmascarar(valor: string | null): string | null {
  if (!valor) return null
  return valor.length <= 4 ? valor : `${'•'.repeat(Math.min(8, valor.length - 4))}${valor.slice(-4)}`
}

export const proveedoresCuentasListar = definir({
  nombre: 'proveedores.cuentas_listar',
  descripcion: `Lista las cuentas bancarias y llaves de pago de un proveedor (la principal primero) con su id, tipo, alias y datos. Los números de cuenta, las llaves y el documento del titular salen enmascarados, como en la pantalla. Usa el id como cuentaBancariaId en proveedores.cuenta_banco_actualizar o proveedores.cuenta_banco_eliminar.`,
  dominio: 'proveedores',
  tipo: 'lectura',
  permiso: 'compras:leer',
  superficies: ['chat', 'mcp'],
  produce: ['cuentas_bancarias'],
  entrada: z.object({ proveedorId: UUID }),
  salida: z.object({
    total: z.number(),
    cuentas: z.array(
      z.object({
        id: z.string(),
        tipo: z.string(),
        alias: z.string().nullable(),
        banco: z.string().nullable(),
        tipoCuenta: z.string().nullable(),
        numeroCuenta: z.string().nullable(),
        titular: z.string().nullable(),
        documentoTitular: z.string().nullable(),
        tipoLlave: z.string().nullable(),
        llave: z.string().nullable(),
        esPrincipal: z.boolean(),
        activa: z.boolean(),
        notas: z.string().nullable(),
      }),
    ),
  }),
  ejecutar: async (entrada, ctx) => {
    await leerProveedor(ctx.ex, entrada.proveedorId)
    const filas = await ctx.ex
      .select({ cuenta: s.proveedorCuentasBancarias, bancoNombre: s.bancos.nombre })
      .from(s.proveedorCuentasBancarias)
      .leftJoin(s.bancos, eq(s.bancos.id, s.proveedorCuentasBancarias.bancoId))
      .where(eq(s.proveedorCuentasBancarias.proveedorId, entrada.proveedorId))
      .orderBy(desc(s.proveedorCuentasBancarias.esPrincipal), asc(s.proveedorCuentasBancarias.createdAt))
    for (const { cuenta } of filas) await ctx.producir('cuentas_bancarias', cuenta.id)
    return {
      total: filas.length,
      cuentas: filas.map(({ cuenta, bancoNombre }) => ({
        id: cuenta.id,
        tipo: cuenta.tipo,
        alias: cuenta.alias,
        banco: bancoNombre ?? null,
        tipoCuenta: cuenta.tipoCuenta,
        numeroCuenta: enmascarar(cuenta.numeroCuenta),
        titular: cuenta.titular,
        documentoTitular: enmascarar(cuenta.documentoTitular),
        tipoLlave: cuenta.tipoLlave,
        llave: enmascarar(cuenta.llave),
        esPrincipal: cuenta.esPrincipal,
        activa: cuenta.activa,
        notas: cuenta.notas,
      })),
    }
  },
})

export const proveedoresCuentaBancoCrear = definir({
  nombre: 'proveedores.cuenta_banco_crear',
  descripcion: `Agrega una cuenta bancaria o llave de pago a un proveedor (banco, Nequi, Daviplata, Bre-B u otro). Usa el id de proveedores.buscar. Lo que pide cada tipo: banco → banco (bancoId), número y titular; Nequi o Daviplata → celular y titular; Bre-B → llave y titular; otro → alias o llave. Si la marcas como principal, la principal anterior deja de serlo. Requiere confirmación.`,
  dominio: 'proveedores',
  tipo: 'escritura',
  permiso: 'compras:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['proveedores'],
  entrada: esquemaCuentaCrear,
  salida: z.object({ cuentaBancariaId: z.string(), proveedorId: z.string() }),
  proponer: async (entrada, ctx) => {
    const { proveedor, estado } = await prepararCuentaNueva(ctx.ex, entrada)
    const alias = estado.alias ? ` "${estado.alias}"` : ''
    const principal = estado.esPrincipal ? ' como principal' : ''
    return {
      resumen: `Agregar a "${proveedor.nombre}": ${ETIQUETA_TIPO_CUENTA[estado.tipo] ?? estado.tipo}${alias}${principal}.`,
      payload: { entrada },
    }
  },
  aplicar: async (payload, tx, ctx) => {
    const entrada = esquemaCuentaCrear.parse((payload as { entrada: unknown }).entrada)
    const { estado } = await prepararCuentaNueva(tx, entrada)
    const fila = await crearCuentaBancariaProveedor(tx, { ...estado, proveedorId: entrada.proveedorId }, ctx.ahora().toISOString())
    return { cuentaBancariaId: fila.id, proveedorId: entrada.proveedorId }
  },
})

export const proveedoresCuentaBancoActualizar = definir({
  nombre: 'proveedores.cuenta_banco_actualizar',
  descripcion: `Cambia una cuenta bancaria o llave de pago de un proveedor: solo los campos que indiques; un valor vacío borra ese dato. Usa el id de proveedores.cuentas_listar. Si la marcas como principal, la principal anterior deja de serlo. La cuenta resultante debe cumplir lo que pide su tipo. Requiere confirmación.`,
  dominio: 'proveedores',
  tipo: 'escritura',
  permiso: 'compras:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['cuentas_bancarias'],
  entrada: esquemaCuentaActualizar,
  salida: z.object({ cuentaBancariaId: z.string() }),
  proponer: async (entrada, ctx) => {
    const { actual, proveedor } = await prepararCuentaExistente(ctx.ex, entrada)
    const campos = CLAVES_CUENTA.filter((c) => entrada[c] !== undefined)
      .map((c) => ETIQUETA_CAMPO_CUENTA[c] ?? c)
      .join(', ')
    return { resumen: `Editar la cuenta "${etiquetaCuenta(actual)}" de "${proveedor.nombre}": ${campos}.`, payload: { entrada } }
  },
  aplicar: async (payload, tx, ctx) => {
    const entrada = esquemaCuentaActualizar.parse((payload as { entrada: unknown }).entrada)
    const { estado } = await prepararCuentaExistente(tx, entrada)
    const fila = await actualizarCuentaBancariaProveedor(tx, entrada.cuentaBancariaId, estado, ctx.ahora().toISOString())
    if (!fila) throw new NoEncontrado('No existe una cuenta bancaria del proveedor con ese id.')
    return { cuentaBancariaId: fila.id }
  },
})

export const proveedoresCuentaBancoEliminar = definir({
  nombre: 'proveedores.cuenta_banco_eliminar',
  descripcion: `Borra una cuenta bancaria o llave de pago de un proveedor (borrado definitivo, como en la pantalla). Usa el id de proveedores.cuentas_listar. Requiere confirmación.`,
  dominio: 'proveedores',
  tipo: 'escritura',
  permiso: 'compras:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['cuentas_bancarias'],
  entrada: esquemaCuentaEliminar,
  salida: z.object({ cuentaBancariaId: z.string() }),
  proponer: async (entrada, ctx) => {
    const actual = await leerCuentaBancaria(ctx.ex, entrada.cuentaBancariaId)
    const proveedor = await leerProveedor(ctx.ex, actual.proveedorId)
    const aviso = actual.esPrincipal ? ' Era la principal: el proveedor quedará sin cuenta principal.' : ''
    return { resumen: `Borrar la cuenta "${etiquetaCuenta(actual)}" de "${proveedor.nombre}".${aviso}`, payload: { entrada } }
  },
  aplicar: async (payload, tx) => {
    const entrada = esquemaCuentaEliminar.parse((payload as { entrada: unknown }).entrada)
    const borrada = await eliminarCuentaBancariaProveedor(tx, entrada.cuentaBancariaId)
    if (!borrada) throw new NoEncontrado('No existe una cuenta bancaria del proveedor con ese id.')
    return { cuentaBancariaId: entrada.cuentaBancariaId }
  },
})

// ── Registro de este módulo ─────────────────────────────────────────

/** Operaciones de este módulo. Se integran en lib/ops/registro.ts (el orquestador). */
export const OPERACIONES_CATALOGO_IA: OperacionDefinida[] = [
  clientesEditar,
  clientesProyectos,
  catalogoProductoConsultar,
  catalogoProductoEditar,
  catalogoProductoAnular,
  catalogoProductoProveedor,
  catalogoProductoQuitarProveedor,
  proveedoresEditar,
  proveedoresCuentasListar,
  proveedoresCuentaBancoCrear,
  proveedoresCuentaBancoActualizar,
  proveedoresCuentaBancoEliminar,
  parametrosBuscar,
  parametrosConsultar,
  parametrosFijar,
]

/** Descripciones de los dominios que este módulo añade o amplía. Se fusionan en lib/ops/dominios.ts (el orquestador). */
export const DOMINIO_CATALOGO_IA: DominioCatalogo[] = [
  { dominio: 'clientes', nombre: 'Clientes', descripcion: 'Buscar, crear, editar y consultar clientes; ver sus cotizaciones. Crear y editar requieren confirmación.' },
  {
    dominio: 'catalogo',
    nombre: 'Catálogo',
    descripcion: 'Tipos de espacio y productos: buscar, consultar, crear, editar, anular y asignar proveedor. Las altas y los cambios de producto son solo de administración (requieren confirmación).',
  },
  {
    dominio: 'proveedores',
    nombre: 'Proveedores',
    descripcion: 'Buscar, crear, editar y consultar proveedores, y gestionar sus cuentas bancarias y llaves de pago (requiere confirmación).',
  },
  {
    dominio: 'parametros',
    nombre: 'Parámetros',
    descripcion: 'Ver parámetros del sistema y cambiar tarifas por hora, arriendo, días hábiles y porcentajes de la pantalla de parámetros. Requiere confirmación; solo administración.',
  },
]
