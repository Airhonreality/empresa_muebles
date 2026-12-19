import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, sep } from 'node:path'
import type { SesionEmpleado } from '../auth/session'
import { conPermisosRestringidos } from './__pruebas__/prueba-permisos'
import {
  cargarDocumentosDe,
  consultarProcedimiento,
  documentosPermitidos,
  indiceProcedimientos,
  MAX_CARACTERES_PROCEDIMIENTO,
  parsearDocumento,
  type Documento,
} from './conocimiento'

const AHORA = new Date('2026-11-25T15:00:00.000Z')

/** Lectura de disco solo para estas pruebas (el asistente en producción usa el módulo generado). */
function cargarDesdeDisco(raiz: string): Documento[] {
  const rutas = (readdirSync(raiz, { recursive: true }) as string[]).filter((r) => r.endsWith('.md') && r !== 'INDICE.md')
  return cargarDocumentosDe(rutas.map((ruta) => ({ ruta: ruta.split(sep).join('/'), texto: readFileSync(join(raiz, ruta), 'utf8') })))
}
const RAIZ_REAL = resolve(__dirname, '../../conocimiento/asistente')

function sesionCon(rol: SesionEmpleado['rol']): SesionEmpleado {
  return { usuarioId: 'u-1', personaId: null, nombre: 'Prueba', email: 'p@prueba.test', rol }
}

function encabezado(extra: Record<string, string> = {}): string {
  const campos = { titulo: 'Doc de prueba', dueno: '"area-cotizaciones"', revisado: '2026-11-26', permiso: 'cotizador:leer', ...extra }
  const lineas = Object.entries(campos).map(([k, v]) => `${k}: ${v}`)
  return `---\n${lineas.join('\n')}\n---\n\nCuerpo del documento.\n`
}

function docMemoria(extra: Partial<Documento> = {}): Documento {
  return { ruta: 'cotizaciones/prueba.md', titulo: 'Prueba', dueno: 'area-cotizaciones', revisado: '2026-11-26', permiso: 'cotizador:leer', cuerpo: 'cuerpo', ...extra }
}

