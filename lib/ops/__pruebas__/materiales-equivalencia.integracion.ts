// Equivalencia del total de materiales (D5): la cifra SQL de las operaciones MCP (cotizacion.buscar y
// cotizacion.consultar, lib/ops/entidades/cotizacion.ts) debe ser igual a la función pura de la ficha
// (lib/dinero/materiales.ts) sobre los mismos datos. Se siembra un proyecto con espacios activos e inactivos e
// ítems normales, anulados y referenciales; un proyecto sin ítems cubre el COALESCE.
// Correr: npm run test:integracion (lo orquesta scripts/test-integracion.ts).
import assert from 'node:assert/strict'
import postgres from 'postgres'
import { drizzle } from 'drizzle-orm/postgres-js'
import { crearBaseEfimera, verificarUrlSegura } from '../../db/__pruebas__/base-efimera'
import { SEMBRADO, sembrar } from '../../db/__pruebas__/m2-datos'
import * as schema from '../../db/schema'
import { subtotalMaterialesDeEspacios, type EspacioMaterial } from '../../dinero/materiales'

const CODIGO_CON_MATERIALES = 'COT-2026-12-17-EQ1'
const CODIGO_SIN_ITEMS = 'COT-2026-12-17-EQ2'
const ETIQUETA = 'Subtotal materiales (sin mano de obra)'

