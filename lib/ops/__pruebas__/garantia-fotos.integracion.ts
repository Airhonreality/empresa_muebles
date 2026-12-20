// Fotos de un caso de garantía por MCP (garantia.caso_reportar; lectura en garantia.caso_consultar).
// La escritura usa el mismo tope de 5 y la misma carpeta que el slot de garantía (SLOT_GARANTIA_FOTOS, PREFIJO_GARANTIA_FOTO).
// Recorrido (HTTP real contra el manejador MCP, base efímera con las migraciones reales):
//   1) caso sin fotos: la base y la lectura guardan la lista vacía.
//   2) caso con dos fotos: la base guarda url, alt y pie; la lectura devuelve lo mismo.
//   3) rechazos (seis fotos, repetida, carpeta ajena, subcarpeta, host ajeno): la tabla casos_garantia queda igual.
//   4) origen R2 nuevo: la foto del origen configurado y la del histórico se guardan; un host ajeno, no.
// Correr: /tmp/run_totales.sh <archivo>.
import assert from 'node:assert/strict'
import postgres from 'postgres'
import { crearBaseEfimera, verificarUrlSegura } from '../../db/__pruebas__/base-efimera'
import { SEMBRADO, sembrar } from '../../db/__pruebas__/m2-datos'
import { R2_PUBLIC_DOMAIN } from '../../r2/sanitize'
import { PREFIJO_CATALOGO_PRODUCTO_IMAGEN, PREFIJO_GARANTIA_FOTO } from '../../r2/prefijos'
import { abrirArnesMcp, aJson } from './arnes-mcp'

type FotoLeida = { url: string; alt?: string; pie?: string }

const ORIGEN = R2_PUBLIC_DOMAIN
const GARANTIA = PREFIJO_GARANTIA_FOTO // carpeta de las fotos de garantía, tomada de prefijos.ts

/** URL de un archivo dentro de una carpeta del bucket. */
const ruta = (origen: string, prefijo: string, nombre: string) => `${origen}/${prefijo.replace(/\/$/, '')}/${nombre}`

