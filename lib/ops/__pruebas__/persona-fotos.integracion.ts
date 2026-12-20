// Fotos de una persona del equipo por MCP (equipo.persona_crear y equipo.persona_actualizar).
// Destino persona_foto: carpeta de personas (prefijos.ts) y permiso equipo:escribir, el mismo que usa la acción del ERP.
// Las fotos se guardan con fotosInternas, la misma normalización del ERP. El ERP no tiene pantalla de personas:
// esta prueba es la vía real de carga.
// Recorrido (HTTP real contra el manejador MCP, base efímera con las migraciones reales):
//   1) alta sin fotos: la base y equipo.persona_consultar devuelven lista vacía.
//   2) alta con dos fotos (alt y pie): la base y la consulta devuelven lo mismo.
//   3) edición: las fotos reemplazan; [] las quita; omitirlas no cambia nada.
//   4) rechazos (31 fotos, repetida, carpeta ajena, subcarpeta, host ajeno): la tabla personas no cambia.
//   5) origen R2 nuevo: la foto del origen configurado y la del histórico se guardan; un host ajeno, no.
// Correr: /tmp/run_totales.sh <archivo>.
import assert from 'node:assert/strict'
import postgres from 'postgres'
import { crearBaseEfimera, verificarUrlSegura } from '../../db/__pruebas__/base-efimera'
import { sembrar } from '../../db/__pruebas__/m2-datos'
import { R2_PUBLIC_DOMAIN } from '../../r2/sanitize'
import { PREFIJO_CATALOGO_PRODUCTO_IMAGEN, PREFIJO_PERSONA_FOTO } from '../../r2/prefijos'
import { abrirArnesMcp, aJson } from './arnes-mcp'

type FotoLeida = { url: string; alt?: string; pie?: string }

const ORIGEN = R2_PUBLIC_DOMAIN
const PERSONA = PREFIJO_PERSONA_FOTO

/** URL de un archivo dentro de una carpeta del bucket. */
const ruta = (origen: string, prefijo: string, nombre: string) => `${origen}/${prefijo.replace(/\/$/, '')}/${nombre}`

