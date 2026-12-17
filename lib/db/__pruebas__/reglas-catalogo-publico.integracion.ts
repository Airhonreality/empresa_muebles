// Reglas del catálogo, la tienda, el portafolio, los testimonios, los documentos de proyecto y el portal del cliente
// que cubría el mock-store antes del lote 5.8 (ver tests/regresion/restauracion-reglas.md). Se ejercitan las
// Server Actions reales (core.ts, f7-tienda.ts, portafolio.ts, public.ts) contra una base efímera de Postgres.
// Correr: npm run test:integracion (lo orquesta scripts/test-integracion.ts).
import assert from 'node:assert/strict'
import postgres from 'postgres'
import { crearBaseEfimera, verificarUrlSegura } from './base-efimera'
import { SEMBRADO, sembrar } from './m2-datos'
import { prepararAcciones, type AccionesPrueba } from './acciones-prueba'
import { MENSAJE_PUBLICAR_SIN_PRECIO_O_IMAGEN } from '@/lib/validacion/productos-reglas'

let pasadas = 0
async function caso(nombre: string, fn: () => Promise<void>): Promise<void> {
  await fn()
  pasadas++
  console.log(`ok   ${nombre}`)
}

async function main() {
  const base = await crearBaseEfimera('reglascatalogo')
  const raw = postgres(verificarUrlSegura(base.url), { prepare: false, max: 1 })
  let acciones: AccionesPrueba | null = null
  try {
    await sembrar(raw)
    // Sesión de cliente del portal: la del cliente Garcia (dueño del proyecto del caso de comunicaciones).
    acciones = await prepararAcciones(base.url, { clienteId: SEMBRADO.clienteGarcia })
    const { core, f3, f7, publico } = acciones
    // Portafolio y testimonios viven en lib/data/actions/portafolio.ts (importado después de preparar el entorno).
    const portafolio = await import("../../data/actions/portafolio")

    // Alta de producto que debe ocurrir (las reglas de precio/publicación de la prueba no aplican aquí).
    const productoBase = async (descripcion: string, extra: Record<string, unknown> = {}) => {
      const p = await core.crearProductoCatalogoAction({ descripcion, unidadMedida: 'ud', precioPublico: '100', ...extra })
      assert.ok(p, `el producto "${descripcion}" se crea`)
      return p
    }

    // ── Catálogo de productos (R3, R5 t-139, SKU t-165) ──
    await caso('precio directo mayor que el precio público se rechaza (R3)', async () => {
      assert.equal(await core.crearProductoCatalogoAction({ descripcion: 'Precio mal', unidadMedida: 'ud', precioDirecto: '100', precioPublico: '50' }), null)
      const ok = await core.crearProductoCatalogoAction({ descripcion: 'Precio bien', unidadMedida: 'ud', precioDirecto: '50', precioPublico: '100' })
      assert.ok(ok)
      assert.equal(ok.anulado, false)
    })

    await caso('dos productos con la misma descripción reciben SKUs distintos, ambos autogenerados (t-165)', async () => {
      const a = await productoBase('Tablero Roble 18mm', { precioDirecto: '50' })
      const b = await productoBase('Tablero Roble 18mm', { precioDirecto: '50' })
      assert.match(a.sku, /^TAB-ROB-18M-\d{6}/, 'SKU autogenerado: abreviatura + fecha')
      assert.notEqual(a.sku, b.sku, 'dos productos iguales no comparten SKU')
    })

    await caso('el SKU no cambia al editar la descripción del producto (t-165)', async () => {
      const p = await productoBase('Sin imagen')
      const sku = p.sku
      await core.actualizarProductoCatalogoAction(p.id, { descripcion: 'Renombrado y publicado' })
      const [fila] = await raw<{ sku: string; descripcion: string }[]>`SELECT sku, descripcion FROM productos_catalogo WHERE id = ${p.id}`
      assert.equal(fila.sku, sku)
      assert.equal(fila.descripcion, 'Renombrado y publicado')
    })

    await caso('publicar en la web exige precio público y al menos una imagen o galería (R5, t-139)', async () => {
      const sinImagen = await productoBase('Sin imagen para publicar')
      await assert.rejects(
        core.actualizarProductoCatalogoAction(sinImagen.id, { publicadoWeb: true }),
        { message: MENSAJE_PUBLICAR_SIN_PRECIO_O_IMAGEN },
        'sin imagen no se publica, y el servidor dice por qué (error, no null mudo)',
      )
      const [sigueSinPublicar] = await raw<{ publicado_web: boolean }[]>`SELECT publicado_web FROM productos_catalogo WHERE id = ${sinImagen.id}`
      assert.equal(sigueSinPublicar.publicado_web, false, 'el rechazo no deja una escritura parcial')
      await assert.rejects(
        core.crearProductoCatalogoAction({ descripcion: 'Publicar sin imagen', unidadMedida: 'ud', precioPublico: '100', publicadoWeb: true }),
        { message: MENSAJE_PUBLICAR_SIN_PRECIO_O_IMAGEN },
        'el alta también exige imagen para publicar',
      )
      const conGaleria = await productoBase('Con galería', { galeriaImagenesUrl: ['https://r2.prueba/catalogo/g1.jpg'] })
      const publicado = await core.actualizarProductoCatalogoAction(conGaleria.id, { publicadoWeb: true })
      assert.equal(publicado?.publicadoWeb, true, 'con galería y sin imagen principal sí se publica')
    })

    await caso('eliminar un producto del catálogo lo marca como anulado y no borra la fila', async () => {
      const p = await productoBase('Para anular')
      assert.equal(await core.eliminarProductoCatalogoAction(p.id), true)
      const [fila] = await raw<{ anulado: boolean }[]>`SELECT anulado FROM productos_catalogo WHERE id = ${p.id}`
      assert.equal(fila.anulado, true)
    })

    await caso('la ficha técnica solo guarda URLs de R2; una URL externa se descarta (ley R2)', async () => {
      const r2 = 'https://pub-ce098e41ccfb4f699b43c40e3e668d44.r2.dev/catalogo/ficha-prueba.pdf'
      const p = await productoBase('Con ficha', { fichaTecnicaUrls: ['https://ejemplo.com/ficha.pdf', r2] })
      assert.deepEqual(p.fichaTecnicaUrls, [r2])
    })

    // ── Acabados: no se elimina lo que está en uso (FK) ──
    await caso('un acabado en uso en un espacio no se puede eliminar; uno libre sí', async () => {
      const [enUso, libre] = await raw<{ id: string }[]>`INSERT INTO catalogo_acabados (nombre) VALUES ('Nogal en uso'), ('Sin usar') RETURNING id`
      const proyecto = await core.crearProyectoAction({ nombreProyecto: 'Acabado en uso', clienteId: SEMBRADO.clienteGarcia })
      const espacio = await core.crearEspacioAction({ proyectoId: proyecto.id, nombreEspacio: 'Cocina' })
      await core.reemplazarAcabadosEspacioAction(espacio.id, [{ acabadoId: enUso.id, descripcionUso: 'Mesón' }])
      assert.equal(await f7.eliminarCatalogoAcabadoAction(enUso.id), false, 'no se borra un acabado referenciado')
      assert.equal(await f7.eliminarCatalogoAcabadoAction(libre.id), true)
    })

    // ── Tienda pública: solo productos visibles ──
    await caso('la tienda pública lista solo los productos con visibleEnTienda=true (R1)', async () => {
      const oculto = await raw<{ id: string }[]>`INSERT INTO productos_tienda (catalogo_id, categoria, valor_tienda, visible_en_tienda)
        VALUES (${SEMBRADO.productoTablero}, 'Cocinas', 300000, false) RETURNING id`
      const visible = await raw<{ id: string }[]>`INSERT INTO productos_tienda (catalogo_id, categoria, valor_tienda, visible_en_tienda)
        VALUES (${SEMBRADO.productoTablero}, 'Comedores', 300000, true) RETURNING id`
      const ids = (await publico.listarProductosTiendaVisiblesAction()).map((p) => p.id)
      assert.ok(ids.includes(visible[0].id))
      assert.ok(!ids.includes(oculto[0].id))
    })

    // ── Portafolio público (t-144, orden y publicación) ──
    await caso('el slug del portafolio lo genera el servidor; solo aparece publicado y se busca por slug', async () => {
      const entrada = await core.crearProyectoAction({ nombreProyecto: 'Portafolio proyecto', clienteId: SEMBRADO.clienteGarcia })
      const item = await portafolio.crearPortafolioAction({ titulo: 'Biblioteca Vargas', categoriaEspacio: 'Estudios', proyectoId: entrada.id, barrio: 'Chapinero' })
      assert.ok(item.slug && item.slug.length > 0, 'el servidor asigna el slug')
      assert.equal((await publico.listarPortafolioPublicadosAction()).some((p) => p.id === item.id), false, 'no publicado por defecto')
      await portafolio.publicarPortafolioAction(item.id)
      assert.equal((await publico.listarPortafolioPublicadosAction()).some((p) => p.id === item.id), true)
      assert.equal((await portafolio.obtenerPortafolioPorSlugAction(item.slug))?.id, item.id)
      await portafolio.despublicarPortafolioAction(item.id)
      assert.equal(await portafolio.obtenerPortafolioPorSlugAction(item.slug), null, 'despublicado no se expone por slug')
    })

    await caso('el portafolio publicado ordena primero los destacados y luego por orden', async () => {
      const a = await portafolio.crearPortafolioAction({ titulo: 'Proyecto orden A', categoriaEspacio: 'Cocinas', orden: 1 })
      const b = await portafolio.crearPortafolioAction({ titulo: 'Proyecto destacado B', categoriaEspacio: 'Cocinas', orden: 9 })
      await portafolio.publicarPortafolioAction(a.id)
      await portafolio.publicarPortafolioAction(b.id)
      await raw`UPDATE portafolio SET destacado = true WHERE id = ${b.id}`
      const ids = (await publico.listarPortafolioPublicadosAction()).map((p) => p.id)
      assert.ok(ids.indexOf(b.id) < ids.indexOf(a.id), 'el destacado va antes aunque tenga mayor orden')
    })

    // ── Testimonios públicos ──
    await caso('un testimonio solo se expone al publicarlo; al despublicarlo desaparece', async () => {
      const t = await portafolio.crearTestimonioAction({ contenido: 'Borrador interno', nombreAutor: 'Anónimo', rating: 5, fuente: 'GBP' })
      assert.equal(t.nombreAutor, 'Anónimo')
      assert.equal((await publico.listarTestimoniosPublicadosAction()).some((x) => x.id === t.id), false, 'no publicado por defecto')
      const publicado = await portafolio.publicarTestimonioAction(t.id)
      assert.equal(publicado?.publicado, true)
      assert.equal(publicado?.aprobado, true)
      assert.equal((await publico.listarTestimoniosPublicadosAction()).some((x) => x.id === t.id), true)
      await portafolio.despublicarTestimonioAction(t.id)
      assert.equal((await publico.listarTestimoniosPublicadosAction()).some((x) => x.id === t.id), false)
    })

    // ── Documentos de proyecto (R2 alojador) ──
    await caso('un documento alojado en R2 sin imágenes se rechaza; alojado en Drive con imagen se crea y se puede eliminar', async () => {
      const antes = await raw<{ n: number }[]>`SELECT count(*)::int AS n FROM documentos_proyecto WHERE proyecto_id = ${SEMBRADO.proyecto}`
      assert.equal(await f7.crearDocumentoProyectoAction({ proyectoId: SEMBRADO.proyecto, etapa: 'produccion', alojador: 'r2', imagenes: [], nombre: 'Sin url' }), null)
      const drive = await f7.crearDocumentoProyectoAction({
        proyectoId: SEMBRADO.proyecto, etapa: 'cotizacion', alojador: 'drive_veta_erp',
        imagenes: [{ url: 'https://drive.google.com/prueba/render' }] as never, nombre: 'Render',
      })
      assert.equal(drive?.alojador, 'drive_veta_erp')
      assert.equal(await f7.eliminarDocumentoProyectoAction(drive!.id), true)
      const despues = await raw<{ n: number }[]>`SELECT count(*)::int AS n FROM documentos_proyecto WHERE proyecto_id = ${SEMBRADO.proyecto}`
      assert.equal(despues[0].n, antes[0].n)
    })

    // ── Portal del cliente: comunicaciones visibles (R4) ──
    await caso('el portal del cliente solo muestra las comunicaciones marcadas como visibles al cliente (R4)', async () => {
      const proyecto = await core.crearProyectoAction({ nombreProyecto: 'Portal cliente', clienteId: SEMBRADO.clienteGarcia })
      const check = await f3.crearCheckAction(proyecto.id, { ratioInsumos: 0.97, ratioPagos: 0.98, ratioProduccion: 0.98 })
      await f3.confirmarCheckAction(check.id, { desenlaceFinal: 'todo_bien' })
      const visible = await f3.crearComunicacionAction(proyecto.id, { contenido: 'Visible para el cliente', visibleAlCliente: true })
      const interna = await f3.crearComunicacionAction(proyecto.id, { contenido: 'Solo interna', visibleAlCliente: false })
      assert.ok(visible && interna)
      const detalle = await publico.obtenerProyectoClienteAction(proyecto.id)
      const contenidos = (detalle?.comunicaciones ?? []).map((c) => c.contenido)
      assert.ok(contenidos.includes('Visible para el cliente'))
      assert.ok(!contenidos.includes('Solo interna'), 'la comunicación interna no sale en el portal')
    })

    console.log(`\n${pasadas} reglas de catálogo, tienda, portafolio y portal OK.`)
  } finally {
    await acciones?.cerrar()
    await raw.end()
    await base.destruir()
  }
}

main().catch((e) => {
  console.error('FAIL reglas-catalogo-publico\n', e instanceof Error ? e.message : e)
  process.exit(1)
})
