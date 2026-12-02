/**
 * Pruebas de `guardarPlantillaCompleta` (lib/data/plantillas/guardado-completo.ts).
 *
 * 1. Equivalencia: la acción transaccional y la secuencia antigua del modal (crear/actualizar,
 *    resetear, grupo por grupo, ítem por ítem) producen el mismo contenido para el mismo payload.
 *    Los ids generados se comparan por forma (no por valor).
 * 2. Atomicidad: si un paso falla a mitad, la transacción no deja NADA (ni en la creación ni en la
 *    edición). La secuencia antigua sí deja estado parcial; eso se fija aquí como evidencia del riesgo.
 *
 * El mock store (lib/data/mock-store.ts) no modela grupos ni ítems de plantilla, por eso el puerto
 * de estas pruebas es un almacén en memoria con la misma semántica que las acciones de core.ts.
 * La transacción se emula con snapshot y restauración. Postgres NO se prueba aquí.
 *
 *   npx tsx lib/data/plantillas/guardado-completo.test.ts
 */
import assert from 'node:assert/strict'
import { guardarPlantillaCompleta, type PayloadGuardarPlantilla, type RepoPlantillas, type GrupoGuardar } from './guardado-completo'
import { plantillaActualizarSchema, plantillaCrearSchema, plantillaItemCrearSchema } from '../../validacion/cotizador'
import type { PlantillaActualizarInput, PlantillaCrearInput, PlantillaItemCrearInput } from '../../validacion/cotizador'
import { validarEntrada } from '../../validacion/validar'

// ── Almacén en memoria ─────────────────────────────────────────────────────────

interface FilaPlantilla {
  id: string
  nombre: string
  tipoEspacio: string
  descripcion: string | null
  icono: string | null
  orden: number
  activa: boolean
  jornadasDesarrolloTecnico: string
  jornadasEnsamblajeTaller: string
  jornadasInstalacionObra: string
}
interface FilaGrupo {
  id: string
  plantillaEspacioId: string
  nombre: string
  padreId: string | null
  orden: number
  jornadasDesarrolloTecnico: string
  jornadasEnsamblajeTaller: string
  jornadasInstalacionObra: string
}
interface FilaItem {
  id: string
  plantillaEspacioId: string
  plantillaGrupoId: string | null
  nombrePersonalizado: string
  cantidad: string
  precioUnitario: string
  esReferencial: boolean
  fuenteReferencial: string | null
  grupoReferencial: string | null
  orden: number
}
interface Almacen {
  plantillas: FilaPlantilla[]
  grupos: FilaGrupo[]
  items: FilaItem[]
  contador: number
}

function crearAlmacen(): Almacen {
  return { plantillas: [], grupos: [], items: [], contador: 0 }
}

function nuevoId(a: Almacen, prefijo: string): string {
  a.contador += 1
  return `${prefijo}-${a.contador}`
}

/** Copia profunda del estado (para el snapshot de la transacción y para precargar escenarios). */
function clonar(a: Almacen): Almacen {
  return structuredClone(a)
}

/** Reemplaza el contenido de `a` por el de `copia` (rollback). */
function restaurar(a: Almacen, copia: Almacen): void {
  a.plantillas = copia.plantillas
  a.grupos = copia.grupos
  a.items = copia.items
  a.contador = copia.contador
}

/** Emula db.transaction: si fn lanza, el almacen vuelve al snapshot previo. */
async function enTransaccion<T>(a: Almacen, fn: () => Promise<T>): Promise<T> {
  const copia = clonar(a)
  try {
    return await fn()
  } catch (err) {
    restaurar(a, copia)
    throw err
  }
}

type MetodoPuerto = 'crearPlantilla' | 'actualizarPlantilla' | 'vaciarContenido' | 'insertarGrupo' | 'insertarItem'

/** Falla en la n-ésima llamada (1-based) del método indicado, ANTES de escribir esa fila. */
interface Fallo {
  metodo: MetodoPuerto
  nEsima: number
}

