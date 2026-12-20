// lib/ops/entidades/equipo-catalogos.ts
// Operaciones MCP de equipo (personas y roles), marketing (portafolio, testimonios, bitácora y atributos técnicos),
// catálogo de espacios arquitectónicos y plantillas de espacio (en equipo-catalogos-plantillas.ts).
//
// Cada escritura va en dos pasos: proponer (valida, comprueba las reglas y resume) y aplicar (escribe con la regla
// de lib/modules/*, dentro de la transacción de confirmación, y deja auditoría con el actor del MCP).
import { z } from 'zod'
import { count, desc, eq } from 'drizzle-orm'
import * as s from '@/lib/db/schema'
import { esUrlDeCarpetaDeNuestroBucket, esUrlDelBucket } from '@/lib/r2/bucket'
import { PREFIJO_PERSONA_FOTO, PREFIJO_PORTAFOLIO_FICHA } from '@/lib/r2/prefijos'
import { SLOT_PERSONA_FOTOS, SLOT_PORTAFOLIO_GALERIA } from '@/lib/imagen/slots/internos'
import { fotosInternas } from '@/lib/imagen/interno'
import { esquemaFotosCampoMcpSinRepetir } from '@/lib/validacion/imagen-mcp'
import { leerImagenes } from '@/lib/imagen/persistencia'
import { definir } from '../definir'
import { buscarEnLista } from '../busqueda'
import { limiteDe } from '../limites'
import { ConflictoEstado, EntradaInvalida, ErrorDuplicado, NoEncontrado } from '../errores'
import type { Ejecutor } from '../repositorio'
import type { RolCanonico } from '@/lib/data/contracts'
import { TIPOS_ESPACIO } from '@/lib/catalogos/tipos-espacio'
import {
  actualizarPersona,
  asignarRol,
  crearPersona,
  desactivarPersona,
  desasignarRol,
  personaConDocumento,
  reactivarPersona,
  rolesActivosDe,
  type AltaPersona,
  type CambiosPersona,
} from '@/lib/modules/equipo/personas'
import {
  actualizarPortafolio,
  crearPortafolio,
  eliminarPortafolio,
  fijarPublicadoPortafolio,
  type AltaPortafolio,
  type CambiosPortafolio,
} from '@/lib/modules/marketing/portafolio'
import {
  actualizarTestimonio,
  crearArticuloBitacora,
  crearTestimonio,
  despublicarTestimonio,
  publicarTestimonio,
  slugBitacoraOcupado,
  type AltaArticulo,
  type AltaTestimonio,
  type CambiosTestimonio,
} from '@/lib/modules/marketing/contenido'
import { actualizarAtributo, crearAtributo, eliminarAtributo, type AltaAtributo, type CambiosAtributo } from '@/lib/modules/marketing/atributos'
import { OPERACIONES_PLANTILLAS } from './equipo-catalogos-plantillas'
import { auditar, LIMITE, ROLES_CANONICOS, ETIQUETA_ROL, TEXTO_BUSCAR, UUID } from './equipo-catalogos-comun'

const CODIGOS_TIPO_ESPACIO = TIPOS_ESPACIO.map((t) => t.codigo) as [string, ...string[]]
const ROL = z.enum(ROLES_CANONICOS)

// ── Equipo ──────────────────────────────────────────────────────────────

const texto = (max: number) => z.string().trim().min(1).max(max)

/** Datos de una persona. Todos opcionales salvo el nombre en el alta. Sin fotos (no se suben por MCP). */
const datosPersona = {
  documento: texto(30).optional(),
  telefono: texto(40).optional(),
  email: z.email('El correo no es válido').max(120).optional(),
  direccion: texto(200).optional(),
  referencia1Nombre: texto(120).optional(),
  referencia1Relacion: texto(120).optional(),
  referencia1Telefono: texto(40).optional(),
  referencia2Nombre: texto(120).optional(),
  referencia2Relacion: texto(120).optional(),
  referencia2Telefono: texto(40).optional(),
  fotos: esquemaFotosCampoMcpSinRepetir(SLOT_PERSONA_FOTOS, PREFIJO_PERSONA_FOTO).describe(
    'Fotos de la persona, en orden. Cada url viene de archivos.subir con destino persona_foto; alt y pie son opcionales.',
  ),
}

const etiquetaPersona = (p: { nombre: string; documento: string | null }) => (p.documento ? `${p.nombre} (${p.documento})` : p.nombre)

async function personaOrThrow(ex: Ejecutor, id: string): Promise<typeof s.personas.$inferSelect> {
  const [p] = await ex.select().from(s.personas).where(eq(s.personas.id, id))
  if (!p) throw new NoEncontrado('No existe una persona con ese id.')
  return p
}

/** Roles activos de todas las personas, en un mapa (una sola consulta para las listas). */
async function rolesActivosTodas(ex: Ejecutor): Promise<Map<string, string[]>> {
  const filas = await ex.select({ personaId: s.personasRoles.personaId, rolId: s.personasRoles.rolId }).from(s.personasRoles).where(eq(s.personasRoles.activo, true))
  const mapa = new Map<string, string[]>()
  for (const f of filas) {
    if (!f.personaId) continue
    mapa.set(f.personaId, [...(mapa.get(f.personaId) ?? []), f.rolId])
  }
  return mapa
}

export const equipoPersonasBuscar = definir({
  nombre: 'equipo.personas_buscar',
  descripcion: `Busca personas del equipo por nombre, documento o correo. Devuelve id, etiqueta, si está activa y sus roles activos. Usa el id en las demás operaciones de equipo.`,
  dominio: 'equipo',
  tipo: 'lectura',
  permiso: 'equipo:leer',
  superficies: ['chat', 'mcp'],
  produce: ['personas'],
  entrada: z.strictObject({ texto: TEXTO_BUSCAR.optional(), limite: LIMITE }),
  salida: z.object({ total: z.number(), resultados: z.array(z.object({ id: z.string(), etiqueta: z.string() }).passthrough()) }),
  ejecutar: async ({ texto: busqueda, limite }, ctx) => {
    const filas = await ctx.ex.select().from(s.personas)
    const roles = await rolesActivosTodas(ctx.ex)
    const { total, resultados } = buscarEnLista(filas, busqueda, (p) => [p.nombre, p.documento ?? '', p.email ?? ''], limiteDe(limite))
    for (const p of resultados) await ctx.producir('personas', p.id)
    return {
      total,
      resultados: resultados.map((p) => ({ id: p.id, etiqueta: etiquetaPersona(p), activo: p.activo, roles: roles.get(p.id) ?? [] })),
    }
  },
})

