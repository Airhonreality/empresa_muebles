// Prueba de integración de actualizarVerificadorAction (corrección C, minimo-3). Asignar el verificador de un proyecto
// NO debe cambiar su comercial vendedor: antes, la acción copiaba verificadorId también en proyectos.comercial_vendedor_id,
// y el vendedor real quedaba sobrescrito con el verificador.
// Base efímera: npm run test:integracion (lo orquesta scripts/test-integracion.ts), o PRUEBA_INT_DATABASE_URL.
import assert from 'node:assert/strict'
import postgres from 'postgres'
import { crearBaseEfimera, verificarUrlSegura } from '../../db/__pruebas__/base-efimera'
import { sembrar, SEMBRADO } from '../../db/__pruebas__/m2-datos'
import { prepararAcciones } from '../../db/__pruebas__/acciones-prueba'

async function main() {
  const base = await crearBaseEfimera('verificadorvendedor')
  const raw = postgres(verificarUrlSegura(base.url), { prepare: false, max: 1 })
  let acciones: Awaited<ReturnType<typeof prepararAcciones>> | null = null
  try {
    await sembrar(raw)
    const [vendedor] = await raw<{ id: string }[]>`INSERT INTO personas (nombre) VALUES ('PRUEBA-C-vendedor') RETURNING id`
    const [verificador] = await raw<{ id: string }[]>`INSERT INTO personas (nombre) VALUES ('PRUEBA-C-verificador') RETURNING id`
    // Verificador válido: empleado activo con rol comercial (ROLES_VERIFICADORES), vinculado a su persona.
    await raw`INSERT INTO usuarios (email, tipo, rol_empleado, nombre, activo, persona_id)
      VALUES ('verificador-c@prueba.test', 'empleado', 'comercial', 'PRUEBA-C-verificador', true, ${verificador.id})`
    // El vendedor real del proyecto, distinto del verificador.
    await raw`UPDATE proyectos SET comercial_vendedor_id = ${vendedor.id} WHERE id = ${SEMBRADO.proyecto}`

    acciones = await prepararAcciones(base.url)
    const actualizado = await acciones.core.actualizarVerificadorAction(SEMBRADO.proyecto, verificador.id)
    assert.ok(actualizado, 'la acción devuelve el proyecto actualizado')

    const [fila] = await raw<{ verificador_id: string | null; comercial_vendedor_id: string | null }[]>`
      SELECT verificador_id, comercial_vendedor_id FROM proyectos WHERE id = ${SEMBRADO.proyecto}`
    assert.equal(fila.verificador_id, verificador.id, 'el verificador queda asignado')
    assert.equal(fila.comercial_vendedor_id, vendedor.id, 'el comercial vendedor no cambia al asignar verificador')
    console.log('ok   verificador-vendedor: asignar verificador deja comercial_vendedor_id intacto')
  } finally {
    if (acciones) await acciones.cerrar()
    await raw.end()
    await base.destruir()
    console.log(`base ${base.nombre} destruida`)
  }
}

main().catch((e) => {
  console.error('FAIL verificador-vendedor\n', e instanceof Error ? e.message : e)
  process.exit(1)
})