/** Puerto en memoria con la misma semántica que el puerto Drizzle de core.ts. */
function repoMemoria(a: Almacen, fallo?: Fallo): RepoPlantillas {
  const conteos: Partial<Record<MetodoPuerto, number>> = {}
  const comprobar = (metodo: MetodoPuerto) => {
    conteos[metodo] = (conteos[metodo] ?? 0) + 1
    if (fallo && fallo.metodo === metodo && conteos[metodo] === fallo.nEsima) {
      throw new Error(`fallo inyectado en ${metodo} (llamada ${fallo.nEsima})`)
    }
  }
  return {
    async crearPlantilla(d: PlantillaCrearInput) {
      comprobar('crearPlantilla')
      const id = nuevoId(a, 'tpl')
      a.plantillas.push({
        id,
        nombre: d.nombre,
        tipoEspacio: d.tipoEspacio,
        descripcion: d.descripcion ?? null,
        icono: d.icono ?? null,
        orden: d.orden ?? 0,
        activa: d.activa ?? true,
        jornadasDesarrolloTecnico: d.jornadasDesarrolloTecnico ?? '0',
        jornadasEnsamblajeTaller: d.jornadasEnsamblajeTaller ?? '0',
        jornadasInstalacionObra: d.jornadasInstalacionObra ?? '0',
      })
      return id
    },
    async actualizarPlantilla(id: string, patch: PlantillaActualizarInput) {
      comprobar('actualizarPlantilla')
      const fila = a.plantillas.find((p) => p.id === id)
      if (!fila) return null
      for (const [k, v] of Object.entries(patch)) {
        if (v !== undefined) (fila as unknown as Record<string, unknown>)[k] = v
      }
      return id
    },
    async vaciarContenido(plantillaEspacioId: string) {
      comprobar('vaciarContenido')
      a.items = a.items.filter((it) => it.plantillaEspacioId !== plantillaEspacioId)
      a.grupos = a.grupos.filter((g) => g.plantillaEspacioId !== plantillaEspacioId)
    },
    async insertarGrupo(plantillaEspacioId: string, nombre: string, padreId: string | null) {
      comprobar('insertarGrupo')
      const hermanos = a.grupos.filter((g) => g.plantillaEspacioId === plantillaEspacioId && g.padreId === padreId)
      const id = nuevoId(a, 'grp')
      a.grupos.push({
        id,
        plantillaEspacioId,
        nombre,
        padreId,
        orden: hermanos.length,
        jornadasDesarrolloTecnico: '0',
        jornadasEnsamblajeTaller: '0',
        jornadasInstalacionObra: '0',
      })
      return id
    },
    async insertarItem(v: PlantillaItemCrearInput) {
      comprobar('insertarItem')
      a.items.push({
        id: nuevoId(a, 'it'),
        plantillaEspacioId: v.plantillaEspacioId,
        plantillaGrupoId: v.plantillaGrupoId ?? null,
        nombrePersonalizado: v.nombrePersonalizado,
        cantidad: v.cantidad ?? '1',
        precioUnitario: v.precioUnitario ?? '0',
        esReferencial: v.esReferencial ?? false,
        fuenteReferencial: v.fuenteReferencial ?? null,
        grupoReferencial: v.grupoReferencial ?? null,
        orden: v.orden ?? 0,
      })
    },
  }
}

// ── Secuencia antigua del modal (copia fiel de los pasos 1-3 de guardar()) ────────
// Cada paso llama a la misma validación que la acción antigua de core.ts y escribe por el puerto,
// sin transacción: cada paso commitea por su cuenta, como en producción antes del cambio.

function profundidadAntigua(g: GrupoGuardar, grupos: GrupoGuardar[], visitados = new Set<string>()): number {
  if (!g.padreId || visitados.has(g.id)) return 0
  visitados.add(g.id)
  const padre = grupos.find((x) => x.id === g.padreId)
  return padre ? 1 + profundidadAntigua(padre, grupos, visitados) : 0
}

