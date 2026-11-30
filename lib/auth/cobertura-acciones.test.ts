// Cobertura del protocolo: ninguna función exportada de lib/data/actions/*.ts puede quedar sin
// protegerAccion, y ninguna puede existir sin estar clasificada en lib/auth/inventario-acciones.json.
// Así una acción nueva no entra al sistema sin decisión explícita de permiso o de acceso público.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { esAccionProtegida } from './accion'
import { PERMISOS } from './permisos'
import inventarioJson from './inventario-acciones.json'

type Entrada = {
  archivo: string
  nombre: string
  clasificacion: 'protegida' | 'publica' | 'pendiente_decision'
  permiso?: string
  motivo?: string
  /** Obligatoria en las públicas (DT-10): qué datos expone la acción y si hay hallazgos. */
  revision_datos?: string
}
const inventario = inventarioJson as Entrada[]

const DIR_ACCIONES = path.join(__dirname, '../data/actions')
// mappers.ts exporta helpers síncronos (num, numOrNull, sanitizarCamposPersonalizados): no son acciones.
const EXCLUIDOS = new Set(['mappers.ts'])

export type Declaracion = { nombre: string; permiso?: string; publica?: true; motivo?: string; cliente?: true }

/**
 * Lee las declaraciones `protegerAccion({ ... }, ...)` de un archivo fuente. Pura: recibe el texto.
 * Cada `export const X = protegerAccion(...)` produce una declaración con su regla.
 */
export function leerDeclaraciones(texto: string): Declaracion[] {
  const salida: Declaracion[] = []
  const re = /export const (\w+)\s*=\s*protegerAccion\(\s*(\{[^}]*\})/g
  let m: RegExpExecArray | null
  while ((m = re.exec(texto)) !== null) {
    const [, nombre, regla] = m
    const permiso = /permiso:\s*['"]([^'"]+)['"]/.exec(regla)?.[1]
    const publica = /publica:\s*true/.test(regla) ? (true as const) : undefined
    const motivo = /motivo:\s*['"]([^'"]*)['"]/.exec(regla)?.[1]
    const cliente = /cliente:\s*true/.test(regla) ? (true as const) : undefined
    salida.push({ nombre, permiso, publica, motivo, cliente })
  }
  return salida
}

/**
 * Revisa las declaraciones contra la matriz de permisos. Devuelve la lista de problemas (vacía = ok):
 * - un permiso declarado que no existe en permisos.ts;
 * - una acción pública sin motivo escrito (no vacío).
 */
export function revisarDeclaraciones(declaraciones: Declaracion[], permisosValidos: readonly string[]): string[] {
  const problemas: string[] = []
  for (const d of declaraciones) {
    if (d.permiso !== undefined && !permisosValidos.includes(d.permiso)) {
      problemas.push(`${d.nombre}: permiso "${d.permiso}" no existe en lib/auth/permisos.ts`)
    }
    if (d.publica && (!d.motivo || d.motivo.trim() === '')) {
      problemas.push(`${d.nombre}: acción pública sin motivo escrito`)
    }
  }
  return problemas
}

/**
 * DT-10: una acción pública debe estar en el inventario con motivo y revisión de datos expuestos.
 * Falla si el código declara `publica: true` sin entrada en el inventario (o con otra clasificación),
 * si el inventario marca como pública algo que el código no declara, o si falta motivo/revisión.
 */
export function revisarPublicasContraInventario(declaraciones: Declaracion[], inventario: Entrada[], archivo: string): string[] {
  const problemas: string[] = []
  const declaradasPublicas = new Set(declaraciones.filter((d) => d.publica).map((d) => d.nombre))
  for (const nombre of declaradasPublicas) {
    const e = inventario.find((x) => x.archivo === archivo && x.nombre === nombre)
    if (!e || e.clasificacion !== 'publica') {
      problemas.push(`${nombre}: acción pública sin entrada "publica" en el inventario (agregar con motivo y revision_datos)`)
    }
  }
  for (const e of inventario) {
    if (e.archivo !== archivo || e.clasificacion !== 'publica') continue
    if (!declaradasPublicas.has(e.nombre)) {
      problemas.push(`${e.nombre}: el inventario la marca pública pero el código no declara publica: true`)
    }
    if (!e.motivo || e.motivo.trim() === '') problemas.push(`${e.nombre}: pública sin motivo en el inventario`)
    if (!e.revision_datos || e.revision_datos.trim().length < 20) {
      problemas.push(`${e.nombre}: pública sin nota de revisión de datos expuestos (revision_datos)`)
    }
  }
  return problemas
}

