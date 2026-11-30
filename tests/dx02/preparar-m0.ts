// DX-02: prepara la base efímera M0 para las pruebas de navegador. Aplica línea base + migraciones nuevas
// (crearBaseEfimera), siembra el escenario de integración (m2-datos) y fija una contraseña local de prueba
// para el usuario sembrado. Requiere PRUEBA_INT_DATABASE_URL (servidor desechable, nunca producción).
// Imprime la URL de la base en la última línea. No destruye la base: la elimina tests/dx02/run.sh.
import postgres from 'postgres'
import { crearBaseEfimera, verificarUrlSegura } from '../../lib/db/__pruebas__/base-efimera'
import { sembrar } from '../../lib/db/__pruebas__/m2-datos'
import { hashPassword } from '../../lib/auth/hash'
import { CORREO_DX02, CLAVE_DX02 } from './constantes'


async function main() {
  const base = await crearBaseEfimera('dx02')
  verificarUrlSegura(base.url)
  const sql = postgres(base.url, { prepare: false, max: 1 })
  try {
    await sembrar(sql)
    await sql`UPDATE usuarios SET password_hash = ${await hashPassword(CLAVE_DX02)} WHERE email = ${CORREO_DX02}`
  } finally {
    await sql.end()
  }
  process.stdout.write(`${base.url}\n`)
}

main().catch((e) => {
  console.error('FAIL preparar-m0', e instanceof Error ? e.message : e)
  process.exit(1)
})
