// Test de inventario de prefijos R2 (WS-H / R11).
// Ejecutar: DATABASE_URL='postgres://test:test@localhost:5432/no_connect_placeholder' SESSION_SECRET='placeholder-test-secret-de-32-caracteres-min' npx tsx lib/r2/prefijos.test.ts
// No abre conexiones: el placeholder solo satisface la construcción del cliente si algún import lo requiere.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import * as prefijos from './prefijos'
import {
  PREFIJO_COTIZADOR_ESPACIO_FOTOS,
  PREFIJO_COTIZADOR_ESPACIO_DISENIO,
  PREFIJO_COTIZADOR_ESPACIO_REFERENCIA,
  PREFIJO_PORTAFOLIO_FICHA,
  PREFIJO_PORTAFOLIO_RENDERS,
  PREFIJO_CATALOGO_ACABADO_FOTO,
  PREFIJO_COTIZADOR_ARTEFACTO_FOTOS,
  PREFIJO_COTIZADOR_ARTEFACTO_ARCHIVOS,
  PREFIJO_COTIZADOR_ITEM_IMAGEN,
  PREFIJO_CATALOGO_PRODUCTO_IMAGEN,
  PREFIJO_CATALOGO_FICHA_TECNICA,
  PREFIJO_FINANZAS_COMPROBANTES,
  PREFIJO_PORTAFOLIO_POR_DEFECTO,
  PREFIJO_GARANTIA_FOTO,
  PREFIJO_PERSONA_FOTO,
  TODOS_LOS_PREFIJOS_R2,
} from './prefijos'

// Valores HISTORICOS copiados literalmente del codigo original antes de centralizar.
// No cambiar estos valores: cambiarlos mueve/rompe objetos existentes en R2.
const HISTORICO: Record<string, string> = {
  PREFIJO_COTIZADOR_ESPACIO_FOTOS: 'cotizador/espacio',          // FormDetallesEspacio.tsx (r2Prefix)
  PREFIJO_COTIZADOR_ESPACIO_DISENIO: 'cotizador/disenio',        // FormDetallesEspacio.tsx (r2Prefix)
  PREFIJO_COTIZADOR_ESPACIO_REFERENCIA: 'cotizador/referencia',  // FormDetallesEspacio.tsx (r2Prefix)
  PREFIJO_PORTAFOLIO_FICHA: 'portafolio',                        // portafolio/nuevo y proyectos/[id]/portafolio (r2Prefix)
  PREFIJO_PORTAFOLIO_RENDERS: 'renders-conceptuales',            // portafolio/galeria (r2Prefix)
  PREFIJO_CATALOGO_ACABADO_FOTO: 'catalogo/acabados/',           // acabado-picker, acabado-admin-row, catalogo/acabados (r2Prefix)
  // Registrados al migrar los literales del ERP (mismos valores que tenían en cada componente).
  PREFIJO_COTIZADOR_ARTEFACTO_FOTOS: 'cotizador/artefactos',                 // FormArtefacto.tsx, FormArtefactoEdicion.tsx (r2Prefix)
  PREFIJO_COTIZADOR_ARTEFACTO_ARCHIVOS: 'cotizador/artefactos/archivos',     // FormArtefacto.tsx, FormArtefactoEdicion.tsx (r2Prefix)
  PREFIJO_COTIZADOR_ITEM_IMAGEN: 'cotizador/items/',                        // item-editor-modal.tsx (r2Prefix)
  PREFIJO_CATALOGO_PRODUCTO_IMAGEN: 'catalogo/',                            // producto-form-modal.tsx (r2Prefix)
  PREFIJO_CATALOGO_FICHA_TECNICA: 'catalogo/ficha-tecnica/',                // producto-form-modal.tsx (r2Prefix)
  PREFIJO_FINANZAS_COMPROBANTES: 'finanzas/comprobantes',                   // movimiento-financiero-modal.tsx (r2Prefix)
  PREFIJO_GARANTIA_FOTO: 'garantia/fotos/',                                 // garantia.caso_reportar (nuevo; sin objetos previos)
  PREFIJO_PERSONA_FOTO: 'personas/fotos/',                                  // equipo.persona_crear y _actualizar (nuevo; sin objetos previos)
}

let pasadas = 0
function test(nombre: string, fn: () => void): void {
  fn()
  pasadas++
  console.log(`ok - ${nombre}`)
}