/** Autoprueba de la revisión: un permiso inventado y una pública sin motivo DEBEN marcarse. */
function autoprueba(): void {
  const falsos = leerDeclaraciones(
    `export const a = protegerAccion({ permiso: 'inventado:escribir' }, async function a() {})\n` +
      `export const b = protegerAccion({ publica: true, motivo: '' }, async function b() {})\n` +
      `export const c = protegerAccion({ permiso: 'proyectos:leer' }, async function c() {})\n` +
      `export const d = protegerAccion({ cliente: true }, async function d() {})`,
  )
  const problemas = revisarDeclaraciones(falsos, PERMISOS)
  assert.equal(problemas.length, 2, `la autoprueba debe marcar exactamente 2 problemas, marcó: ${problemas.join(' | ')}`)
  assert.ok(problemas.some((p) => p.includes('inventado:escribir')), 'marca el permiso inexistente')
  assert.ok(problemas.some((p) => p.includes('sin motivo')), 'marca la pública sin motivo')

  // DT-10: una pública nueva sin entrada en el inventario DEBE fallar; con entrada completa, pasa.
  const nueva = leerDeclaraciones(`export const nuevaPublica = protegerAccion({ publica: true, motivo: 'Dato nuevo.' }, async function nuevaPublica() {})`)
  const sinEntrada = revisarPublicasContraInventario(nueva, [], 'lib/data/actions/x.ts')
  assert.equal(sinEntrada.length, 1, 'una pública sin entrada en el inventario debe fallar')
  const conEntrada: Entrada[] = [{
    archivo: 'lib/data/actions/x.ts', nombre: 'nuevaPublica', clasificacion: 'publica', motivo: 'Dato nuevo.',
    revision_datos: 'Devuelve un texto fijo. Sin datos internos.',
  }]
  assert.deepEqual(revisarPublicasContraInventario(nueva, conEntrada, 'lib/data/actions/x.ts'), [], 'con entrada completa pasa')
  const sinRevision: Entrada[] = [{ ...conEntrada[0], revision_datos: undefined }]
  assert.equal(revisarPublicasContraInventario(nueva, sinRevision, 'lib/data/actions/x.ts').length, 1, 'sin revisión de datos debe fallar')
}

async function run(): Promise<void> {
  autoprueba()

  const problemasDeclaracion: string[] = []
  const archivosFuente = fs.readdirSync(DIR_ACCIONES).filter((f) => f.endsWith('.ts') && !EXCLUIDOS.has(f)).sort()
  for (const archivo of archivosFuente) {
    const texto = fs.readFileSync(path.join(DIR_ACCIONES, archivo), 'utf8')
    for (const p of revisarDeclaraciones(leerDeclaraciones(texto), PERMISOS)) {
      problemasDeclaracion.push(`lib/data/actions/${archivo}: ${p}`)
    }
    // El inventario es el registro de decisiones: su permiso debe coincidir con el declarado en el código.
    for (const d of leerDeclaraciones(texto)) {
      const entrada = inventario.find((e) => e.archivo === `lib/data/actions/${archivo}` && e.nombre === d.nombre)
      if (d.permiso && entrada && entrada.permiso !== d.permiso) {
        problemasDeclaracion.push(`lib/data/actions/${archivo}: ${d.nombre}: inventario dice "${entrada.permiso}" y el código "${d.permiso}"`)
      }
    }
  }
  for (const archivo of archivosFuente) {
    const texto = fs.readFileSync(path.join(DIR_ACCIONES, archivo), 'utf8')
    for (const p of revisarPublicasContraInventario(leerDeclaraciones(texto), inventario, `lib/data/actions/${archivo}`)) {
      problemasDeclaracion.push(`lib/data/actions/${archivo}: ${p}`)
    }
  }
  if (problemasDeclaracion.length > 0) {
    console.error(`cobertura-acciones.test.ts: ${problemasDeclaracion.length} problema(s) de declaración`)
    for (const p of problemasDeclaracion) console.error(`  - ${p}`)
    process.exitCode = 1
    return
  }

  const archivos = fs
    .readdirSync(DIR_ACCIONES)
    .filter((f) => f.endsWith('.ts') && !EXCLUIDOS.has(f))
    .sort()

  const fallos: string[] = []
  const vistas = new Set<string>()
  let protegidas = 0

  for (const archivo of archivos) {
    const modulo = (await import(path.join(DIR_ACCIONES, archivo))) as Record<string, unknown>
    for (const [nombre, valor] of Object.entries(modulo)) {
      if (typeof valor !== 'function') continue
      const clave = `lib/data/actions/${archivo}#${nombre}`
      vistas.add(clave)
      const entrada = inventario.find((e) => e.archivo === `lib/data/actions/${archivo}` && e.nombre === nombre)

      if (!entrada) {
        fallos.push(`${clave}: exportada sin clasificar (agregar al inventario y pasar por protegerAccion)`)
        continue
      }
      if (entrada.clasificacion === 'pendiente_decision') {
        // Conocida y documentada en el inventario; no se exige marca hasta que el Supervisor decida.
        continue
      }
      if (!esAccionProtegida(valor)) {
        fallos.push(`${clave}: sin protegerAccion (clasificación "${entrada.clasificacion}")`)
      } else {
        protegidas++
      }
    }
  }

  for (const e of inventario) {
    const clave = `${e.archivo}#${e.nombre}`
    if (!vistas.has(clave)) {
      fallos.push(`${clave}: está en el inventario pero no se exporta (inventario desactualizado)`)
    }
  }

  if (fallos.length > 0) {
    console.error(`cobertura-acciones.test.ts: ${fallos.length} problema(s)`)
    for (const f of fallos) console.error(`  - ${f}`)
    process.exitCode = 1
    return
  }
  const pendientes = inventario.filter((e) => e.clasificacion === 'pendiente_decision').length
  assert.ok(protegidas > 0, 'no se encontró ninguna acción protegida: la prueba no verifica nada')
  console.log(`cobertura-acciones.test.ts: ok. ${protegidas} acciones marcadas, ${pendientes} pendientes de decisión (documentadas).`)
}

void run()