export const equipoPersonaConsultar = definir({
  nombre: 'equipo.persona_consultar',
  descripcion: `Devuelve una persona por su id (el que dio equipo.personas_buscar): datos de contacto, referencias, si está activa y sus roles activos.`,
  dominio: 'equipo',
  tipo: 'lectura',
  permiso: 'equipo:leer',
  superficies: ['chat', 'mcp'],
  produce: ['personas'],
  entrada: z.strictObject({ personaId: UUID }),
  salida: z.object({ persona: z.object({}).passthrough() }),
  ejecutar: async ({ personaId }, ctx) => {
    const p = await personaOrThrow(ctx.ex, personaId)
    await ctx.producir('personas', p.id)
    const roles = await rolesActivosTodas(ctx.ex)
    return {
      persona: {
        id: p.id,
        nombre: p.nombre,
        documento: p.documento,
        telefono: p.telefono,
        email: p.email,
        direccion: p.direccion,
        activo: p.activo,
        referencias: [
          { nombre: p.referencia1Nombre, relacion: p.referencia1Relacion, telefono: p.referencia1Telefono },
          { nombre: p.referencia2Nombre, relacion: p.referencia2Relacion, telefono: p.referencia2Telefono },
        ],
        fotos: leerImagenes(p.fotos).map(({ url, alt, pie }) => ({ url, alt, pie })),
        roles: roles.get(p.id) ?? [],
      },
    }
  },
})

export const equipoRolesListar = definir({
  nombre: 'equipo.roles_listar',
  descripcion: `Lista los roles del equipo que se pueden asignar (código y nombre en español).`,
  dominio: 'equipo',
  tipo: 'lectura',
  permiso: 'equipo:leer',
  superficies: ['chat', 'mcp'],
  entrada: z.strictObject({}),
  salida: z.object({ roles: z.array(z.object({ codigo: z.string(), etiqueta: z.string() })) }),
  ejecutar: async () => ({ roles: ROLES_CANONICOS.map((codigo) => ({ codigo, etiqueta: ETIQUETA_ROL[codigo] ?? codigo })) }),
})

export const equipoPersonaCrear = definir({
  nombre: 'equipo.persona_crear',
  descripcion: `Da de alta una persona del equipo (nombre y, si hay, documento, contacto, dirección, referencias y fotos de archivos.subir con destino persona_foto). El documento no puede repetir el de otra persona. Requiere confirmación. Antes, busca con equipo.personas_buscar: si ya existe, no la crees.`,
  dominio: 'equipo',
  tipo: 'escritura',
  permiso: 'equipo:escribir',
  superficies: ['chat', 'mcp'],
  entrada: z.strictObject({ nombre: texto(120), ...datosPersona }),
  salida: z.object({ personaId: z.string() }),
  proponer: async (e, ctx) => {
    if (e.documento) {
      const otra = await personaConDocumento(ctx.ex, e.documento)
      if (otra) throw new ErrorDuplicado(`Ya existe una persona con el documento ${e.documento}.`, otra)
    }
    return {
      resumen: `Dar de alta a ${e.nombre}${e.documento ? ` (documento ${e.documento})` : ''}.`,
      payload: e.fotos === undefined ? e : { ...e, fotos: fotosInternas(e.fotos) },
    }
  },
  aplicar: async (payload, tx, ctx) => {
    const fila = await crearPersona(tx, payload as AltaPersona)
    await auditar(tx, ctx.usuario, 'persona.crear', 'persona', fila.id, { nombre: fila.nombre })
    return { personaId: fila.id }
  },
})

export const equipoPersonaActualizar = definir({
  nombre: 'equipo.persona_actualizar',
  descripcion: `Cambia datos de una persona del equipo (nombre, documento, contacto, dirección, referencias o fotos). Indica solo lo que cambia. Las fotos, si se indican, reemplazan las anteriores (una lista vacía las quita). Requiere confirmación.`,
  dominio: 'equipo',
  tipo: 'escritura',
  permiso: 'equipo:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['personas'],
  entrada: z.strictObject({ personaId: UUID, nombre: texto(120).optional(), ...datosPersona }),
  salida: z.object({ personaId: z.string() }),
  proponer: async (e, ctx) => {
    const actual = await personaOrThrow(ctx.ex, e.personaId)
    const { personaId, ...cambios } = e
    if (Object.keys(cambios).length === 0) throw new EntradaInvalida('Indica al menos un dato a cambiar.')
    if (cambios.documento && cambios.documento !== actual.documento) {
      const otra = await personaConDocumento(ctx.ex, cambios.documento, personaId)
      if (otra) throw new ErrorDuplicado(`Ya existe una persona con el documento ${cambios.documento}.`, otra)
    }
    const normalizados = cambios.fotos === undefined ? cambios : { ...cambios, fotos: fotosInternas(cambios.fotos) }
    return { resumen: `Actualizar datos de ${actual.nombre}: ${Object.keys(cambios).join(', ')}.`, payload: { personaId, cambios: normalizados } }
  },
  aplicar: async (payload, tx, ctx) => {
    const p = payload as { personaId: string; cambios: CambiosPersona }
    const fila = await actualizarPersona(tx, p.personaId, p.cambios)
    if (!fila) throw new NoEncontrado('La persona ya no existe.')
    await auditar(tx, ctx.usuario, 'persona.actualizar', 'persona', p.personaId, { campos: Object.keys(p.cambios) })
    return { personaId: p.personaId }
  },
})

export const equipoPersonaDesactivar = definir({
  nombre: 'equipo.persona_desactivar',
  descripcion: `Da de baja (desactiva) a una persona del equipo. Sus roles activos quedan revocados y deja de aparecer en los selectores de rol. Su historial se conserva. Requiere confirmación.`,
  dominio: 'equipo',
  tipo: 'escritura',
  permiso: 'equipo:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['personas'],
  entrada: z.strictObject({ personaId: UUID }),
  salida: z.object({ personaId: z.string(), activo: z.boolean() }),
  proponer: async (e, ctx) => {
    const p = await personaOrThrow(ctx.ex, e.personaId)
    if (!p.activo) throw new ConflictoEstado(`${p.nombre} ya está desactivada.`)
    return { resumen: `Desactivar a ${p.nombre}; sus roles activos se revocan.`, payload: e }
  },
  aplicar: async (payload, tx, ctx) => {
    const e = payload as { personaId: string }
    const fila = await desactivarPersona(tx, e.personaId)
    if (!fila) throw new NoEncontrado('La persona ya no existe.')
    await auditar(tx, ctx.usuario, 'persona.desactivar', 'persona', e.personaId)
    return { personaId: e.personaId, activo: fila.activo }
  },
})

export const equipoPersonaReactivar = definir({
  nombre: 'equipo.persona_reactivar',
  descripcion: `Reactiva a una persona del equipo desactivada. Sus roles no vuelven solos: asígnalos de nuevo con equipo.rol_asignar. Requiere confirmación.`,
  dominio: 'equipo',
  tipo: 'escritura',
  permiso: 'equipo:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['personas'],
  entrada: z.strictObject({ personaId: UUID }),
  salida: z.object({ personaId: z.string(), activo: z.boolean() }),
  proponer: async (e, ctx) => {
    const p = await personaOrThrow(ctx.ex, e.personaId)
    if (p.activo) throw new ConflictoEstado(`${p.nombre} ya está activa.`)
    return { resumen: `Reactivar a ${p.nombre}. Sus roles siguen revocados.`, payload: e }
  },
  aplicar: async (payload, tx, ctx) => {
    const e = payload as { personaId: string }
    const fila = await reactivarPersona(tx, e.personaId)
    if (!fila) throw new NoEncontrado('La persona ya no existe.')
    await auditar(tx, ctx.usuario, 'persona.reactivar', 'persona', e.personaId)
    return { personaId: e.personaId, activo: fila.activo }
  },
})