async function secuenciaAntigua(repo: RepoPlantillas, payload: PayloadGuardarPlantilla): Promise<string> {
  let plantillaIdReal: string
  if (payload.id) {
    // actualizarPlantillaEspacioAction
    const patch = validarEntrada(plantillaActualizarSchema, payload.datos)
    const actualizada = await repo.actualizarPlantilla(payload.id, patch)
    if (!actualizada) throw new Error('No se pudo actualizar la plantilla')
    plantillaIdReal = actualizada
    // resetearContenidoPlantillaAction
    await repo.vaciarContenido(plantillaIdReal)
  } else {
    // crearPlantillaEspacioAction
    const creada = await repo.crearPlantilla(validarEntrada(plantillaCrearSchema, payload.datos))
    plantillaIdReal = creada
  }

  const gruposOrdenados = [...payload.grupos].sort((a, b) => profundidadAntigua(a, payload.grupos) - profundidadAntigua(b, payload.grupos))
  const mapaIdGrupo = new Map<string, string>()
  for (const g of gruposOrdenados) {
    const nuevoPadreId = g.padreId ? mapaIdGrupo.get(g.padreId) ?? null : null
    // crearPlantillaGrupoAction (sin validación de nombre, como la original)
    const creado = await repo.insertarGrupo(plantillaIdReal, g.nombre, nuevoPadreId)
    mapaIdGrupo.set(g.id, creado)
  }

  for (const it of payload.items) {
    const grupoRealId = it.grupoId ? mapaIdGrupo.get(it.grupoId) ?? null : null
    // crearPlantillaItemAction
    const validado = validarEntrada(plantillaItemCrearSchema, {
      plantillaEspacioId: plantillaIdReal,
      plantillaGrupoId: grupoRealId,
      nombrePersonalizado: it.nombrePersonalizado,
      cantidad: it.cantidad ?? '1',
      precioUnitario: it.precioUnitario ?? '0',
      esReferencial: it.esReferencial ?? false,
      fuenteReferencial: it.fuenteReferencial ?? null,
      grupoReferencial: it.grupoReferencial ?? null,
      orden: it.orden,
    })
    await repo.insertarItem(validado)
  }
  return plantillaIdReal
}

// ── Canonicalización: compara forma y contenido, no ids ───────────────────────

function canonico(a: Almacen, plantillaId: string) {
  const p = a.plantillas.find((x) => x.id === plantillaId)
  assert.ok(p, 'la plantilla debe existir')
  const grupos = a.grupos.filter((g) => g.plantillaEspacioId === plantillaId)
  const indiceGrupo = new Map(grupos.map((g, i) => [g.id, i]))
  const items = a.items.filter((it) => it.plantillaEspacioId === plantillaId)
  return {
    plantilla: {
      nombre: p.nombre,
      tipoEspacio: p.tipoEspacio,
      descripcion: p.descripcion,
      icono: p.icono,
      orden: p.orden,
      activa: p.activa,
      jornadasDesarrolloTecnico: p.jornadasDesarrolloTecnico,
      jornadasEnsamblajeTaller: p.jornadasEnsamblajeTaller,
      jornadasInstalacionObra: p.jornadasInstalacionObra,
    },
    grupos: grupos.map((g) => ({
      nombre: g.nombre,
      padreIdx: g.padreId ? indiceGrupo.get(g.padreId) ?? 'HUERFANO' : null,
      orden: g.orden,
      jornadasDesarrolloTecnico: g.jornadasDesarrolloTecnico,
      jornadasEnsamblajeTaller: g.jornadasEnsamblajeTaller,
      jornadasInstalacionObra: g.jornadasInstalacionObra,
    })),
    items: items.map((it) => ({
      grupoIdx: it.plantillaGrupoId ? indiceGrupo.get(it.plantillaGrupoId) ?? 'HUERFANO' : null,
      nombrePersonalizado: it.nombrePersonalizado,
      cantidad: it.cantidad,
      precioUnitario: it.precioUnitario,
      esReferencial: it.esReferencial,
      fuenteReferencial: it.fuenteReferencial,
      grupoReferencial: it.grupoReferencial,
      orden: it.orden,
    })),
    totales: { plantillas: a.plantillas.length, grupos: a.grupos.length, items: a.items.length },
  }
}

/** Todos los ids generados son cadenas no vacías y únicos dentro del almacén. */
function assertFormaIds(a: Almacen): void {
  const ids = [...a.plantillas, ...a.grupos, ...a.items].map((f) => f.id)
  for (const id of ids) assert.ok(typeof id === 'string' && id.length > 0, 'id vacío o no textual')
  assert.equal(new Set(ids).size, ids.length, 'ids duplicados')
}

// ── Payloads de escenario ─────────────────────────────────────────────────────

const datosBase = {
  nombre: 'Cocina base',
  tipoEspacio: 'cocina',
  descripcion: 'Cocina integral estándar',
  icono: '🍳',
  orden: 2,
  activa: true,
  jornadasDesarrolloTecnico: '1.5',
  jornadasEnsamblajeTaller: '2',
  jornadasInstalacionObra: '0',
}

