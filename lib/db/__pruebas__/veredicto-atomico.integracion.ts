// Veredicto de schema (E-18, P18) y atomicidad: si el gate no se supera, la transacción no deja ninguna fila.
// Se ejercita la Server Action real (lib/data/actions/f3.ts emitirVeredictoAction) contra una base efímera.
// Correr: npm run test:integracion (lo orquesta scripts/test-integracion.ts).
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import postgres from 'postgres'
import { crearBaseEfimera, verificarUrlSegura } from './base-efimera'
import { SEMBRADO, sembrar } from './m2-datos'
import { prepararAcciones, type AccionesPrueba } from './acciones-prueba'

let pasadas = 0
async function caso(nombre: string, fn: () => Promise<void>): Promise<void> {
  await fn()
  pasadas++
  console.log(`ok   ${nombre}`)
}

async function main() {
  const base = await crearBaseEfimera('veredictoatomico')
  const raw = postgres(verificarUrlSegura(base.url), { prepare: false, max: 1 })
  let acciones: AccionesPrueba | null = null
  try {
    await sembrar(raw)
    acciones = await prepararAcciones(base.url)
    const { f3 } = acciones

    const crearVerificador = async (nombre: string, email: string): Promise<string> => {
      const [p] = await raw<{ id: string }[]>`INSERT INTO personas (nombre) VALUES (${nombre}) RETURNING id`
      await raw`INSERT INTO usuarios (email, tipo, nombre, rol_empleado, persona_id) VALUES (${email}, 'empleado', ${nombre}, 'comercial', ${p.id})`
      return p.id
    }
    const verificadorA = await crearVerificador('Verificador A', 'veredicto-a@prueba.test')
    const verificadorB = await crearVerificador('Verificador B', 'veredicto-b@prueba.test')

    // Proyecto y esquema sembrados directo: el objeto de la prueba es el veredicto, no la creación.
    const proyectoEn = async (estado: string, verificadorId: string | null): Promise<string> => {
      const id = randomUUID()
      await raw`INSERT INTO proyectos (id, cliente_id, nombre_proyecto, codigo, estado, verificador_id, fecha_entrada_desarrollo)
        VALUES (${id}, ${SEMBRADO.clienteGarcia}, ${'Veredicto ' + estado}, ${'COT-2026-12-17-' + id.slice(0, 6)}, ${estado}::estado_proyecto, ${verificadorId}, '2020-01-01')`
      await raw`INSERT INTO schemas_proyecto (proyecto_id, version, estado) VALUES (${id}, 1, 'para_revision')`
      return id
    }
    const estadoDe = async (proyectoId: string) => (await raw<{ estado: string }[]>`SELECT estado FROM proyectos WHERE id = ${proyectoId}`)[0]?.estado
    const contarFilas = async (consulta: PromiseLike<{ n: number }[]>) => Number((await consulta)[0]?.n ?? 0)
    const verificaciones = (p: string) => contarFilas(raw<{ n: number }[]>`SELECT count(*)::int AS n FROM verificaciones WHERE proyecto_id = ${p}`)
    const historial = (p: string) => contarFilas(raw<{ n: number }[]>`SELECT count(*)::int AS n FROM proyectos_estados_historial WHERE proyecto_id = ${p}`)
    const estadoSchema = async (p: string) => (await raw<{ estado: string }[]>`SELECT estado FROM schemas_proyecto WHERE proyecto_id = ${p} ORDER BY version DESC LIMIT 1`)[0]?.estado

    await caso('P18 no superado (verificador distinto del asignado): devuelve null y NO deja verificación escrita', async () => {
      const p = await proyectoEn('desarrollo', verificadorA)
      const v = await f3.emitirVeredictoAction({ proyectoId: p, tipoGate: 'schema', veredicto: 'aprobado', verificadorId: verificadorB })
      assert.equal(v, null, 'el gate no superado devuelve null')
      assert.equal(await verificaciones(p), 0, 'la transacción revertida no deja ninguna fila en verificaciones')
      assert.equal(await estadoDe(p), 'desarrollo', 'el estado no cambia')
      assert.equal(await historial(p), 0, 'no hay historial de estado')
      assert.equal(await estadoSchema(p), 'para_revision', 'el esquema no cambia')
    })

    await caso('P18 no superado (proyecto fuera de desarrollo): no deja verificación escrita', async () => {
      const p = await proyectoEn('activa', verificadorA)
      const v = await f3.emitirVeredictoAction({ proyectoId: p, tipoGate: 'schema', veredicto: 'aprobado', verificadorId: verificadorA })
      assert.equal(v, null)
      assert.equal(await verificaciones(p), 0)
      assert.equal(await estadoDe(p), 'activa')
    })

    await caso('veredicto aprobado del verificador asignado desde desarrollo: una verificación, aprobado_compras e historial', async () => {
      const p = await proyectoEn('desarrollo', verificadorA)
      const v = await f3.emitirVeredictoAction({ proyectoId: p, tipoGate: 'schema', veredicto: 'aprobado', verificadorId: verificadorA })
      assert.ok(v, 'el veredicto se emite')
      assert.equal(await verificaciones(p), 1, 'exactamente una verificación')
      assert.equal(await estadoDe(p), 'aprobado_compras')
      assert.equal(await estadoSchema(p), 'aprobado_compras')
      // La línea base nombra estas columnas en camelCase ("estadoAnterior"), no en snake_case.
      const [h] = await raw<{ estadoAnterior: string; estadoNuevo: string }[]>`SELECT "estadoAnterior", "estadoNuevo" FROM proyectos_estados_historial WHERE proyecto_id = ${p}`
      assert.deepEqual([h?.estadoAnterior, h?.estadoNuevo], ['desarrollo', 'aprobado_compras'])
    })

    console.log(`\n${pasadas} casos de veredicto atómico OK.`)
  } finally {
    await acciones?.cerrar()
    await raw.end()
    await base.destruir()
  }
}

main().catch((e) => {
  console.error('FAIL veredicto-atomico\n', e instanceof Error ? e.message : e)
  process.exit(1)
})