export const equipoRolAsignar = definir({
  nombre: 'equipo.rol_asignar',
  descripcion: `Asigna un rol del equipo a una persona activa (códigos de equipo.roles_listar). No se puede si ya lo tiene activo. Requiere confirmación.`,
  dominio: 'equipo',
  tipo: 'escritura',
  permiso: 'equipo:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['personas'],
  entrada: z.strictObject({ personaId: UUID, rolId: ROL }),
  salida: z.object({ personaId: z.string(), rolId: z.string() }),
  proponer: async (e, ctx) => {
    const p = await personaOrThrow(ctx.ex, e.personaId)
    if (!p.activo) throw new ConflictoEstado(`${p.nombre} está desactivada: reactívala antes de asignarle un rol.`)
    const etiqueta = ETIQUETA_ROL[e.rolId] ?? e.rolId
    if ((await rolesActivosDe(ctx.ex, e.personaId)).includes(e.rolId as RolCanonico)) throw new ConflictoEstado(`${p.nombre} ya tiene el rol ${etiqueta} activo.`)
    return { resumen: `Asignar el rol ${etiqueta} a ${p.nombre}.`, payload: e }
  },
  aplicar: async (payload, tx, ctx) => {
    const e = payload as { personaId: string; rolId: string }
    await asignarRol(tx, e.personaId, e.rolId as RolCanonico)
    await auditar(tx, ctx.usuario, 'rol.asignar', 'persona', e.personaId, { rolId: e.rolId })
    return { personaId: e.personaId, rolId: e.rolId }
  },
})

export const equipoRolDesasignar = definir({
  nombre: 'equipo.rol_desasignar',
  descripcion: `Revoca un rol activo de una persona. Los demás roles no cambian. Requiere confirmación.`,
  dominio: 'equipo',
  tipo: 'escritura',
  permiso: 'equipo:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['personas'],
  entrada: z.strictObject({ personaId: UUID, rolId: ROL }),
  salida: z.object({ personaId: z.string(), rolId: z.string(), revocado: z.boolean() }),
  proponer: async (e, ctx) => {
    const p = await personaOrThrow(ctx.ex, e.personaId)
    const etiqueta = ETIQUETA_ROL[e.rolId] ?? e.rolId
    if (!(await rolesActivosDe(ctx.ex, e.personaId)).includes(e.rolId as RolCanonico)) throw new ConflictoEstado(`${p.nombre} no tiene activo el rol ${etiqueta}.`)
    return { resumen: `Revocar el rol ${etiqueta} de ${p.nombre}.`, payload: e }
  },
  aplicar: async (payload, tx, ctx) => {
    const e = payload as { personaId: string; rolId: string }
    const fila = await desasignarRol(tx, e.personaId, e.rolId as RolCanonico)
    await auditar(tx, ctx.usuario, 'rol.desasignar', 'persona', e.personaId, { rolId: e.rolId })
    return { personaId: e.personaId, rolId: e.rolId, revocado: fila !== null }
  },
})

// ── Marketing: portafolio ───────────────────────────────────────────────

async function portafolioOrThrow(ex: Ejecutor, id: string): Promise<typeof s.portafolio.$inferSelect> {
  const [f] = await ex.select().from(s.portafolio).where(eq(s.portafolio.id, id))
  if (!f) throw new NoEncontrado('No existe una entrada de portafolio con ese id.')
  return f
}

/** Comprueba que un proyecto o una variante exista antes de enlazarlos (la base lo exigiría igualmente). */
async function enlacesExisten(ex: Ejecutor, enlaces: { proyectoId?: string | null; espacioVarianteId?: string | null }): Promise<void> {
  if (enlaces.proyectoId) {
    const [p] = await ex.select({ id: s.proyectos.id }).from(s.proyectos).where(eq(s.proyectos.id, enlaces.proyectoId))
    if (!p) throw new NoEncontrado('No existe el proyecto indicado.')
  }
  if (enlaces.espacioVarianteId) {
    const [v] = await ex.select({ id: s.espacioVariantes.id }).from(s.espacioVariantes).where(eq(s.espacioVariantes.id, enlaces.espacioVarianteId))
    if (!v) throw new NoEncontrado('No existe la variante de espacio indicada.')
  }
}

const proyectarPortafolio = (f: typeof s.portafolio.$inferSelect) => ({
  id: f.id,
  etiqueta: f.titulo,
  titulo: f.titulo,
  categoriaEspacio: f.categoriaEspacio,
  barrio: f.barrio,
  slug: f.slug,
  publicado: f.publicado,
  destacado: f.destacado,
  orden: f.orden,
  precioReferencial: f.precioReferencial,
  proyectoId: f.proyectoId,
  espacioVarianteId: f.espacioVarianteId,
  imagenPortafolioUrl: f.imagenPortafolioUrl,
  galeria: leerImagenes(f.galeriaPortafolioUrl).map(({ url, alt, pie }) => ({ url, alt, pie })),
})

export const portafolioListar = definir({
  nombre: 'marketing.portafolio_listar',
  descripcion: `Lista las entradas del portafolio público (publicadas y sin publicar). Busca por texto en título, categoría, barrio o slug.`,
  dominio: 'marketing',
  tipo: 'lectura',
  permiso: 'marketing:leer',
  superficies: ['chat', 'mcp'],
  produce: ['portafolios'],
  entrada: z.strictObject({ texto: TEXTO_BUSCAR.optional(), limite: LIMITE }),
  salida: z.object({ total: z.number(), resultados: z.array(z.object({ id: z.string(), etiqueta: z.string() }).passthrough()) }),
  ejecutar: async ({ texto: busqueda, limite }, ctx) => {
    const filas = await ctx.ex.select().from(s.portafolio)
    const { total, resultados } = buscarEnLista(filas, busqueda, (f) => [f.titulo, f.categoriaEspacio, f.barrio ?? '', f.slug], limiteDe(limite))
    for (const f of resultados) await ctx.producir('portafolios', f.id)
    return { total, resultados: resultados.map(proyectarPortafolio) }
  },
})

/** Portada de una entrada: una foto ya subida con archivos.subir (destino portafolio_imagen). No se aceptan URLs de fuera: la web pública la muestra tal cual. */
const esquemaPortada = z.url('La imagen debe ser una URL').max(500).refine(
  (u) => esUrlDeCarpetaDeNuestroBucket(u, PREFIJO_PORTAFOLIO_FICHA),
  'La portada debe ser una foto ya subida con el destino portafolio_imagen (archivos.subir).',
)