/** Grupos con hijo declarado antes que su padre, dos hermanos bajo un padre y un raíz extra. */
const payloadCrear: PayloadGuardarPlantilla = {
  id: null,
  datos: datosBase,
  grupos: [
    { id: 'tmp-h1', nombre: 'Hijo 1', padreId: 'tmp-p' },
    { id: 'tmp-p', nombre: 'Padre', padreId: null },
    { id: 'tmp-r', nombre: 'Raíz extra', padreId: null },
    { id: 'tmp-h2', nombre: 'Hijo 2', padreId: 'tmp-p' },
  ],
  items: [
    { grupoId: 'tmp-h1', nombrePersonalizado: 'Bisagra', cantidad: '2', precioUnitario: '1000', esReferencial: false, fuenteReferencial: null, grupoReferencial: null, orden: 0 },
    { grupoId: null, nombrePersonalizado: 'Obra suelta', cantidad: '1', precioUnitario: '50000', esReferencial: true, fuenteReferencial: 'obra_civil', grupoReferencial: 'Civil', orden: 1 },
    { grupoId: 'tmp-p', nombrePersonalizado: 'Tornillo', cantidad: '10', precioUnitario: '100', esReferencial: false, fuenteReferencial: null, grupoReferencial: null, orden: 2 },
    { grupoId: 'tmp-no-existe', nombrePersonalizado: 'Huérfano', cantidad: '1', precioUnitario: '0', esReferencial: false, fuenteReferencial: 'otro', grupoReferencial: null, orden: 3 },
  ],
}

/** Edición: reemplaza el contenido de la plantilla precargada. */
const payloadEditar = (id: string): PayloadGuardarPlantilla => ({
  id,
  datos: { ...datosBase, nombre: 'Cocina editada', descripcion: null, activa: false },
  grupos: [
    { id: 'grp-real-1', nombre: 'Nuevo grupo', padreId: null },
    { id: 'tmp-nuevo', nombre: 'Subgrupo nuevo', padreId: 'grp-real-1' },
  ],
  items: [
    { grupoId: 'tmp-nuevo', nombrePersonalizado: 'Riel', cantidad: '3', precioUnitario: '2500', esReferencial: false, fuenteReferencial: null, grupoReferencial: null, orden: 0 },
    { grupoId: null, nombrePersonalizado: 'Suelto editado', cantidad: '1', precioUnitario: '1', esReferencial: false, fuenteReferencial: null, grupoReferencial: null, orden: 1 },
  ],
})

/** Ítem inválido (nombre vacío) en la posición 2: falla validación después de escribir grupos. */
const payloadItemInvalido: PayloadGuardarPlantilla = {
  ...payloadCrear,
  items: [
    payloadCrear.items[0],
    { ...payloadCrear.items[1], nombrePersonalizado: '   ' },
  ],
}

/** Almacén con una plantilla ya guardada (contenido previo para escenarios de edición). */
async function almacenConPrecarga(): Promise<{ a: Almacen; id: string }> {
  const a = crearAlmacen()
  const id = await guardarPlantillaCompleta(repoMemoria(a), payloadCrear)
  return { a, id }
}

// ── Pruebas ───────────────────────────────────────────────────────────────────

const casos: Array<[string, () => Promise<void>]> = []
const caso = (nombre: string, fn: () => Promise<void>) => casos.push([nombre, fn])

caso('equivalencia: crear con grupos anidados e ítems produce el mismo contenido que la secuencia antigua', async () => {
  const nuevo = crearAlmacen()
  const antiguo = crearAlmacen()
  const idNuevo = await enTransaccion(nuevo, () => guardarPlantillaCompleta(repoMemoria(nuevo), payloadCrear))
  const idAntiguo = await secuenciaAntigua(repoMemoria(antiguo), payloadCrear)
  assertFormaIds(nuevo)
  assertFormaIds(antiguo)
  assert.deepEqual(canonico(nuevo, idNuevo), canonico(antiguo, idAntiguo))
  // Fijación del resultado esperado (no solo equivalencia entre dos implementaciones).
  const c = canonico(nuevo, idNuevo)
  assert.deepEqual(c.totales, { plantillas: 1, grupos: 4, items: 4 })
  assert.deepEqual(c.grupos.map((g) => [g.nombre, g.padreIdx, g.orden]), [['Padre', null, 0], ['Raíz extra', null, 1], ['Hijo 1', 0, 0], ['Hijo 2', 0, 1]])
  assert.deepEqual(c.items.map((i) => i.grupoIdx), [2, null, 0, null])
})