async function main() {
  const origenAnterior = process.env.CF_R2_PUBLIC_DOMAIN
  delete process.env.CF_R2_PUBLIC_DOMAIN // origen por defecto en las pruebas 1 a 3
  const base = await crearBaseEfimera('garantiafotos')
  process.env.DATABASE_URL = verificarUrlSegura(base.url)
  const raw = postgres(base.url, { prepare: false, max: 2 })
  let arnes: Awaited<ReturnType<typeof abrirArnesMcp>> | null = null
  let pruebas = 0
  try {
    await sembrar(raw)
    // La regla de negocio: solo se reporta garantía de un proyecto entregado.
    await raw`UPDATE proyectos SET estado = 'entregado' WHERE id = ${SEMBRADO.proyecto}`
    arnes = await abrirArnesMcp('garantia-fotos')
    const { llamar, escribir } = arnes
    const proyectoId = SEMBRADO.proyecto

    // La procedencia exige que el proyecto venga de una lectura reciente (como en el flujo real).
    const calidad = await llamar('lecturas', 'calidad', { proyectoId })
    assert.equal(calidad.ok, true, calidad.texto)

    /** El caso como lo ve la IA (garantia.caso_consultar). */
    async function casoLeido(id: string): Promise<{ fotos: FotoLeida[] }> {
      const r = await llamar('garantia', 'caso_consultar', { casoId: id })
      assert.equal(r.ok, true, `caso_consultar: ${r.texto}`)
      const caso = (r.json as { caso: { fotos: FotoLeida[] } | null }).caso
      assert.ok(caso, `el caso ${id} aparece en la lectura`)
      return caso
    }

    /** Lo que quedó guardado en la tabla (casos_garantia). */
    async function fotosDelCaso(id: string): Promise<FotoLeida[]> {
      const [f] = await raw`SELECT fotos FROM casos_garantia WHERE id = ${id}`
      assert.ok(f, `la fila del caso ${id} existe`)
      return aJson(f.fotos) as FotoLeida[]
    }

    /** Todas las filas de casos tal cual están: un rechazo no escribe nada. */
    async function instantanea(): Promise<string[]> {
      const filas = await raw`SELECT row_to_json(c)::text AS j FROM casos_garantia c ORDER BY id`
      return filas.map((f) => f.j as string)
    }

    /** Un reporte que debe rechazarse: la tabla queda igual y el motivo, si se indica, aparece en el texto. */
    async function rechazado(fotos: unknown, motivo?: string): Promise<void> {
      const antes = await instantanea()
      const r = await escribir('caso_reportar', { proyectoId, descripcion: 'Caso de prueba de fotos', fotos }, 'garantia')
      assert.equal(r.ok, false, `caso_reportar debía rechazarse: ${JSON.stringify(fotos).slice(0, 160)}`)
      if (motivo) assert.ok(r.texto.includes(motivo), `el motivo debe ser "${motivo}", llegó: ${r.texto}`)
      assert.deepEqual(await instantanea(), antes, 'un rechazo no escribió nada')
    }

    // 1) Caso sin fotos: la base y la lectura guardan la lista vacía.
    const sinFotos = await escribir('caso_reportar', { proyectoId, descripcion: 'Cajón no cierra' }, 'garantia')
    assert.equal(sinFotos.ok, true, sinFotos.texto)
    const idSinFotos = sinFotos.salida.casoId as string
    assert.deepEqual(await fotosDelCaso(idSinFotos), [])
    assert.deepEqual((await casoLeido(idSinFotos)).fotos, [])
    pruebas += 1
    console.log('ok   1) caso sin fotos: la base y la lectura guardan la lista vacía')

    // 2) Caso con dos fotos: la base guarda url, alt y pie; la lectura devuelve lo mismo.
    const principal = { url: ruta(ORIGEN, GARANTIA, '5001-puerta.webp') }
    const detalle = { url: ruta(ORIGEN, GARANTIA, '5002-bisagra.webp'), alt: 'Bisagra floja', pie: 'Lado derecho' }
    const conFotos = await escribir(
      'caso_reportar',
      { proyectoId, descripcion: 'Puerta descuadrada', fotos: [principal, detalle] },
      'garantia',
    )
    assert.equal(conFotos.ok, true, conFotos.texto)
    const idConFotos = conFotos.salida.casoId as string
    assert.deepEqual(await fotosDelCaso(idConFotos), [principal, detalle])
    assert.deepEqual((await casoLeido(idConFotos)).fotos, [principal, detalle])
    pruebas += 1
    console.log('ok   2) caso con dos fotos: la base guarda url, alt y pie; la lectura devuelve lo mismo')

    // 3) Rechazos: la tabla queda igual en cada caso.
    await rechazado(Array.from({ length: 6 }, (_, i) => ({ url: ruta(ORIGEN, GARANTIA, `6${i}-foto.webp`) })), 'Máximo 5 fotos por campo.')
    await rechazado([principal, principal], 'Una misma foto no puede repetirse en la lista.')
    await rechazado([{ url: ruta(ORIGEN, PREFIJO_CATALOGO_PRODUCTO_IMAGEN, '7001-ajena.webp') }], 'con el destino de este campo')
    await rechazado([{ url: ruta(ORIGEN, GARANTIA, 'anidada/7002.webp') }], 'con el destino de este campo')
    await rechazado([{ url: `https://otro.example/${GARANTIA}7003.webp` }], 'con el destino de este campo')
    pruebas += 1
    console.log('ok   3) rechazos: seis fotos, repetida, carpeta ajena, subcarpeta y host ajeno; la tabla no cambia')

    // 4) Origen R2 nuevo: la foto del origen configurado y la del histórico se guardan; un host ajeno, no.
    const ORIGEN_NUEVO = 'https://fotos-garantia.test.example'
    process.env.CF_R2_PUBLIC_DOMAIN = ORIGEN_NUEVO
    try {
      const nueva = { url: ruta(ORIGEN_NUEVO, GARANTIA, '8001-nueva.webp') }
      const historica = { url: ruta(ORIGEN, GARANTIA, '8002-historica.webp') }
      const conOrigen = await escribir(
        'caso_reportar',
        { proyectoId, descripcion: 'Origen nuevo', fotos: [nueva, historica] },
        'garantia',
      )
      assert.equal(conOrigen.ok, true, conOrigen.texto)
      assert.deepEqual(await fotosDelCaso(conOrigen.salida.casoId as string), [nueva, historica], 'la foto del histórico no se pierde')
      await rechazado([{ url: `https://otro.example/${GARANTIA}8003.webp` }], 'con el destino de este campo')
    } finally {
      delete process.env.CF_R2_PUBLIC_DOMAIN
    }
    pruebas += 1
    console.log('ok   4) origen nuevo: la foto del origen configurado y la del histórico se guardan; host ajeno rechazado')

    console.log(`garantia-fotos: ${pruebas} pruebas pasaron`)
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