export const portafolioCrear = definir({
  nombre: 'marketing.portafolio_crear',
  descripcion: `Crea una entrada del portafolio público (título, categoría de espacio y, si hay, descripción, barrio, tipo de proyecto, precio referencial, imagen de portada, galería y enlaces a un proyecto o variante). La portada y las fotos de la galería son fotos ya subidas con archivos.subir (destino portafolio_imagen), y una misma foto no puede repetirse. El slug se genera solo. Requiere confirmación.`,
  dominio: 'marketing',
  tipo: 'escritura',
  permiso: 'marketing:escribir',
  superficies: ['chat', 'mcp'],
  entrada: z.strictObject({
    titulo: texto(160),
    categoriaEspacio: texto(80),
    descripcionComercial: texto(2000).optional(),
    barrio: texto(80).optional(),
    tipoProyecto: texto(80).optional(),
    precioReferencial: texto(40).optional(),
    materialesDestacados: z.array(texto(80)).max(30).optional(),
    imagenPortafolioUrl: esquemaPortada.optional(),
    galeria: esquemaFotosCampoMcpSinRepetir(SLOT_PORTAFOLIO_GALERIA, PREFIJO_PORTAFOLIO_FICHA).describe(
      'Galería de la entrada, en orden: hasta 30 fotos. Cada url viene de archivos.subir con destino portafolio_imagen; alt y pie son opcionales.',
    ),
    publicado: z.boolean().optional(),
    destacado: z.boolean().optional(),
    orden: z.number().int().nonnegative().optional(),
    proyectoId: UUID.optional(),
    espacioVarianteId: UUID.optional(),
  }),
  salida: z.object({ portafolioId: z.string(), slug: z.string() }),
  proponer: async ({ galeria, ...alta }, ctx) => {
    await enlacesExisten(ctx.ex, alta)
    const fotos = galeria?.length ? `, con ${galeria.length} ${galeria.length === 1 ? 'foto' : 'fotos'} en la galería` : ''
    return {
      resumen: `Crear la entrada de portafolio "${alta.titulo}" (${alta.categoriaEspacio})${alta.publicado ? ', publicada' : ', sin publicar'}${fotos}.`,
      payload: { ...alta, galeriaPortafolioUrl: galeria ?? [] },
    }
  },
  aplicar: async (payload, tx, ctx) => {
    const fila = await crearPortafolio(tx, payload as AltaPortafolio)
    await auditar(tx, ctx.usuario, 'portafolio.crear', 'portafolio', fila.id, { titulo: fila.titulo, slug: fila.slug })
    return { portafolioId: fila.id, slug: fila.slug }
  },
})

export const portafolioActualizar = definir({
  nombre: 'marketing.portafolio_actualizar',
  descripcion: `Cambia datos de una entrada del portafolio. Indica solo lo que cambia. La galería, si se indica, reemplaza la anterior completa (una lista vacía la vacía). La portada es una foto ya subida con destino portafolio_imagen; null la quita. El slug no se cambia. Requiere confirmación.`,
  dominio: 'marketing',
  tipo: 'escritura',
  permiso: 'marketing:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['portafolios'],
  entrada: z.strictObject({
    portafolioId: UUID,
    titulo: texto(160).optional(),
    categoriaEspacio: texto(80).optional(),
    descripcionComercial: texto(2000).nullable().optional(),
    barrio: texto(80).nullable().optional(),
    tipoProyecto: texto(80).nullable().optional(),
    precioReferencial: texto(40).nullable().optional(),
    materialesDestacados: z.array(texto(80)).max(30).optional(),
    imagenPortafolioUrl: esquemaPortada.nullable().optional(),
    galeria: esquemaFotosCampoMcpSinRepetir(SLOT_PORTAFOLIO_GALERIA, PREFIJO_PORTAFOLIO_FICHA).describe(
      'Galería completa de la entrada: reemplaza la anterior. Cada url viene de archivos.subir con destino portafolio_imagen; una lista vacía la vacía.',
    ),
    destacado: z.boolean().optional(),
    orden: z.number().int().nonnegative().optional(),
    proyectoId: UUID.nullable().optional(),
    espacioVarianteId: UUID.nullable().optional(),
  }),
  salida: z.object({ portafolioId: z.string(), slug: z.string() }),
  proponer: async (e, ctx) => {
    const actual = await portafolioOrThrow(ctx.ex, e.portafolioId)
    const { portafolioId, galeria, ...resto } = e
    const campos = Object.keys(e).filter((k) => k !== 'portafolioId')
    if (campos.length === 0) throw new EntradaInvalida('Indica al menos un dato a cambiar.')
    await enlacesExisten(ctx.ex, { proyectoId: resto.proyectoId, espacioVarianteId: resto.espacioVarianteId })
    const cambios = galeria === undefined ? resto : { ...resto, galeriaPortafolioUrl: galeria }
    return { resumen: `Actualizar la entrada de portafolio "${actual.titulo}": ${campos.join(', ')}.`, payload: { portafolioId, cambios } }
  },
  aplicar: async (payload, tx, ctx) => {
    const p = payload as { portafolioId: string; cambios: CambiosPortafolio }
    const fila = await actualizarPortafolio(tx, p.portafolioId, p.cambios)
    if (!fila) throw new NoEncontrado('La entrada ya no existe.')
    await auditar(tx, ctx.usuario, 'portafolio.actualizar', 'portafolio', p.portafolioId, { campos: Object.keys(p.cambios) })
    return { portafolioId: p.portafolioId, slug: fila.slug }
  },
})

export const portafolioPublicar = definir({
  nombre: 'marketing.portafolio_publicar',
  descripcion: `Publica una entrada del portafolio en el sitio público. Requiere confirmación.`,
  dominio: 'marketing',
  tipo: 'escritura',
  permiso: 'marketing:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['portafolios'],
  entrada: z.strictObject({ portafolioId: UUID }),
  salida: z.object({ portafolioId: z.string(), publicado: z.boolean() }),
  proponer: async (e, ctx) => {
    const f = await portafolioOrThrow(ctx.ex, e.portafolioId)
    if (f.publicado) throw new ConflictoEstado(`"${f.titulo}" ya está publicada.`)
    return { resumen: `Publicar en el sitio la entrada de portafolio "${f.titulo}".`, payload: e }
  },
  aplicar: async (payload, tx, ctx) => {
    const e = payload as { portafolioId: string }
    const fila = await fijarPublicadoPortafolio(tx, e.portafolioId, true)
    if (!fila) throw new NoEncontrado('La entrada ya no existe.')
    await auditar(tx, ctx.usuario, 'portafolio.publicar', 'portafolio', e.portafolioId)
    return { portafolioId: e.portafolioId, publicado: true }
  },
})

export const portafolioDespublicar = definir({
  nombre: 'marketing.portafolio_despublicar',
  descripcion: `Quita del sitio público una entrada del portafolio (sigue existiendo en el ERP). Requiere confirmación.`,
  dominio: 'marketing',
  tipo: 'escritura',
  permiso: 'marketing:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['portafolios'],
  entrada: z.strictObject({ portafolioId: UUID }),
  salida: z.object({ portafolioId: z.string(), publicado: z.boolean() }),
  proponer: async (e, ctx) => {
    const f = await portafolioOrThrow(ctx.ex, e.portafolioId)
    if (!f.publicado) throw new ConflictoEstado(`"${f.titulo}" no está publicada.`)
    return { resumen: `Quitar del sitio la entrada de portafolio "${f.titulo}".`, payload: e }
  },
  aplicar: async (payload, tx, ctx) => {
    const e = payload as { portafolioId: string }
    const fila = await fijarPublicadoPortafolio(tx, e.portafolioId, false)
    if (!fila) throw new NoEncontrado('La entrada ya no existe.')
    await auditar(tx, ctx.usuario, 'portafolio.despublicar', 'portafolio', e.portafolioId)
    return { portafolioId: e.portafolioId, publicado: false }
  },
})