async function main() {
  const origenAnterior = process.env.CF_R2_PUBLIC_DOMAIN
  delete process.env.CF_R2_PUBLIC_DOMAIN // origen por defecto en las pruebas 1 a 4
  const base = await crearBaseEfimera('personafotos')
  process.env.DATABASE_URL = verificarUrlSegura(base.url)
  const raw = postgres(base.url, { prepare: false, max: 2 })
  let arnes: Awaited<ReturnType<typeof abrirArnesMcp>> | null = null
  let pruebas = 0
  try {
    await sembrar(raw)
    arnes = await abrirArnesMcp('persona-fotos')
    const { llamar, escribir } = arnes

    /** Lo que quedó guardado en la tabla personas (columna foto_url). */
    async function fotosDe(id: string): Promise<FotoLeida[]> {
      const [f] = await raw`SELECT foto_url FROM personas WHERE id = ${id}`
      assert.ok(f, `la persona ${id} existe`)
      return aJson(f.foto_url) as FotoLeida[]
    }

    /** La persona tal como la ve la IA (equipo.persona_consultar). Leerla también deja procedencia para la edición. */
    async function leidaPorMcp(id: string): Promise<FotoLeida[]> {
      const r = await llamar('equipo', 'persona_consultar', { personaId: id })
      assert.equal(r.ok, true, r.texto)
      return (r.json as { persona: { fotos: FotoLeida[] } }).persona.fotos
    }

    /** Todas las filas de personas tal cual están: un rechazo no escribe nada. */
    async function instantanea(): Promise<string[]> {
      const filas = await raw`SELECT row_to_json(p)::text AS j FROM personas p ORDER BY id`
      return filas.map((f) => f.j as string)
    }

    /** Una escritura que debe rechazarse: la tabla queda igual y el motivo aparece en el texto. */
    async function rechazado(operacion: string, argumentos: Record<string, unknown>, motivo: string): Promise<void> {
      const antes = await instantanea()
      const r = await escribir(operacion, argumentos, 'equipo')
      assert.equal(r.ok, false, `${operacion} debía rechazarse: ${JSON.stringify(argumentos).slice(0, 160)}`)
      assert.ok(r.texto.includes(motivo), `el motivo debe contener "${motivo}", llegó: ${r.texto}`)
      assert.deepEqual(await instantanea(), antes, 'un rechazo no escribió nada')
    }

    // 1) Alta sin fotos.
    const altaA = await escribir('persona_crear', { nombre: 'Persona prueba A' }, 'equipo')
    assert.equal(altaA.ok, true, altaA.texto)
    const idA = altaA.salida.personaId as string
    assert.deepEqual(await fotosDe(idA), [])
    assert.deepEqual(await leidaPorMcp(idA), [])
    pruebas += 1
    console.log('ok   1) alta sin fotos: la base y la consulta devuelven lista vacía')

    // 2) Alta con dos fotos (alt y pie).
    const foto1 = { url: ruta(ORIGEN, PERSONA, '9201-retrato.webp'), alt: 'Retrato de frente', pie: 'Equipo de obra' }
    const foto2 = { url: ruta(ORIGEN, PERSONA, '9202-perfil.webp') }
    const altaB = await escribir('persona_crear', { nombre: 'Persona prueba B', fotos: [foto1, foto2] }, 'equipo')
    assert.equal(altaB.ok, true, altaB.texto)
    const idB = altaB.salida.personaId as string
    assert.deepEqual(await fotosDe(idB), [foto1, foto2])
    assert.deepEqual(await leidaPorMcp(idB), [foto1, foto2])
    pruebas += 1
    console.log('ok   2) alta con dos fotos (alt y pie): la base y la consulta devuelven lo mismo')

    // 3) Edición: las fotos reemplazan; [] las quita; omitirlas no cambia nada.
    const foto3 = { url: ruta(ORIGEN, PERSONA, '9203-nueva.webp'), pie: 'Foto reciente' }
    await leidaPorMcp(idB) // procedencia: la edición exige una lectura reciente de la persona
    const reemplazo = await escribir('persona_actualizar', { personaId: idB, fotos: [foto3] }, 'equipo')
    assert.equal(reemplazo.ok, true, reemplazo.texto)
    assert.deepEqual(await fotosDe(idB), [foto3])
    await leidaPorMcp(idB)
    const sinFotos = await escribir('persona_actualizar', { personaId: idB, telefono: '3000000000' }, 'equipo')
    assert.equal(sinFotos.ok, true, sinFotos.texto)
    assert.deepEqual(await fotosDe(idB), [foto3], 'omitir las fotos no las cambia')
    await leidaPorMcp(idB)
    const vaciada = await escribir('persona_actualizar', { personaId: idB, fotos: [] }, 'equipo')
    assert.equal(vaciada.ok, true, vaciada.texto)
    assert.deepEqual(await fotosDe(idB), [])
    pruebas += 1
    console.log('ok   3) edición: las fotos reemplazan, [] las quita y omitirlas no cambia nada')

    // 4) Rechazos: la tabla personas no cambia en ninguno.
    const muchas = Array.from({ length: 31 }, (_, i) => ({ url: ruta(ORIGEN, PERSONA, `7${i}-foto.webp`) }))
    await rechazado('persona_crear', { nombre: 'Persona prueba C', fotos: muchas }, 'Máximo 30 fotos por campo.')
    await rechazado('persona_crear', { nombre: 'Persona prueba C', fotos: [foto1, foto1] }, 'Una misma foto no puede repetirse en la lista.')
    await rechazado('persona_crear', { nombre: 'Persona prueba C', fotos: [{ url: ruta(ORIGEN, PREFIJO_CATALOGO_PRODUCTO_IMAGEN, '7001-ajena.webp') }] }, 'con el destino de este campo')
    await rechazado('persona_crear', { nombre: 'Persona prueba C', fotos: [{ url: ruta(ORIGEN, PERSONA, 'anidada/7002.webp') }] }, 'con el destino de este campo')
    await rechazado('persona_crear', { nombre: 'Persona prueba C', fotos: [{ url: `https://otro.example/${PERSONA}7003.webp` }] }, 'con el destino de este campo')
    await leidaPorMcp(idB)
    await rechazado('persona_actualizar', { personaId: idB, fotos: [foto1, foto1] }, 'Una misma foto no puede repetirse en la lista.')
    pruebas += 1
    console.log('ok   4) rechazos: 31 fotos, repetida, carpeta ajena, subcarpeta y host ajeno; la tabla no cambia')

    // 5) Origen R2 nuevo: la foto del origen configurado y la del histórico se guardan; un host ajeno, no.
    const ORIGEN_NUEVO = 'https://fotos-personas.test.example'
    process.env.CF_R2_PUBLIC_DOMAIN = ORIGEN_NUEVO
    try {
      const nueva = { url: ruta(ORIGEN_NUEVO, PERSONA, '9301-nueva.webp') }
      const historica = { url: ruta(ORIGEN, PERSONA, '9302-historica.webp') }
      const altaD = await escribir('persona_crear', { nombre: 'Persona prueba D', fotos: [nueva, historica] }, 'equipo')
      assert.equal(altaD.ok, true, altaD.texto)
      assert.deepEqual(await fotosDe(altaD.salida.personaId as string), [nueva, historica])
      await rechazado('persona_crear', { nombre: 'Persona prueba E', fotos: [{ url: `https://otro.example/${PERSONA}9303.webp` }] }, 'con el destino de este campo')
    } finally {
      delete process.env.CF_R2_PUBLIC_DOMAIN
    }
    pruebas += 1
    console.log('ok   5) origen nuevo: la foto del origen configurado y la del histórico se guardan; host ajeno rechazado')

    console.log(`persona-fotos: ${pruebas} pruebas pasaron`)
  } finally {
    if (origenAnterior === undefined) delete process.env.CF_R2_PUBLIC_DOMAIN
    else process.env.CF_R2_PUBLIC_DOMAIN = origenAnterior
    if (arnes) await arnes.cerrar()
    await raw.end({ timeout: 5 })
    await base.destruir()
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