caso('equivalencia: editar reemplaza el contenido previo igual que la secuencia antigua', async () => {
  const base = await almacenConPrecarga()
  const nuevo = clonar(base.a)
  const antiguo = clonar(base.a)
  const idNuevo = await enTransaccion(nuevo, () => guardarPlantillaCompleta(repoMemoria(nuevo), payloadEditar(base.id)))
  const idAntiguo = await secuenciaAntigua(repoMemoria(antiguo), payloadEditar(base.id))
  assert.equal(idNuevo, base.id)
  assert.equal(idAntiguo, base.id)
  assert.deepEqual(canonico(nuevo, idNuevo), canonico(antiguo, idAntiguo))
  const c = canonico(nuevo, idNuevo)
  assert.equal(c.plantilla.nombre, 'Cocina editada')
  assert.equal(c.plantilla.descripcion, null)
  assert.equal(c.plantilla.activa, false)
  assert.deepEqual(c.totales, { plantillas: 1, grupos: 2, items: 2 })
})

caso('equivalencia: ítem inválido da el mismo mensaje de error en ambos flujos', async () => {
  const nuevo = crearAlmacen()
  const antiguo = crearAlmacen()
  const errNuevo = await enTransaccion(nuevo, () => guardarPlantillaCompleta(repoMemoria(nuevo), payloadItemInvalido)).then(() => null, (e: Error) => e.message)
  const errAntiguo = await secuenciaAntigua(repoMemoria(antiguo), payloadItemInvalido).then(() => null, (e: Error) => e.message)
  assert.ok(errNuevo, 'la acción nueva debe fallar')
  assert.equal(errNuevo, errAntiguo)
  assert.match(errNuevo, /^Entrada inválida: nombrePersonalizado — /)
})

caso('atomicidad: crear, fallo en el 2.º ítem (paso 3 de 4) no deja plantilla, grupos ni ítems', async () => {
  const a = crearAlmacen()
  const antes = clonar(a)
  await assert.rejects(
    enTransaccion(a, () => guardarPlantillaCompleta(repoMemoria(a, { metodo: 'insertarItem', nEsima: 2 }), payloadCrear)),
    /fallo inyectado en insertarItem/,
  )
  assert.deepEqual(a, antes)
  assert.equal(a.plantillas.length, 0)
  assert.equal(a.grupos.length, 0)
  assert.equal(a.items.length, 0)
})

caso('atomicidad: editar con fallo en el paso 3 conserva el contenido previo intacto', async () => {
  const base = await almacenConPrecarga()
  const antes = clonar(base.a)
  const antesCanon = canonico(base.a, base.id)
  await assert.rejects(
    enTransaccion(base.a, () => guardarPlantillaCompleta(repoMemoria(base.a, { metodo: 'insertarItem', nEsima: 1 }), payloadEditar(base.id))),
    /fallo inyectado en insertarItem/,
  )
  assert.deepEqual(base.a, antes)
  assert.deepEqual(canonico(base.a, base.id), antesCanon)
})

caso('atomicidad: fallo en el primer grupo tras vaciar el contenido en edición hace rollback del vaciado', async () => {
  const base = await almacenConPrecarga()
  const antes = clonar(base.a)
  await assert.rejects(
    enTransaccion(base.a, () => guardarPlantillaCompleta(repoMemoria(base.a, { metodo: 'insertarGrupo', nEsima: 1 }), payloadEditar(base.id))),
    /fallo inyectado en insertarGrupo/,
  )
  assert.deepEqual(base.a, antes)
})

caso('riesgo documentado: la secuencia antigua SÍ deja estado parcial con el mismo fallo', async () => {
  const a = crearAlmacen()
  await assert.rejects(
    secuenciaAntigua(repoMemoria(a, { metodo: 'insertarItem', nEsima: 2 }), payloadCrear),
    /fallo inyectado en insertarItem/,
  )
  // Queda plantilla, grupos y el primer ítem: el estado parcial que motivó el cambio.
  assert.equal(a.plantillas.length, 1)
  assert.equal(a.grupos.length, 4)
  assert.equal(a.items.length, 1)
})

let fallidas = 0
;(async () => {
  for (const [nombre, fn] of casos) {
    try {
      await fn()
      console.log(`ok - ${nombre}`)
    } catch (err) {
      fallidas += 1
      console.error(`FALLO - ${nombre}:`, err)
    }
  }
  const pasaron = casos.length - fallidas
  console.log(`${pasaron}/${casos.length} pruebas pasaron`)
  if (fallidas > 0) process.exitCode = 1
})()