export const portafolioEliminar = definir({
  nombre: 'marketing.portafolio_eliminar',
  descripcion: `Elimina una entrada del portafolio. No borra el proyecto, la variante ni los demás espacios relacionados. Requiere confirmación.`,
  dominio: 'marketing',
  tipo: 'escritura',
  permiso: 'marketing:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['portafolios'],
  entrada: z.strictObject({ portafolioId: UUID }),
  salida: z.object({ portafolioId: z.string(), eliminado: z.boolean() }),
  proponer: async (e, ctx) => {
    const f = await portafolioOrThrow(ctx.ex, e.portafolioId)
    return { resumen: `Eliminar la entrada de portafolio "${f.titulo}". No borra el proyecto ni la variante.`, payload: e }
  },
  aplicar: async (payload, tx, ctx) => {
    const e = payload as { portafolioId: string }
    const eliminado = await eliminarPortafolio(tx, e.portafolioId)
    await auditar(tx, ctx.usuario, 'portafolio.eliminar', 'portafolio', e.portafolioId)
    return { portafolioId: e.portafolioId, eliminado }
  },
})

// ── Marketing: testimonios ──────────────────────────────────────────────

const FUENTES_TESTIMONIO = ['GBP', 'WhatsApp', 'Notion', 'video', 'otro'] as const

async function testimonioOrThrow(ex: Ejecutor, id: string): Promise<typeof s.testimonios.$inferSelect> {
  const [t] = await ex.select().from(s.testimonios).where(eq(s.testimonios.id, id))
  if (!t) throw new NoEncontrado('No existe un testimonio con ese id.')
  return t
}

export const testimoniosListar = definir({
  nombre: 'marketing.testimonios_listar',
  descripcion: `Lista los testimonios (publicados y sin publicar). Busca por texto en el contenido, el autor o el barrio.`,
  dominio: 'marketing',
  tipo: 'lectura',
  permiso: 'marketing:leer',
  superficies: ['chat', 'mcp'],
  produce: ['testimonios'],
  entrada: z.strictObject({ texto: TEXTO_BUSCAR.optional(), limite: LIMITE }),
  salida: z.object({ total: z.number(), resultados: z.array(z.object({ id: z.string(), etiqueta: z.string() }).passthrough()) }),
  ejecutar: async ({ texto: busqueda, limite }, ctx) => {
    const filas = await ctx.ex.select().from(s.testimonios)
    const { total, resultados } = buscarEnLista(filas, busqueda, (t) => [t.contenido, t.nombreAutor ?? '', t.barrio ?? ''], limiteDe(limite))
    for (const t of resultados) await ctx.producir('testimonios', t.id)
    return {
      total,
      resultados: resultados.map((t) => ({
        id: t.id,
        etiqueta: `${(t.nombreAutor ?? 'Anónimo')}: ${t.contenido.slice(0, 60)}`,
        contenido: t.contenido,
        nombreAutor: t.nombreAutor,
        rating: t.rating,
        publicado: t.publicado,
        aprobado: t.aprobado,
        curado: t.curado,
      })),
    }
  },
})

export const testimonioCrear = definir({
  nombre: 'marketing.testimonio_crear',
  descripcion: `Crea un testimonio (contenido y, si hay, autor, calificación, fuente, barrio, tipo de proyecto, cliente o proyecto enlazado). Nace sin publicar. Requiere confirmación.`,
  dominio: 'marketing',
  tipo: 'escritura',
  permiso: 'marketing:escribir',
  superficies: ['chat', 'mcp'],
  entrada: z.strictObject({
    contenido: texto(2000),
    nombreAutor: texto(120).optional(),
    rating: z.number().int().min(1).max(5).optional(),
    fuente: z.enum(FUENTES_TESTIMONIO).optional(),
    barrio: texto(80).optional(),
    tipoProyecto: texto(80).optional(),
    urlFuente: z.url('La fuente debe ser una URL').max(500).optional(),
    fechaPublicacion: texto(40).optional(),
    clienteId: UUID.optional(),
    proyectoId: UUID.optional(),
  }),
  salida: z.object({ testimonioId: z.string() }),
  proponer: async (e, ctx) => {
    if (e.clienteId) {
      const [c] = await ctx.ex.select({ id: s.clientes.id }).from(s.clientes).where(eq(s.clientes.id, e.clienteId))
      if (!c) throw new NoEncontrado('No existe el cliente indicado.')
    }
    await enlacesExisten(ctx.ex, { proyectoId: e.proyectoId })
    return { resumen: `Crear un testimonio${e.nombreAutor ? ` de ${e.nombreAutor}` : ''} (sin publicar).`, payload: e }
  },
  aplicar: async (payload, tx, ctx) => {
    const fila = await crearTestimonio(tx, payload as AltaTestimonio)
    await auditar(tx, ctx.usuario, 'testimonio.crear', 'testimonio', fila.id)
    return { testimonioId: fila.id }
  },
})

export const testimonioActualizar = definir({
  nombre: 'marketing.testimonio_actualizar',
  descripcion: `Edita un testimonio. Indica solo lo que cambia. Para publicarlo usa marketing.testimonio_publicar. Requiere confirmación.`,
  dominio: 'marketing',
  tipo: 'escritura',
  permiso: 'marketing:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['testimonios'],
  entrada: z.strictObject({
    testimonioId: UUID,
    contenido: texto(2000).optional(),
    nombreAutor: texto(120).nullable().optional(),
    rating: z.number().int().min(1).max(5).nullable().optional(),
    fuente: z.enum(FUENTES_TESTIMONIO).optional(),
    barrio: texto(80).nullable().optional(),
    tipoProyecto: texto(80).nullable().optional(),
    urlFuente: z.url('La fuente debe ser una URL').max(500).nullable().optional(),
    fechaPublicacion: texto(40).nullable().optional(),
    curado: z.boolean().optional(),
    aprobado: z.boolean().optional(),
  }),
  salida: z.object({ testimonioId: z.string() }),
  proponer: async (e, ctx) => {
    await testimonioOrThrow(ctx.ex, e.testimonioId)
    const { testimonioId, ...cambios } = e
    if (Object.keys(cambios).length === 0) throw new EntradaInvalida('Indica al menos un dato a cambiar.')
    return { resumen: `Actualizar el testimonio: ${Object.keys(cambios).join(', ')}.`, payload: { testimonioId, cambios } }
  },
  aplicar: async (payload, tx, ctx) => {
    const p = payload as { testimonioId: string; cambios: CambiosTestimonio }
    const fila = await actualizarTestimonio(tx, p.testimonioId, p.cambios)
    if (!fila) throw new NoEncontrado('El testimonio ya no existe.')
    await auditar(tx, ctx.usuario, 'testimonio.actualizar', 'testimonio', p.testimonioId, { campos: Object.keys(p.cambios) })
    return { testimonioId: p.testimonioId }
  },
})