const casos: Array<[string, () => Promise<void>]> = [
  ['documento sin encabezado válido no se carga ni aparece en el índice', async () => {
    const raiz = mkdtempSync(join(tmpdir(), 'conocimiento-prueba-'))
    mkdirSync(join(raiz, 'cotizaciones'))
    writeFileSync(join(raiz, 'cotizaciones', 'bueno.md'), encabezado({ titulo: 'Bueno' }))
    writeFileSync(join(raiz, 'cotizaciones', 'sin_encabezado.md'), 'Texto sin encabezado.')
    writeFileSync(join(raiz, 'cotizaciones', 'sin_dueno.md'), encabezado().replace(/dueno: .*\n/, ''))
    writeFileSync(join(raiz, 'cotizaciones', 'permiso_falso.md'), encabezado({ titulo: 'Malo', permiso: 'inventado:x' }))
    writeFileSync(join(raiz, 'cotizaciones', 'fecha_mala.md'), encabezado({ titulo: 'Fecha', revisado: '26/11/2026' }))
    const docs = cargarDesdeDisco(raiz)
    assert.deepEqual(docs.map((d) => d.ruta), ['cotizaciones/bueno.md'])
    const indice = indiceProcedimientos(docs, sesionCon('admin'), AHORA)
    assert.ok(indice.includes('Bueno'))
    assert.ok(!indice.includes('sin_encabezado') && !indice.includes('Malo') && !indice.includes('Fecha'))
  }],
  ['usuario sin permiso no recibe el documento ni en el índice ni por nombre', async () => {
    const docs = [docMemoria({ ruta: 'finanzas/cierre.md', titulo: 'Cierre', permiso: 'finanzas:escribir' })]
    await conPermisosRestringidos('comercial', ['cotizador:leer'], () => {
      assert.equal(indiceProcedimientos(docs, sesionCon('comercial'), AHORA), '')
      assert.match(consultarProcedimiento('cierre', sesionCon('comercial'), docs), /No hay un procedimiento/)
      assert.equal(documentosPermitidos(docs, sesionCon('comercial')).length, 0)
    })
    assert.equal(documentosPermitidos(docs, sesionCon('admin')).length, 1)
    assert.match(indiceProcedimientos(docs, sesionCon('admin'), AHORA), /finanzas\/cierre\.md: Cierre/)
  }],
  ['consultar por ruta o por título devuelve el documento completo', async () => {
    const docs = [docMemoria({ ruta: 'cotizaciones/iva.md', titulo: 'IVA en una cotización', cuerpo: 'El IVA es 19.' })]
    const porRuta = consultarProcedimiento('cotizaciones/iva', sesionCon('admin'), docs)
    assert.ok(porRuta.includes('El IVA es 19.'))
    const porTitulo = consultarProcedimiento('iva en una', sesionCon('admin'), docs)
    assert.ok(porTitulo.includes('El IVA es 19.'))
  }],
  ['procedimiento muy largo se trunca a 12.000 caracteres con aviso', async () => {
    const docs = [docMemoria({ titulo: 'Largo', cuerpo: 'x'.repeat(40000) })]
    const texto = consultarProcedimiento('largo', sesionCon('admin'), docs)
    assert.ok(texto.length <= MAX_CARACTERES_PROCEDIMIENTO)
    assert.ok(texto.includes('RESULTADO TRUNCADO'))
  }],
  ['documento sin revisar en más de 180 días se marca "por revisar"', async () => {
    const docs = [docMemoria({ titulo: 'Viejo', revisado: '2026-01-01' })]
    assert.match(indiceProcedimientos(docs, sesionCon('admin'), AHORA), /\(por revisar\)/)
  }],
  ['los documentos reales son válidos y el INDICE.md lista exactamente esos archivos', async () => {
    const docs = cargarDesdeDisco(RAIZ_REAL)
    const rutasReales = docs.map((d) => d.ruta).sort()
    assert.ok(rutasReales.length >= 2)
    const indice = readFileSync(join(RAIZ_REAL, 'INDICE.md'), 'utf8')
    const enlaces = [...indice.matchAll(/\]\(([^)]+\.md)\)/g)].map((m) => m[1]).sort()
    // Todos los enlaces del índice apuntan a un documento que carga (descuentos.md usa cotizador:escribir).
    assert.deepEqual(enlaces.filter((r) => !rutasReales.includes(r)), [])
    assert.deepEqual(enlaces.filter((r) => rutasReales.includes(r)), rutasReales)
  }],
  ['descuentos.md carga para quien tiene cotizador:escribir y describe el descuento como monto en pesos sin requerir admin', async () => {
    const docs = cargarDesdeDisco(RAIZ_REAL)
    const descuentos = docs.find((d) => d.ruta === 'cotizaciones/descuentos.md')
    assert.ok(descuentos, 'descuentos.md debe cargar')
    assert.equal(descuentos.permiso, 'cotizador:escribir')
    assert.ok(documentosPermitidos(docs, sesionCon('comercial')).some((d) => d.ruta === 'cotizaciones/descuentos.md'))
    assert.ok(documentosPermitidos(docs, sesionCon('admin')).some((d) => d.ruta === 'cotizaciones/descuentos.md'))
    // Visibilidad = matriz única: si el rol pierde cotizador:escribir, el documento deja de cargarse para él.
    await conPermisosRestringidos('taller', ['erp:acceso'], () => {
      assert.ok(!documentosPermitidos(docs, sesionCon('taller')).some((d) => d.ruta === 'cotizaciones/descuentos.md'))
    })
    // Regla 2026-12-19: monto en pesos, no negativo, sin tope por materiales, sin rol admin.
    assert.match(descuentos.cuerpo, /monto en pesos, no negativo, sin tope por materiales/)
    // Ya no está la regla antigua (porcentaje 0-100; reservado a admin). Las negaciones son válidas.
    assert.doesNotMatch(descuentos.cuerpo, /porcentaje de 0 a 100|0 a 100 %|reservado a \*\*rol admin\*\*|no puede ser mayor que el total de materiales/)
  }],
  ['ningún documento de conocimiento contiene patrones de claves de API', async () => {
    // Patrones de claves de proveedor, partidos a propósito para que este archivo no los contenga.
    const patrones = new RegExp([['sk', '-or-'], ['sk', '-ant-'], ['AI', 'za']].map((p) => p.join('')).join('|'))
    const archivos = readdirSync(RAIZ_REAL, { recursive: true }) as string[]
    for (const f of archivos.filter((x) => x.endsWith('.md'))) {
      assert.ok(!patrones.test(readFileSync(join(RAIZ_REAL, f), 'utf8')), `patrón de clave en ${f}`)
    }
  }],
  ['parsearDocumento separa encabezado y cuerpo', async () => {
    const d = parsearDocumento('a.md', encabezado({ titulo: 'Hola' }))
    assert.ok(d)
    assert.equal(d.titulo, 'Hola')
    assert.equal(d.dueno, 'area-cotizaciones')
    assert.equal(d.cuerpo, 'Cuerpo del documento.')
  }],
]

async function principal(): Promise<void> {
  let fallos = 0
  for (const [nombre, fn] of casos) {
    try {
      await fn()
      console.log(`ok - ${nombre}`)
    } catch (err) {
      fallos++
      console.error(`FALLA - ${nombre}\n${(err as Error).stack ?? err}`)
    }
  }
  if (fallos > 0) {
    console.error(`${fallos} caso(s) fallaron`)
    process.exitCode = 1
  }
}

void principal()