async function main() {
  const base = await crearBaseEfimera('materialesequiv')
  const url = verificarUrlSegura(base.url)
  const raw = postgres(url, { prepare: false, max: 1 })
  const db = drizzle(postgres(url, { prepare: false, max: 1 }), { schema })
  try {
    await sembrar(raw)

    const proyectoConItems = '11111111-0000-4000-8000-0000000000e1'
    const proyectoSinItems = '11111111-0000-4000-8000-0000000000e2'
    await raw`INSERT INTO proyectos (id, cliente_id, nombre_proyecto, codigo, estado) VALUES
      (${proyectoConItems}, ${SEMBRADO.clienteGarcia}, 'Equivalencia materiales', ${CODIGO_CON_MATERIALES}, 'cotizado'),
      (${proyectoSinItems}, ${SEMBRADO.clienteGarcia}, 'Sin ítems', ${CODIGO_SIN_ITEMS}, 'cotizado')`

    const espacioA = '22222222-0000-4000-8000-0000000000a1'
    const espacioB = '22222222-0000-4000-8000-0000000000b1'
    const espacioC = '22222222-0000-4000-8000-0000000000c1'
    await raw`INSERT INTO espacio_variantes (id, proyecto_id, nombre_espacio, nombre_variante, activa, orden) VALUES
      (${espacioA}, ${proyectoConItems}, 'A activo', 'Inicial', true, 1),
      (${espacioB}, ${proyectoConItems}, 'A activo', 'Alterna', false, 2),
      (${espacioC}, ${proyectoConItems}, 'C activo', 'Inicial', true, 3)`

    // Espacio A: normal + normal con decimales; anulado y referencial deben quedar fuera.
    // Espacio B (variante inactiva del mismo espacio A): entero fuera. Espacio C: dos normales de 1000.4 -> redondeo al final (352001 total).
    const item = (espacio: string, total: string, anulado = false, referencial = false) => raw`
      INSERT INTO items_variante (variante_id, catalogo_id, cantidad, precio_unitario, total_linea, anulado, es_referencial)
      VALUES (${espacio}, ${SEMBRADO.productoTablero}, 1, ${total}, ${total}, ${anulado}, ${referencial})`
    await item(espacioA, '100000')
    await item(espacioA, '250000.40')
    await item(espacioA, '40000', true, false)
    await item(espacioA, '75000', false, true)
    await item(espacioB, '900000')
    await item(espacioC, '1000.4')
    await item(espacioC, '1000.4')

    // Función pura sobre los mismos datos, leídos con SQL independiente de las operaciones bajo prueba.
    const espacios = await raw<{ id: string; activa: boolean }[]>`
      SELECT id, activa FROM espacio_variantes WHERE proyecto_id = ${proyectoConItems} ORDER BY orden`
    const filas = await raw<{ variante_id: string; total_linea: string; anulado: boolean; es_referencial: boolean }[]>`
      SELECT variante_id, total_linea, anulado, es_referencial FROM items_variante
      WHERE variante_id IN (SELECT id FROM espacio_variantes WHERE proyecto_id = ${proyectoConItems})`
    const materiales: EspacioMaterial[] = espacios.map((e) => ({
      activa: e.activa,
      items: filas
        .filter((f) => f.variante_id === e.id)
        .map((f) => ({ totalLinea: f.total_linea, anulado: f.anulado, esReferencial: f.es_referencial })),
    }))
    const pura = subtotalMaterialesDeEspacios(materiales)
    assert.equal(pura, 352001, 'la regla pura da 352001 con estos datos (100000 + 250000.40 + 2000.80, redondeado)')

    // Operaciones MCP reales. El cliente `db` de lib/db/client.ts se construye al importarse: se apunta a la base efímera.
    process.env.DATABASE_URL = url
    const { cotizacionBuscar, cotizacionConsultar } = await import('../entidades/cotizacion')
    // `ejecutar` no está en el tipo público de Operacion (solo en Lectura/Accion); la forma de la entrada y de la
    // salida es la que declara cada operación, y el contexto es el que usa ejecutar() en lib/ops/ejecutar.ts.
    const buscarOp = cotizacionBuscar as unknown as {
      ejecutar(entrada: { texto?: string }, ctx: unknown): Promise<{ resultados: Array<{ id: string } & Record<string, unknown>> }>
    }
    const consultarOp = cotizacionConsultar as unknown as {
      ejecutar(entrada: { id: string }, ctx: unknown): Promise<{ encontrado: boolean } & Record<string, unknown>>
    }
    const ctx = { ex: db, producir: async () => {}, ahora: () => new Date() }

    const buscar = await buscarOp.ejecutar({ texto: CODIGO_CON_MATERIALES }, ctx)
    const fila = buscar.resultados.find((r) => r.id === proyectoConItems)
    assert.ok(fila, 'cotizacion.buscar encuentra el proyecto sembrado')
    const sqlBuscar = Number(String(fila[ETIQUETA]))
    assert.equal(sqlBuscar, pura, `cotizacion.buscar (SQL) = ${sqlBuscar} debe igualar la función pura = ${pura}`)

    const consultar = await consultarOp.ejecutar({ id: proyectoConItems }, ctx)
    assert.equal(consultar.encontrado, true)
    const sqlConsultar = Number(String(consultar[ETIQUETA]))
    assert.equal(sqlConsultar, pura, `cotizacion.consultar = ${sqlConsultar} debe igualar la función pura = ${pura}`)

    // Proyecto sin ítems: el COALESCE de SQL y la función pura dan 0.
    const buscarVacio = await buscarOp.ejecutar({ texto: CODIGO_SIN_ITEMS }, ctx)
    const filaVacia = buscarVacio.resultados.find((r) => r.id === proyectoSinItems)
    assert.ok(filaVacia, 'el proyecto sin ítems aparece en la búsqueda')
    assert.equal(Number(String(filaVacia[ETIQUETA])), subtotalMaterialesDeEspacios([]))

    console.log(`ok   equivalencia: SQL buscar=${sqlBuscar}, SQL consultar=${sqlConsultar}, pura=${pura}`)
    console.log('ok   proyecto sin ítems: SQL y pura = 0')
  } finally {
    await db.$client.end()
    await raw.end()
    await base.destruir()
  }
}

main().catch((e) => {
  console.error('FAIL materiales-equivalencia\n', e instanceof Error ? e.message : e)
  process.exit(1)
})