export const testimonioPublicar = definir({
  nombre: 'marketing.testimonio_publicar',
  descripcion: `Publica un testimonio en el sitio (queda publicado, aprobado y curado). Requiere confirmación.`,
  dominio: 'marketing',
  tipo: 'escritura',
  permiso: 'marketing:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['testimonios'],
  entrada: z.strictObject({ testimonioId: UUID }),
  salida: z.object({ testimonioId: z.string(), publicado: z.boolean() }),
  proponer: async (e, ctx) => {
    const t = await testimonioOrThrow(ctx.ex, e.testimonioId)
    if (t.publicado) throw new ConflictoEstado('El testimonio ya está publicado.')
    return { resumen: `Publicar el testimonio${t.nombreAutor ? ` de ${t.nombreAutor}` : ''} en el sitio.`, payload: e }
  },
  aplicar: async (payload, tx, ctx) => {
    const e = payload as { testimonioId: string }
    const fila = await publicarTestimonio(tx, e.testimonioId)
    if (!fila) throw new NoEncontrado('El testimonio ya no existe.')
    await auditar(tx, ctx.usuario, 'testimonio.publicar', 'testimonio', e.testimonioId)
    return { testimonioId: e.testimonioId, publicado: true }
  },
})

export const testimonioDespublicar = definir({
  nombre: 'marketing.testimonio_despublicar',
  descripcion: `Quita un testimonio del sitio (sigue en el ERP, aprobado y curado como estaba). Requiere confirmación.`,
  dominio: 'marketing',
  tipo: 'escritura',
  permiso: 'marketing:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['testimonios'],
  entrada: z.strictObject({ testimonioId: UUID }),
  salida: z.object({ testimonioId: z.string(), publicado: z.boolean() }),
  proponer: async (e, ctx) => {
    const t = await testimonioOrThrow(ctx.ex, e.testimonioId)
    if (!t.publicado) throw new ConflictoEstado('El testimonio no está publicado.')
    return { resumen: `Quitar del sitio el testimonio${t.nombreAutor ? ` de ${t.nombreAutor}` : ''}.`, payload: e }
  },
  aplicar: async (payload, tx, ctx) => {
    const e = payload as { testimonioId: string }
    const fila = await despublicarTestimonio(tx, e.testimonioId)
    if (!fila) throw new NoEncontrado('El testimonio ya no existe.')
    await auditar(tx, ctx.usuario, 'testimonio.despublicar', 'testimonio', e.testimonioId)
    return { testimonioId: e.testimonioId, publicado: false }
  },
})

// ── Marketing: bitácora ─────────────────────────────────────────────────

export const bitacoraListar = definir({
  nombre: 'marketing.bitacora_listar',
  descripcion: `Lista los artículos de la bitácora (publicados y borradores). Busca por texto en título, extracto o slug.`,
  dominio: 'marketing',
  tipo: 'lectura',
  permiso: 'marketing:leer',
  superficies: ['chat', 'mcp'],
  entrada: z.strictObject({ texto: TEXTO_BUSCAR.optional(), limite: LIMITE }),
  salida: z.object({ total: z.number(), resultados: z.array(z.object({ id: z.string(), etiqueta: z.string() }).passthrough()) }),
  ejecutar: async ({ texto: busqueda, limite }, ctx) => {
    const filas = await ctx.ex.select().from(s.bitacoraArticulos)
    const { total, resultados } = buscarEnLista(filas, busqueda, (a) => [a.titulo, a.extracto ?? '', a.slug], limiteDe(limite))
    return {
      total,
      resultados: resultados.map((a) => ({ id: a.id, etiqueta: a.titulo, slug: a.slug, categoria: a.categoria, publicado: a.publicado, fechaPublicacion: a.fechaPublicacion })),
    }
  },
})

export const bitacoraCrear = definir({
  nombre: 'marketing.bitacora_crear',
  descripcion: `Crea un artículo de bitácora (slug, título, extracto, contenido y, si hay, categoría, portada, fecha, proyecto relacionado y si se publica). El slug debe ser único. Requiere confirmación.`,
  dominio: 'marketing',
  tipo: 'escritura',
  permiso: 'marketing:escribir',
  superficies: ['chat', 'mcp'],
  entrada: z.strictObject({
    slug: z.string().trim().min(3).max(120).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'el slug usa minúsculas, números y guiones'),
    titulo: texto(160),
    extracto: texto(400).optional(),
    contenidoLargo: texto(20000),
    categoria: z.enum(['casos_estudio', 'materiales_tecnica', 'diseno_arquitectura', 'mantenimiento']).optional(),
    imagenPortada: z.url('La portada debe ser una URL').max(500).optional(),
    fechaPublicacion: texto(40).optional(),
    publicado: z.boolean().optional(),
    proyectoRelacionadoId: UUID.optional(),
  }),
  salida: z.object({ articuloId: z.string(), slug: z.string() }),
  proponer: async (e, ctx) => {
    const ocupado = await slugBitacoraOcupado(ctx.ex, e.slug)
    if (ocupado) throw new ErrorDuplicado(`Ya existe un artículo con el slug "${e.slug}".`, ocupado)
    await enlacesExisten(ctx.ex, { proyectoId: e.proyectoRelacionadoId })
    return { resumen: `Crear el artículo "${e.titulo}" (${e.slug})${e.publicado ? ', publicado' : ', como borrador'}.`, payload: e }
  },
  aplicar: async (payload, tx, ctx) => {
    const fila = await crearArticuloBitacora(tx, payload as AltaArticulo)
    await auditar(tx, ctx.usuario, 'bitacora.crear', 'bitacora_articulo', fila.id, { slug: fila.slug })
    return { articuloId: fila.id, slug: fila.slug }
  },
})

// ── Marketing: atributos técnicos ───────────────────────────────────────

async function atributoOrThrow(ex: Ejecutor, id: string): Promise<typeof s.atributosTecnicos.$inferSelect> {
  const [a] = await ex.select().from(s.atributosTecnicos).where(eq(s.atributosTecnicos.id, id))
  if (!a) throw new NoEncontrado('No existe un atributo técnico con ese id.')
  return a
}

export const atributosListar = definir({
  nombre: 'marketing.atributos_listar',
  descripcion: `Lista los atributos técnicos (las tarjetas de "Validación Técnica" de cada landing de espacio). Busca por texto en título, cuerpo, badge o tipo de espacio.`,
  dominio: 'marketing',
  tipo: 'lectura',
  permiso: 'marketing:leer',
  superficies: ['chat', 'mcp'],
  produce: ['atributos'],
  entrada: z.strictObject({ texto: TEXTO_BUSCAR.optional(), limite: LIMITE }),
  salida: z.object({ total: z.number(), resultados: z.array(z.object({ id: z.string(), etiqueta: z.string() }).passthrough()) }),
  ejecutar: async ({ texto: busqueda, limite }, ctx) => {
    const filas = await ctx.ex.select().from(s.atributosTecnicos)
    const { total, resultados } = buscarEnLista(filas, busqueda, (a) => [a.titulo, a.cuerpo, a.badge ?? '', a.tipoEspacio], limiteDe(limite))
    for (const a of resultados) await ctx.producir('atributos', a.id)
    return {
      total,
      resultados: resultados.map((a) => ({ id: a.id, etiqueta: `${a.titulo} (${a.tipoEspacio})`, tipoEspacio: a.tipoEspacio, titulo: a.titulo, badge: a.badge, visible: a.visible, orden: a.orden })),
    }
  },
})