const valores: Record<string, string> = {
  PREFIJO_COTIZADOR_ESPACIO_FOTOS,
  PREFIJO_COTIZADOR_ESPACIO_DISENIO,
  PREFIJO_COTIZADOR_ESPACIO_REFERENCIA,
  PREFIJO_PORTAFOLIO_FICHA,
  PREFIJO_PORTAFOLIO_RENDERS,
  PREFIJO_CATALOGO_ACABADO_FOTO,
  PREFIJO_COTIZADOR_ARTEFACTO_FOTOS,
  PREFIJO_COTIZADOR_ARTEFACTO_ARCHIVOS,
  PREFIJO_COTIZADOR_ITEM_IMAGEN,
  PREFIJO_CATALOGO_PRODUCTO_IMAGEN,
  PREFIJO_CATALOGO_FICHA_TECNICA,
  PREFIJO_FINANZAS_COMPROBANTES,
  PREFIJO_GARANTIA_FOTO,
  PREFIJO_PERSONA_FOTO,
}

test('cada constante tiene el valor historico exacto', () => {
  for (const [nombre, esperado] of Object.entries(HISTORICO)) {
    assert.equal(valores[nombre], esperado, `${nombre} debe ser "${esperado}"`)
  }
})

test('el modulo exporta exactamente los prefijos historicos (ninguno nuevo sin registrar)', () => {
  assert.deepEqual(Object.keys(valores).sort(), Object.keys(HISTORICO).sort())
  assert.deepEqual([...TODOS_LOS_PREFIJOS_R2].sort(), Object.values(HISTORICO).sort())
  assert.equal(PREFIJO_PORTAFOLIO_POR_DEFECTO, 'portafolio', 'el default del uploader debe ser el historico "portafolio"')
  const exportados = Object.keys(prefijos).filter((k) => typeof (prefijos as Record<string, unknown>)[k] === 'string')
  assert.deepEqual(exportados.sort(), [...Object.keys(HISTORICO), 'PREFIJO_PORTAFOLIO_POR_DEFECTO'].sort())
})

// Escaneo: ningun literal de prefijo R2 fuera del modulo y de este test.
const RAIZ = path.resolve(__dirname, '..', '..')
const CARPETAS = ['app', 'components', 'lib']
const EXCLUIDOS_ABS = new Set([
  path.join(RAIZ, 'lib', 'r2', 'prefijos.ts'),
  path.join(RAIZ, 'lib', 'r2', 'prefijos.test.ts'),
])
// lib/db declara tablas (ej. pgTable("portafolio")): no son prefijos R2.
const EXCLUIDO_DIR = path.join(RAIZ, 'lib', 'db')

function archivos(dir: string, salida: string[] = []): string[] {
  for (const entrada of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entrada.name === 'node_modules' || entrada.name.startsWith('.')) continue
    const abs = path.join(dir, entrada.name)
    if (entrada.isDirectory()) archivos(abs, salida)
    else if (/\.(ts|tsx)$/.test(entrada.name) && !EXCLUIDOS_ABS.has(abs) && !abs.startsWith(EXCLUIDO_DIR + path.sep)) salida.push(abs)
  }
  return salida
}

// Una linea cuenta como R2 solo si es de subida/almacenamiento: r2Prefix=, prefixParam,
// prefijo, o "prefix" (FormData). Asi no se confunde con claves de query, contextos o
// nombres de tabla que comparten texto (ej. "portafolio").
const CONTEXTO_R2 = /r2Prefix|prefixParam|prefijo|\bprefix\b/i

function escapar(texto: string): string {
  return texto.replace(/[.*+?^${}()|[\]\\/]/g, (c) => '\\' + c)
}

test('no hay literales de prefijo R2 fuera de lib/r2/prefijos.ts', () => {
  const fuentes = CARPETAS.flatMap((c) => archivos(path.join(RAIZ, c)))
  assert.ok(fuentes.length > 100, `el escaneo debe cubrir el repo (archivos: ${fuentes.length})`)
  const hallazgos: string[] = []
  for (const abs of fuentes) {
    const lineas = fs.readFileSync(abs, 'utf8').split('\n')
    lineas.forEach((linea, i) => {
      if (!CONTEXTO_R2.test(linea)) return
      for (const valor of Object.values(HISTORICO)) {
        const literal = new RegExp(`["'\`]${escapar(valor)}["'\`]`)
        if (literal.test(linea)) hallazgos.push(`${path.relative(RAIZ, abs)}:${i + 1} -> "${valor}"`)
      }
    })
  }
  assert.deepEqual(hallazgos, [], `literales de prefijo fuera del modulo:\n${hallazgos.join('\n')}`)
})

console.log(`\n${pasadas} pruebas pasaron`)
