// Prueba de integración N1 / D-N1-1: el total de línea que escriben crearItemAction y actualizarItemAction
// coincide con calcularTotalLinea (cálculo único del cotizador, lib/dinero/calculo.ts) en base efímera.
// Solo cambia el total de filas NUEVAS: una fila ya guardada no se recalcula por esta prueba.
// Correr: npm run test:integracion (lo orquesta scripts/test-integracion.ts).
import assert from 'node:assert/strict'
import postgres from 'postgres'
import { crearBaseEfimera, verificarUrlSegura } from './base-efimera'
import { SEMBRADO, sembrar } from './m2-datos'
import { calcularTotalLinea } from '../../dinero/calculo'

// requireSesionEmpleado lee cookies de Next (no existe fuera de una petición). La prueba fija una sesión de admin
// en el módulo de sesión ANTES de cargar las acciones, que capturan la función al cargarse.
// session.ts exige SESSION_SECRET al cargarse; aquí se usa un valor aleatorio solo en memoria (no es credencial).
// eslint-disable-next-line @typescript-eslint/no-require-imports
process.env.SESSION_SECRET ??= require('node:crypto').randomBytes(32).toString('hex')
const SESION = { usuarioId: SEMBRADO.usuario, personaId: null, nombre: 'Prueba N1', email: 'm2-admin@prueba.test', rol: 'admin' }
// Los exports de session.ts son solo-lectura (getters). Se reemplaza la entrada del caché de CommonJS por una copia
// con requireSesionEmpleado fijo; core.ts se carga después y captura esa copia.
const rutaSesion = require.resolve('../../auth/session')
// eslint-disable-next-line @typescript-eslint/no-require-imports
const sesionReal = require(rutaSesion) as Record<string, unknown>
function fijarSesionAdmin() {
  require.cache[rutaSesion]!.exports = { ...sesionReal, requireSesionEmpleado: async () => SESION }
}

interface Caso {
  etiqueta: string
  cantidad: string
  precio: string
}

// 1 x 1001 es entero (ya coincidía); 1.5 x 1001 y 0.5 x 1001 tienen fracción de medio peso; 0.333 x 3000 da entero.
const CASOS: Caso[] = [
  { etiqueta: 'entero 1 x 1001', cantidad: '1', precio: '1001' },
  { etiqueta: 'fraccion 1.5 x 1001', cantidad: '1.5', precio: '1001' },
  { etiqueta: 'fraccion 0.5 x 1001', cantidad: '0.5', precio: '1001' },
  { etiqueta: 'decimal exacto 0.333 x 3000', cantidad: '0.333', precio: '3000' },
]

async function main() {
  const base = await crearBaseEfimera('n1redondeo')
  verificarUrlSegura(base.url)
  const raw = postgres(base.url, { prepare: false, max: 1 })
  let cliente: { end: () => Promise<void> } | null = null
  const fallos: string[] = []
  try {
    await sembrar(raw)

    // Fila ya guardada antes del cambio (total con fracción). No debe cambiar por las operaciones de esta prueba.
    const [legado] = await raw<{ id: string }[]>`
      INSERT INTO items_variante (variante_id, catalogo_id, cantidad, precio_unitario, total_linea)
      VALUES (${SEMBRADO.espacio}, ${SEMBRADO.productoBisagra}, 1.5, 1001, 1501.5) RETURNING id`

    // Ahora sí se cargan las acciones contra la base efímera.
    process.env.DATABASE_URL = base.url
    fijarSesionAdmin()
    const { crearItemAction, actualizarItemAction } = await import('../../data/actions/core')
    const dbClient = await import('../client')
    cliente = dbClient.client

    console.log('linea base de total_linea (guardado | calcularTotalLinea)')
    for (const caso of CASOS) {
      const creado = await crearItemAction({
        varianteId: SEMBRADO.espacio,
        catalogoId: SEMBRADO.productoTablero,
        cantidad: caso.cantidad,
        precioUnitario: caso.precio,
      })
      const [fila] = await raw<{ total_linea: string }[]>`SELECT total_linea FROM items_variante WHERE id = ${creado.id}`
      const esperado = calcularTotalLinea(caso.cantidad, caso.precio)
      const guardado = Number(fila.total_linea)
      console.log(`  crear  ${caso.etiqueta}: guardado=${fila.total_linea} esperado=${esperado}`)
      if (guardado !== esperado) fallos.push(`crear ${caso.etiqueta}: guardado ${guardado} != ${esperado}`)
    }

    // actualizarItemAction recalcula con cantidad/precio fusionados. Partimos de 1 x 1001 y pasamos a 1.5 x 1001.
    const base1 = await crearItemAction({ varianteId: SEMBRADO.espacio, catalogoId: SEMBRADO.productoTablero, cantidad: '1', precioUnitario: '1001' })
    const actualizado = await actualizarItemAction(base1.id, { cantidad: '1.5' })
    const esperadoAct = calcularTotalLinea('1.5', '1001')
    console.log(`  actualizar 1 x 1001 -> 1.5 x 1001: guardado=${actualizado?.totalLinea} esperado=${esperadoAct}`)
    if (Number(actualizado?.totalLinea) !== esperadoAct) {
      fallos.push(`actualizar 1.5 x 1001: guardado ${actualizado?.totalLinea} != ${esperadoAct}`)
    }

    // Caso 2 x 999.99 de la especificación: el validador de precio exige pesos enteros, así que la acción lo rechaza
    // antes de calcular nada. Se verifica el rechazo (no cambia con esta decisión).
    let rechazo = ''
    try {
      await crearItemAction({ varianteId: SEMBRADO.espacio, catalogoId: SEMBRADO.productoTablero, cantidad: '2', precioUnitario: '999.99' })
    } catch (e) {
      rechazo = e instanceof Error ? e.message.split('\n')[0] : String(e)
    }
    console.log(`  crear  2 x 999.99: ${rechazo ? 'rechazado por validación' : 'ACEPTADO (inesperado)'} ${rechazo ? `(${rechazo.slice(0, 120)})` : ''}`)
    if (!rechazo) fallos.push('crear 2 x 999.99 debía rechazarse por validación de precio entero')

    // Las filas existentes no se tocan: la fila legada conserva su total con fracción.
    const [legadoDespues] = await raw<{ total_linea: string }[]>`SELECT total_linea FROM items_variante WHERE id = ${legado.id}`
    assert.equal(Number(legadoDespues.total_linea), 1501.5, 'la fila ya guardada conserva su total')
    console.log(`  fila legada sin tocar: total_linea=${legadoDespues.total_linea}`)

    assert.deepEqual(fallos, [], `total de línea distinto de calcularTotalLinea:\n  ${fallos.join('\n  ')}`)
    console.log('ok   total de línea de crear y actualizar == calcularTotalLinea; filas existentes sin cambio')
  } finally {
    await cliente?.end()
    await raw.end()
    await base.destruir()
  }
}

main().catch((e) => {
  console.error('FAIL n1-redondeo\n', e instanceof Error ? e.message : e)
  process.exit(1)
})
