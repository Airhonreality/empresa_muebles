// Prueba de integración H-1 y H-2 (DT-10): las listas públicas de portafolio y testimonios no
// devuelven proyectoId ni clienteId, y el enlace de un testimonio a su obra (slugPortafolio) se
// resuelve en el servidor. Base efímera; datos de prueba marcados con PRUEBA-H1H2.
// Correr: npm run test:integracion (lo orquesta scripts/test-integracion.ts).
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import postgres from 'postgres'
import { crearBaseEfimera, verificarUrlSegura } from './base-efimera'
import { SEMBRADO, sembrar } from './m2-datos'

const PORTAFOLIO_PUBLICADO = 'ffffffff-0000-4000-8000-0000000000a1'
const TESTIMONIO_CON_OBRA = 'ffffffff-0000-4000-8000-0000000000b1'
const TESTIMONIO_SIN_OBRA = 'ffffffff-0000-4000-8000-0000000000b2'

async function main() {
  const base = await crearBaseEfimera('h1h2publico')
  verificarUrlSegura(base.url)
  const raw = postgres(base.url, { prepare: false, max: 1 })
  let cerrarCliente: (() => Promise<void>) | null = null
  try {
    await sembrar(raw)
    await raw`INSERT INTO portafolio (id, proyecto_id, titulo, categoria_espacio, publicado, slug)
      VALUES (${PORTAFOLIO_PUBLICADO}, ${SEMBRADO.proyecto}, 'PRUEBA-H1H2 cocina', 'Cocina', true, 'prueba-h1h2-cocina')`
    // Borrador: no debe salir ni servir para resolver enlaces.
    await raw`INSERT INTO portafolio (proyecto_id, titulo, categoria_espacio, publicado, slug)
      VALUES (${SEMBRADO.proyecto}, 'PRUEBA-H1H2 borrador', 'Cocina', false, 'prueba-h1h2-borrador')`
    await raw`INSERT INTO testimonios (id, contenido, nombre_autor, fuente, publicado, aprobado, curado, cliente_id, proyecto_id)
      VALUES (${TESTIMONIO_CON_OBRA}, 'PRUEBA-H1H2 texto con obra', 'Autor Prueba', 'GBP', true, true, true, ${SEMBRADO.clienteGarcia}, ${SEMBRADO.proyecto})`
    await raw`INSERT INTO testimonios (id, contenido, nombre_autor, fuente, publicado, aprobado, curado, cliente_id, proyecto_id)
      VALUES (${TESTIMONIO_SIN_OBRA}, 'PRUEBA-H1H2 texto sin obra', 'Autor Dos', 'GBP', true, true, true, ${SEMBRADO.clienteLopez}, null)`

    // Las acciones se cargan después de fijar la base (el cliente Postgres se construye al importar).
    process.env.DATA_IMPL = 'drizzle'
    process.env.DATABASE_URL = base.url
    process.env.SESSION_SECRET ??= randomBytes(32).toString('hex')
    const acciones = await import('../../data/actions/public')
    const dbClient = await import('../client')
    cerrarCliente = () => dbClient.client.end()

    // H-1: portafolio sin proyectoId.
    const portafolio = await acciones.listarPortafolioPublicadosAction()
    assert.equal(portafolio.length, 1, 'solo el portafolio publicado')
    assert.equal(portafolio[0].slug, 'prueba-h1h2-cocina')
    assert.ok(!('proyectoId' in portafolio[0]), 'la lista de portafolio no lleva proyectoId')
    assert.ok(!('clienteId' in portafolio[0]), 'la lista de portafolio no lleva clienteId')
    assert.ok(!JSON.stringify(portafolio).includes(SEMBRADO.proyecto), 'el UUID del proyecto no aparece en la respuesta')
    console.log('ok   H-1 portafolio publicado sin proyectoId ni clienteId')

    // H-2: testimonios sin clienteId ni proyectoId; el enlace va como slugPortafolio.
    const testimonios = await acciones.listarTestimoniosPublicadosAction()
    assert.equal(testimonios.length, 2, 'los dos testimonios publicados')
    for (const t of testimonios) {
      assert.ok(!('proyectoId' in t), `testimonio ${t.id} sin proyectoId`)
      assert.ok(!('clienteId' in t), `testimonio ${t.id} sin clienteId`)
    }
    const json = JSON.stringify(testimonios)
    assert.ok(!json.includes(SEMBRADO.clienteGarcia) && !json.includes(SEMBRADO.clienteLopez), 'ningún UUID de cliente en la respuesta')
    assert.ok(!json.includes(SEMBRADO.proyecto), 'ningún UUID de proyecto en la respuesta')
    const conObra = testimonios.find((t) => t.id === TESTIMONIO_CON_OBRA)
    const sinObra = testimonios.find((t) => t.id === TESTIMONIO_SIN_OBRA)
    assert.equal(conObra?.slugPortafolio, 'prueba-h1h2-cocina', 'el enlace resuelve a la obra publicada, no al borrador')
    assert.equal(sinObra?.slugPortafolio, null, 'sin proyecto, el enlace queda null')
    assert.equal(conObra?.nombreAutor, 'Autor Prueba', 'los campos de presentación se conservan')
    console.log('ok   H-2 testimonios sin clienteId ni proyectoId; enlace a obra resuelto en servidor')
  } finally {
    await cerrarCliente?.()
    await raw.end()
    await base.destruir()
  }
}

main().catch((e) => {
  console.error('FAIL h1h2-exposicion-publica\n', e instanceof Error ? e.message : e)
  process.exit(1)
})
