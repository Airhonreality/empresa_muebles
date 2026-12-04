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
    // Configuración válida del asistente, con las mismas claves y formas que escribe el panel (ruta.ts valoresAGuardar),
    // para que el formulario arranque completo y el guardado de topes sea probable de extremo a extremo.
    const filas: Array<[string, unknown]> = [
      ['modelo', { proveedor: 'openrouter', modelo: 'proveedor/con-tools' }],
      ['temperatura', 0.2],
      ['maxTokensRespuesta', 1024],
      ['pasosMaximos', 8],
      ['topes', { usuarioDiaUsd: 5, globalDiaUsd: 50, alertaFraccion: 0.8 }],
      ['herramientasHabilitadas', []],
      ['precios', { entradaPorMillon: 0.5, salidaPorMillon: 1.5 }],
      ['topes_movimientos', { movimientoPesos: 5_000_000, lotePesos: 25_000_000 }],
    ]
    for (const [clave, valor] of filas) {
      await sql`INSERT INTO configuracion_asistente (clave, valor) VALUES (${clave}, ${sql.json(valor as never)})`
    }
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
