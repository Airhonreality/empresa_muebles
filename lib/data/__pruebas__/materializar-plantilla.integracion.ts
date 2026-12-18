// Prueba de integración de materializarPlantillaAction (corrección A, minimo-3): cada ítem materializado en
// items_variante lleva total_linea calculado (nunca NULL), y el resumen ERP (calcularResumenCostos) y el de la
// propuesta pública (sumarMaterialesContractuales) suman esos materiales. Antes, total_linea se guardaba en null y
// aNumero(null) = 0, así que los materiales desaparecían del resumen.
// Base efímera: npm run test:integracion (lo orquesta scripts/test-integracion.ts), o PRUEBA_INT_DATABASE_URL.
import assert from 'node:assert/strict'
import postgres from 'postgres'
import { crearBaseEfimera, verificarUrlSegura } from '../../db/__pruebas__/base-efimera'
import { sembrar, SEMBRADO } from '../../db/__pruebas__/m2-datos'
import { prepararAcciones } from '../../db/__pruebas__/acciones-prueba'
import { calcularResumenCostos } from '../../propuesta/resumen-costos'
import { sumarMaterialesContractuales } from '../../propuesta/totales-snapshot'

async function main() {
  const base = await crearBaseEfimera('materializar')
  const raw = postgres(verificarUrlSegura(base.url), { prepare: false, max: 1 })
  let acciones: Awaited<ReturnType<typeof prepararAcciones>> | null = null
  try {
    await sembrar(raw)
    acciones = await prepararAcciones(base.url)

    const plantilla = await acciones.core.crearPlantillaEspacioAction({ nombre: 'Cocina prueba materializar', tipoEspacio: 'cocina' })
    // Materiales de catálogo (los referenciales no cuentan como materiales): el precio vigente sale de
    // productos_catalogo. Tablero 2 x 45000 = 90000; bisagra 1.5 x 3500 = 5250 (cantidad fraccionaria).
    await acciones.core.crearPlantillaItemAction(plantilla.id, null, {
      nombrePersonalizado: 'Tablero', catalogoId: SEMBRADO.productoTablero, cantidad: '2',
    })
    await acciones.core.crearPlantillaItemAction(plantilla.id, null, {
      nombrePersonalizado: 'Bisagra', catalogoId: SEMBRADO.productoBisagra, cantidad: '1.5',
    })

    const espacioId = await acciones.core.materializarPlantillaAction(plantilla.id, SEMBRADO.proyecto)

    const filas = await raw<{ total_linea: string | null; es_referencial: boolean; anulado: boolean }[]>`
      SELECT total_linea, es_referencial, anulado FROM items_variante WHERE variante_id = ${espacioId} ORDER BY nombre_personalizado`
    assert.equal(filas.length, 2, 'se materializan los dos ítems de la plantilla')
    for (const f of filas) {
      assert.notEqual(f.total_linea, null, 'total_linea no puede quedar en NULL al materializar')
    }
    assert.deepEqual(
      filas.map((f) => Number(f.total_linea)).sort((a, b) => a - b),
      [5250, 90000],
      'total_linea = cantidad x precio de catálogo',
    )

    // ERP: el resumen de costos del espacio materializado suma los dos materiales.
    const resumen = calcularResumenCostos(
      [{ id: espacioId, items: filas.map((f) => ({ esReferencial: f.es_referencial, totalLinea: f.total_linea })) }],
      { costosOperativos: '0', imprevistosInstalacion: '0', descuentoComercial: '0', ajusteArbitrario: '0', aplicaIva: false, porcentajeIva: '0' },
    )
    assert.equal(resumen.porEspacio[espacioId].materiales, 95250, 'el resumen ERP suma los materiales materializados')

    // Propuesta pública: la suma de materiales contractuales del mismo espacio coincide.
    const sumaPropuesta = sumarMaterialesContractuales(
      filas.map((f) => ({ totalLinea: f.total_linea, anulado: f.anulado, esReferencial: f.es_referencial })),
    )
    assert.equal(sumaPropuesta, 95250, 'la propuesta pública suma los mismos materiales')

    console.log('ok   materializar-plantilla: total_linea no nulo y resumen ERP/propuesta suman 95250')
  } finally {
    if (acciones) await acciones.cerrar()
    await raw.end()
    await base.destruir()
    console.log(`base ${base.nombre} destruida`)
  }
}

main().catch((e) => {
  console.error('FAIL materializar-plantilla\n', e instanceof Error ? e.message : e)
  process.exit(1)
})
