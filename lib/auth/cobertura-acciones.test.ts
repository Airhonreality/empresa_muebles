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

// Raíz del repo (este archivo vive en lib/auth/). Las rutas del inventario son relativas a ella.
const RAIZ = path.join(__dirname, '../..')
// Directorios que contienen Server Actions. app/actions/*.ts son las acciones públicas fuera de
// lib/data/actions (DT-SEC-1); no se escanea recursivamente (app/actions/pdf/ queda fuera).
const DIRECTORIOS_ACCIONES = ['lib/data/actions', 'app/actions'] as const
// mappers.ts exporta helpers síncronos (num, numOrNull, sanitizarCamposPersonalizados): no son acciones.
const EXCLUIDOS = new Set(['mappers.ts'])

/** Archivos de acciones como ruta relativa a la raíz (la misma clave que usa el inventario). */
export function archivosDeAcciones(directorios: readonly string[], raiz: string): string[] {
  return directorios
    .flatMap((dir) =>
      fs
        .readdirSync(path.join(raiz, dir))
        .filter((f) => f.endsWith('.ts') && !EXCLUIDOS.has(f))
        .sort()
        .map((f) => `${dir}/${f}`),
    )
}
const ARCHIVOS_ACCIONES = archivosDeAcciones(DIRECTORIOS_ACCIONES, RAIZ)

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

  // DT-SEC-1: app/actions entra en el escaneo.
  assert.ok(
    archivosDeAcciones(['app/actions'], RAIZ).includes('app/actions/lead-actions.ts'),
    'app/actions/lead-actions.ts debe estar en el escaneo',
  )
  // DT-SEC-1 negativa: una pública NUEVA en app/actions sin entrada en el inventario DEBE fallar.
  const publicaNuevaApp = leerDeclaraciones(
    `export const nuevaPublicaApp = protegerAccion({ publica: true, motivo: 'Formulario nuevo.' }, async function nuevaPublicaApp() {})`,
  )
  const falla = revisarPublicasContraInventario(publicaNuevaApp, [], 'app/actions/nueva.ts')
  assert.equal(falla.length, 1, 'una pública nueva en app/actions sin entrada debe fallar')
  assert.ok(falla[0].includes('sin entrada'), 'el mensaje indica falta de entrada en inventario')
  // Y si la entrada existe pero la clasifica como protegida, también debe fallar.
  const mal: Entrada[] = [{
    archivo: 'app/actions/nueva.ts', nombre: 'nuevaPublicaApp', clasificacion: 'protegida',
    permiso: 'proyectos:leer',
  }]
  assert.ok(revisarPublicasContraInventario(publicaNuevaApp, mal, 'app/actions/nueva.ts').length >= 1,
    'una pública clasificada como protegida en el inventario debe fallar')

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
  for (const rel of ARCHIVOS_ACCIONES) {
    const texto = fs.readFileSync(path.join(RAIZ, rel), 'utf8')
    for (const p of revisarDeclaraciones(leerDeclaraciones(texto), PERMISOS)) {
      problemasDeclaracion.push(`${rel}: ${p}`)
    }
    // El inventario es el registro de decisiones: su permiso debe coincidir con el declarado en el código.
    for (const d of leerDeclaraciones(texto)) {
      const entrada = inventario.find((e) => e.archivo === rel && e.nombre === d.nombre)
      if (d.permiso && entrada && entrada.permiso !== d.permiso) {
        problemasDeclaracion.push(`${rel}: ${d.nombre}: inventario dice "${entrada.permiso}" y el código "${d.permiso}"`)
      }
    }
  }
  for (const rel of ARCHIVOS_ACCIONES) {
    const texto = fs.readFileSync(path.join(RAIZ, rel), 'utf8')
    for (const p of revisarPublicasContraInventario(leerDeclaraciones(texto), inventario, rel)) {
      problemasDeclaracion.push(`${rel}: ${p}`)
    }
  }
  if (problemasDeclaracion.length > 0) {
    console.error(`cobertura-acciones.test.ts: ${problemasDeclaracion.length} problema(s) de declaración`)
    for (const p of problemasDeclaracion) console.error(`  - ${p}`)
    process.exitCode = 1
    return
  }

  const fallos: string[] = []
  const vistas = new Set<string>()
  let protegidas = 0

  for (const rel of ARCHIVOS_ACCIONES) {
    const modulo = (await import(path.join(RAIZ, rel))) as Record<string, unknown>
    for (const [nombre, valor] of Object.entries(modulo)) {
      if (typeof valor !== 'function') continue
      const clave = `${rel}#${nombre}`
      vistas.add(clave)
      const entrada = inventario.find((e) => e.archivo === rel && e.nombre === nombre)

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
