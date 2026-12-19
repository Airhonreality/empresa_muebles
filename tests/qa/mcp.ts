// Cliente de terminal del MCP del ERP. Uso (desde la raíz del repo):
//   npx tsx tests/qa/mcp.ts dominios
//   npx tsx tests/qa/mcp.ts operaciones <dominio>
//   npx tsx tests/qa/mcp.ts ejecutar <dominio> <operacion> '<json de argumentos>'
// Salida: JSON por stdout. Error de la operación: texto por stderr y código 1. Token desde .env.local (VDO_MCP_TOKEN).
import { conectarMcp } from './lib-mcp'

async function main(): Promise<number> {
  const [comando, ...resto] = process.argv.slice(2)
  const conexion = await conectarMcp()
  try {
    let r
    if (comando === 'dominios') r = await conexion.herramienta('dominios')
    else if (comando === 'operaciones' && resto[0]) r = await conexion.herramienta('operaciones', { dominio: resto[0] })
    else if (comando === 'ejecutar' && resto[0] && resto[1]) {
      const argumentos = resto[2] ? (JSON.parse(resto[2]) as Record<string, unknown>) : {}
      r = await conexion.ejecutar(resto[0], resto[1], argumentos)
    } else {
      console.error("Uso: dominios | operaciones <dominio> | ejecutar <dominio> <operacion> '<json>'")
      return 2
    }
    if (!r.ok) {
      console.error(r.texto)
      return 1
    }
    console.log(typeof r.json === 'string' ? r.json : JSON.stringify(r.json, null, 2))
    return 0
  } finally {
    await conexion.cerrar()
  }
}

main().then(
  (codigo) => process.exit(codigo),
  (err: unknown) => {
    console.error(`Error: ${(err as Error).message}`)
    process.exit(1)
  },
)