export const atributoCrear = definir({
  nombre: 'marketing.atributo_crear',
  descripcion: `Crea un atributo técnico para la landing de un tipo de espacio (tipo, título, cuerpo y, si hay, badge, imagen, visibilidad y orden). Requiere confirmación.`,
  dominio: 'marketing',
  tipo: 'escritura',
  permiso: 'marketing:escribir',
  superficies: ['chat', 'mcp'],
  entrada: z.strictObject({
    tipoEspacio: z.enum(CODIGOS_TIPO_ESPACIO),
    titulo: texto(120),
    cuerpo: texto(600),
    badge: texto(40).optional(),
    imagenUrl: z.url('La imagen debe ser una URL').max(500).optional(),
    visible: z.boolean().optional(),
    orden: z.number().int().nonnegative().optional(),
  }),
  salida: z.object({ atributoId: z.string() }),
  proponer: async (e) => ({ resumen: `Crear el atributo técnico "${e.titulo}" para ${e.tipoEspacio}.`, payload: e }),
  aplicar: async (payload, tx, ctx) => {
    const fila = await crearAtributo(tx, payload as AltaAtributo)
    await auditar(tx, ctx.usuario, 'atributo.crear', 'atributo_tecnico', fila.id, { tipoEspacio: fila.tipoEspacio })
    return { atributoId: fila.id }
  },
})

export const atributoActualizar = definir({
  nombre: 'marketing.atributo_actualizar',
  descripcion: `Edita un atributo técnico. Indica solo lo que cambia. Requiere confirmación.`,
  dominio: 'marketing',
  tipo: 'escritura',
  permiso: 'marketing:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['atributos'],
  entrada: z.strictObject({
    atributoId: UUID,
    tipoEspacio: z.enum(CODIGOS_TIPO_ESPACIO).optional(),
    titulo: texto(120).optional(),
    cuerpo: texto(600).optional(),
    badge: texto(40).nullable().optional(),
    imagenUrl: z.url('La imagen debe ser una URL').max(500).nullable().optional(),
    visible: z.boolean().optional(),
    orden: z.number().int().nonnegative().optional(),
  }),
  salida: z.object({ atributoId: z.string() }),
  proponer: async (e, ctx) => {
    const actual = await atributoOrThrow(ctx.ex, e.atributoId)
    const { atributoId, ...cambios } = e
    if (Object.keys(cambios).length === 0) throw new EntradaInvalida('Indica al menos un dato a cambiar.')
    return { resumen: `Actualizar el atributo "${actual.titulo}": ${Object.keys(cambios).join(', ')}.`, payload: { atributoId, cambios } }
  },
  aplicar: async (payload, tx, ctx) => {
    const p = payload as { atributoId: string; cambios: CambiosAtributo }
    const fila = await actualizarAtributo(tx, p.atributoId, p.cambios)
    if (!fila) throw new NoEncontrado('El atributo ya no existe.')
    await auditar(tx, ctx.usuario, 'atributo.actualizar', 'atributo_tecnico', p.atributoId, { campos: Object.keys(p.cambios) })
    return { atributoId: p.atributoId }
  },
})

export const atributoEliminar = definir({
  nombre: 'marketing.atributo_eliminar',
  descripcion: `Elimina un atributo técnico de la landing. Requiere confirmación.`,
  dominio: 'marketing',
  tipo: 'escritura',
  permiso: 'marketing:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['atributos'],
  entrada: z.strictObject({ atributoId: UUID }),
  salida: z.object({ atributoId: z.string(), eliminado: z.boolean() }),
  proponer: async (e, ctx) => {
    const a = await atributoOrThrow(ctx.ex, e.atributoId)
    return { resumen: `Eliminar el atributo técnico "${a.titulo}" (${a.tipoEspacio}).`, payload: e }
  },
  aplicar: async (payload, tx, ctx) => {
    const e = payload as { atributoId: string }
    const eliminado = await eliminarAtributo(tx, e.atributoId)
    await auditar(tx, ctx.usuario, 'atributo.eliminar', 'atributo_tecnico', e.atributoId)
    return { atributoId: e.atributoId, eliminado }
  },
})

// ── Catálogo de espacios arquitectónicos (solo lectura: el ERP no los edita) ──

export const catalogoEspaciosArquitectonicos = definir({
  nombre: 'catalogo.espacios_arquitectonicos',
  descripcion: `Lista los espacios arquitectónicos del catálogo (código, nombre, descripción, unidad base, rango de tamaño y ejemplo). Busca por texto. Solo lectura: el ERP no los edita.`,
  dominio: 'catalogo',
  tipo: 'lectura',
  permiso: 'catalogo:leer',
  superficies: ['chat', 'mcp'],
  entrada: z.strictObject({ texto: TEXTO_BUSCAR.optional(), limite: LIMITE }),
  salida: z.object({ total: z.number(), resultados: z.array(z.object({ id: z.string(), etiqueta: z.string() }).passthrough()) }),
  ejecutar: async ({ texto: busqueda, limite }, ctx) => {
    const filas = await ctx.ex.select().from(s.catalogoEspaciosArquitectonicos)
    const { total, resultados } = buscarEnLista(filas, busqueda, (f) => [f.codigo, f.nombre, f.descripcion ?? ''], limiteDe(limite))
    return {
      total,
      resultados: resultados.map((f) => ({
        id: f.id,
        etiqueta: `${f.nombre} (${f.codigo})`,
        codigo: f.codigo,
        nombre: f.nombre,
        descripcion: f.descripcion,
        unidadBase: f.unidadBase,
        rangoMinimo: f.rangoMinimo,
        rangoMaximo: f.rangoMaximo,
        ejemploTamanio: f.ejemploTamanio,
      })),
    }
  },
})

// ── Registro de este grupo ──────────────────────────────────────────────

export const OPERACIONES_EQUIPO = [
  equipoPersonasBuscar,
  equipoPersonaConsultar,
  equipoRolesListar,
  equipoPersonaCrear,
  equipoPersonaActualizar,
  equipoPersonaDesactivar,
  equipoPersonaReactivar,
  equipoRolAsignar,
  equipoRolDesasignar,
] as const

// ── Marketing: renders conceptuales (galería pública) ────────────────────
// La imagen se sube antes a R2 desde el ERP: el MCP todavía no sube archivos (pendiente: archivos.subir). Aquí la
// imagen es una URL que ya está en el bucket; una URL de fuera se rechaza (el ERP la guardaba vacía en silencio).

const RENDER_SALIDA = z.object({
  id: z.string(),
  tipoEspacio: z.string(),
  titulo: z.string().nullable(),
  imagenUrl: z.string(),
  visible: z.boolean(),
  orden: z.number(),
})

// Solo https y el host exacto del origen público del bucket (lib/r2/bucket.ts: el mismo que usa la subida).
const URL_BUCKET = z
  .string()
  .trim()
  .refine((u) => esUrlDelBucket(u), 'imagenUrl debe ser una URL del bucket de R2 del ERP ya subida (no se aceptan URLs de fuera).')

type FilaRender = typeof s.rendersConceptuales.$inferSelect

function aSalidaRender(f: FilaRender): z.infer<typeof RENDER_SALIDA> {
  return { id: f.id, tipoEspacio: f.tipoEspacio, titulo: f.titulo ?? null, imagenUrl: f.imagenUrl, visible: f.visible, orden: f.orden }
}

