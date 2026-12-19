// Prepara una base Postgres EFÍMERA lista para usar con `next dev` y el navegador de QA (tests/qa/navegador-erp.ts).
// No toca producción: la URL administrativa viene de PRUEBA_INT_DATABASE_URL y se revisa con verificarUrlSegura.
//
// Uso (desde la raíz del repo):
//   PRUEBA_INT_DATABASE_URL=postgres://postgres:<clave>@127.0.0.1:<puerto>/postgres \
//     npx tsx tests/qa/preparar-efimero.ts /tmp/veta-navegador.env
//
// Crea la base con las migraciones reales, siembra datos (usuario admin de SEMBRADO) y emite un token MCP nuevo.
// Escribe DATABASE_URL y VDO_MCP_TOKEN en el archivo indicado (permisos 0600). NO destruye la base: la app la usa.
// Por salida imprime solo "listo" y el nombre de la base. Nunca imprime la URL ni el token.
import { writeFileSync, chmodSync } from 'node:fs'
import postgres from 'postgres'
import { crearBaseEfimera, verificarUrlSegura } from '../../lib/db/__pruebas__/base-efimera'
import { SEMBRADO, sembrar } from '../../lib/db/__pruebas__/m2-datos'

async function main(): Promise<void> {
  const salida = process.argv[2]
  if (!salida) throw new Error('Falta la ruta del archivo de entorno de salida (argumento 1).')

  const base = await crearBaseEfimera('fase1nav')
  // Fijar la base ANTES de importar módulos que leen DATABASE_URL al cargarse (lib/db/client.ts).
  process.env.DATABASE_URL = verificarUrlSegura(base.url)

  const raw = postgres(base.url, { prepare: false, max: 2 })
  try {
    await sembrar(raw)
  } finally {
    await raw.end({ timeout: 5 })
  }

  const { crearTokenMcp } = await import('../../lib/mcp/tokens')
  const { repositorioTokensMcp } = await import('../../lib/mcp/repositorio-tokens')
  const { token } = await crearTokenMcp(SEMBRADO.usuario, 'fase1 navegador', { repo: repositorioTokensMcp, ahora: () => new Date() })

  const contenido = [
    `export DATABASE_URL='${base.url}'`,
    `export VDO_MCP_TOKEN='${token}'`,
    `export VETA_BASE_NOMBRE='${base.nombre}'`,
    '',
  ].join('\n')
  writeFileSync(salida, contenido, { mode: 0o600 })
  chmodSync(salida, 0o600)

  console.log('listo')
  console.log(base.nombre)
  // Conexiones de la base de prueba se cierran al terminar el proceso; la base queda creada.
  process.exit(0)
}

main().catch((err: unknown) => {
  // El mensaje puede contener la URL de conexión: se imprime solo la clase de error.
  console.error(`Error: ${(err as Error).name}`)
  process.exit(1)
})