async function renderOrThrow(ex: Ejecutor, id: string): Promise<FilaRender> {
  const [f] = await ex.select().from(s.rendersConceptuales).where(eq(s.rendersConceptuales.id, id)).limit(1)
  if (!f) throw new NoEncontrado('No existe un render con ese id.')
  return f
}

export const rendersListar = definir({
  nombre: 'marketing.renders_listar',
  descripcion: `Lista los renders conceptuales de la galería: tipo de espacio, título, imagen, si está visible y su orden. Usa el id en marketing.render_actualizar y marketing.render_eliminar.`,
  dominio: 'marketing',
  tipo: 'lectura',
  permiso: 'marketing:leer',
  superficies: ['chat', 'mcp'],
  produce: ['renders'],
  entrada: z.strictObject({}),
  salida: z.object({ total: z.number(), resultados: z.array(RENDER_SALIDA) }),
  ejecutar: async (_e, ctx) => {
    const filas = await ctx.ex.select().from(s.rendersConceptuales).orderBy(desc(s.rendersConceptuales.createdAt))
    for (const f of filas) await ctx.producir('renders', f.id)
    return { total: filas.length, resultados: filas.map(aSalidaRender) }
  },
})

export const rendersCrear = definir({
  nombre: 'marketing.render_crear',
  descripcion: `Agrega un render a la galería pública: tipo de espacio, imagen (URL del bucket de R2 ya subida) y título opcional. Requiere confirmación.`,
  dominio: 'marketing',
  tipo: 'escritura',
  permiso: 'marketing:escribir',
  superficies: ['chat', 'mcp'],
  entrada: z.strictObject({
    tipoEspacio: z.string().trim().min(1).max(80),
    imagenUrl: URL_BUCKET,
    titulo: z.string().trim().max(120).nullable().optional(),
  }),
  salida: RENDER_SALIDA,
  proponer: async (e) => ({
    resumen: `Agregar a la galería un render de "${e.tipoEspacio}"${e.titulo ? ` titulado "${e.titulo}"` : ''}.`,
    payload: e,
  }),
  aplicar: async (payload, tx, ctx) => {
    const e = payload as { tipoEspacio: string; imagenUrl: string; titulo?: string | null }
    const [{ value }] = await tx.select({ value: count() }).from(s.rendersConceptuales)
    const [nuevo] = await tx
      .insert(s.rendersConceptuales)
      .values({ tipoEspacio: e.tipoEspacio, imagenUrl: e.imagenUrl, titulo: e.titulo ?? null, visible: true, orden: value })
      .returning()
    await auditar(tx, ctx.usuario, 'render.crear', 'render_conceptual', nuevo.id)
    return aSalidaRender(nuevo)
  },
})

export const rendersActualizar = definir({
  nombre: 'marketing.render_actualizar',
  descripcion: `Cambia un render de la galería: tipo de espacio, imagen (URL del bucket de R2 ya subida), título, visible u orden. Solo cambia los campos que envías. Requiere confirmación.`,
  dominio: 'marketing',
  tipo: 'escritura',
  permiso: 'marketing:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['renders'],
  entrada: z.strictObject({
    renderId: UUID,
    tipoEspacio: z.string().trim().min(1).max(80).optional(),
    imagenUrl: URL_BUCKET.optional(),
    titulo: z.string().trim().max(120).nullable().optional(),
    visible: z.boolean().optional(),
    orden: z.number().int().min(0).optional(),
  }),
  salida: RENDER_SALIDA,
  proponer: async (e, ctx) => {
    await renderOrThrow(ctx.ex, e.renderId)
    const cambios = Object.keys(e).filter((k) => k !== 'renderId')
    if (cambios.length === 0) throw new EntradaInvalida('Indica al menos un campo que cambiar.')
    return { resumen: `Cambiar el render ${e.renderId}: ${cambios.join(', ')}.`, payload: e }
  },
  aplicar: async (payload, tx, ctx) => {
    const { renderId, ...cambios } = payload as { renderId: string } & Partial<FilaRender>
    const [actualizado] = await tx
      .update(s.rendersConceptuales)
      .set(cambios)
      .where(eq(s.rendersConceptuales.id, renderId))
      .returning()
    if (!actualizado) throw new NoEncontrado('No existe un render con ese id.')
    await auditar(tx, ctx.usuario, 'render.actualizar', 'render_conceptual', renderId)
    return aSalidaRender(actualizado)
  },
})

export const rendersEliminar = definir({
  nombre: 'marketing.render_eliminar',
  descripcion: `Quita un render de la galería pública. Requiere confirmación.`,
  dominio: 'marketing',
  tipo: 'escritura',
  permiso: 'marketing:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['renders'],
  entrada: z.strictObject({ renderId: UUID }),
  salida: z.object({ renderId: z.string(), eliminado: z.boolean() }),
  proponer: async (e, ctx) => {
    const f = await renderOrThrow(ctx.ex, e.renderId)
    return {
      resumen: `Quitar de la galería el render de "${f.tipoEspacio}"${f.titulo ? ` titulado "${f.titulo}"` : ''}.`,
      payload: e,
    }
  },
  aplicar: async (payload, tx, ctx) => {
    const e = payload as { renderId: string }
    const eliminados = await tx.delete(s.rendersConceptuales).where(eq(s.rendersConceptuales.id, e.renderId)).returning({ id: s.rendersConceptuales.id })
    await auditar(tx, ctx.usuario, 'render.eliminar', 'render_conceptual', e.renderId)
    return { renderId: e.renderId, eliminado: eliminados.length > 0 }
  },
})

export const OPERACIONES_MARKETING = [
  rendersListar,
  rendersCrear,
  rendersActualizar,
  rendersEliminar,
  portafolioListar,
  portafolioCrear,
  portafolioActualizar,
  portafolioPublicar,
  portafolioDespublicar,
  portafolioEliminar,
  testimoniosListar,
  testimonioCrear,
  testimonioActualizar,
  testimonioPublicar,
  testimonioDespublicar,
  bitacoraListar,
  bitacoraCrear,
  atributosListar,
  atributoCrear,
  atributoActualizar,
  atributoEliminar,
] as const

/** Todas las operaciones de este grupo (equipo, marketing, catálogo de espacios y plantillas). */
export const OPERACIONES_EQUIPO_CATALOGOS = [
  ...OPERACIONES_EQUIPO,
  ...OPERACIONES_MARKETING,
  catalogoEspaciosArquitectonicos,
  ...OPERACIONES_PLANTILLAS,
] as const

/** Texto de los dominios que añade este grupo al mapa del modelo (lo integra lib/ops/dominios.ts). */
export const DOMINIO_EQUIPO_CATALOGOS: Readonly<Record<string, { nombre: string; descripcion: string }>> = {
  equipo: { nombre: 'Equipo', descripcion: 'Personas del equipo: buscar, dar de alta, actualizar, dar de baja o reactivar, y asignar o revocar roles.' },
  marketing: {
    nombre: 'Marketing',
    descripcion: 'Portafolio público, testimonios, bitácora, atributos técnicos de las landings y renders conceptuales de la galería (publicar o quitar del sitio requiere confirmación).',
  },
}
