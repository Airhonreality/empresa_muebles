// Matriz de paridad ERP → MCP. Genera docs/paridad/MATRIZ.md con un cruce mecánico:
//   inventario de acciones (lib/auth/inventario-acciones.json) × filas de docs/paridad/*.md × registro REAL de operaciones.
// Un equivalente cuenta solo si existe en el registro (lib/ops/registro.ts). Se lee el estado de la columna "Estado"
// de cada tabla; una fila sin esa columna solo cuenta como cubierta si nombra una operación del registro.
// Correr desde la raíz del repo:  npx tsx scripts/paridad-matriz.ts
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const RAIZ = process.cwd()
const DIR_PARIDAD = join(RAIZ, 'docs/paridad')

interface AccionInventario {
  nombre: string
  archivo: string
  clasificacion: 'publica' | 'protegida' | string
  motivo?: string
}

interface FilaDoc {
  doc: string
  linea: string
  estado: string | null
}

const CLAVES = ['cubierta', 'cubierto', 'pendiente', 'parcial', 'no expuesto', 'no aplica', 'excluida', 'fuera de alcance']

/** Estado normalizado a partir del texto de la celda Estado. null si la celda no dice ningún estado conocido. */
function normalizarEstado(texto: string): string | null {
  const bruto = texto.toLowerCase().replace(/\*/g, '')
  const clave = CLAVES.find((c) => bruto.includes(c))
  if (clave === undefined) return null
  return clave === 'cubierto' ? 'cubierta' : clave
}

/** Lee todas las filas de tabla de docs/paridad/*.md (salvo la matriz misma). */
function leerFilas(): FilaDoc[] {
  const filas: FilaDoc[] = []
  for (const archivo of readdirSync(DIR_PARIDAD).filter((x) => x.endsWith('.md') && x !== 'MATRIZ.md')) {
    let indiceEstado = -1
    for (const linea of readFileSync(join(DIR_PARIDAD, archivo), 'utf8').split('\n')) {
      if (!linea.trim().startsWith('|')) {
        indiceEstado = -1
        continue
      }
      const celdas = linea.split('|').slice(1, -1).map((c) => c.trim())
      if (celdas.every((c) => /^:?-+:?$/.test(c))) continue
      if (celdas.some((c) => /^\**estado\**$/i.test(c))) {
        indiceEstado = celdas.findIndex((c) => /^\**estado\**$/i.test(c))
        continue
      }
      const celda = indiceEstado >= 0 ? celdas[indiceEstado] : undefined
      filas.push({ doc: archivo, linea, estado: celda === undefined ? null : normalizarEstado(celda) })
    }
  }
  return filas
}

/**
 * Estado de una acción a partir de todas sus filas. Regla: si una parte está cubierta y otra no (o hay una parcial),
 * es "parcial"; si no hay nada cubierto, manda el peor estado conocido. "no aplica" significa que el ERP no tiene
 * esa parte: no resta cobertura a lo que sí existe, así que con una parte cubierta la acción queda "cubierta"
 * (la parte que no aplica se ve en la nota de su fila).
 */
function estadoAgregado(estados: string[], enRegistro: number, nota: string): string {
  const tiene = (k: string) => estados.includes(k)
  if (tiene('parcial') || (tiene('cubierta') && (tiene('pendiente') || tiene('no expuesto')))) return 'parcial'
  if (tiene('pendiente')) return 'pendiente'
  if (tiene('no expuesto')) return 'no expuesto'
  if (tiene('no aplica') && !tiene('cubierta')) return 'no aplica'
  if (tiene('excluida')) return 'excluida'
  if (tiene('fuera de alcance')) return 'fuera de alcance'
  if (tiene('cubierta') || enRegistro > 0) return nota ? 'parcial' : 'cubierta'
  return 'sin estado'
}

async function main(): Promise<void> {
  // El registro se importa con un DATABASE_URL de marcador: construir el cliente no abre conexión.
  process.env.DATABASE_URL ??= 'postgres://test:test@localhost:5432/no_connect_placeholder'
  process.env.SESSION_SECRET ??= 'solo-para-generar-la-matriz-no-es-secreto-0123456789'
  const { OPERACIONES } = await import('../lib/ops/registro')
  const registradas = new Set(OPERACIONES.map((o) => o.nombre))

  const inventario = JSON.parse(readFileSync(join(RAIZ, 'lib/auth/inventario-acciones.json'), 'utf8')) as AccionInventario[]
  const filas = leerFilas()

  const salida: Array<{ publica: boolean; nombre: string; archivo: string; estado: string; equiv: string; doc: string; nota: string }> = []
  for (const a of inventario) {
    const archivo = a.archivo.split('/').pop() ?? a.archivo
    if (a.clasificacion === 'publica') {
      salida.push({ publica: true, nombre: a.nombre, archivo, estado: 'fuera de alcance (sitio público)', equiv: '—', doc: '—', nota: a.motivo ?? '' })
      continue
    }
    const coincidentes = filas.filter((r) => r.linea.includes(a.nombre))
    if (coincidentes.length === 0) {
      salida.push({ publica: false, nombre: a.nombre, archivo, estado: 'sin documentar', equiv: '—', doc: '—', nota: '' })
      continue
    }
    const referencias = [...new Set(coincidentes.flatMap((r) => [...r.linea.matchAll(/`([a-z_]+\.[a-z0-9_.]+)`/g)].map((m) => m[1])))]
    const enRegistro = referencias.filter((e) => registradas.has(e))
    const fantasmas = referencias.filter((e) => !registradas.has(e) && !e.includes('.ts') && !e.endsWith('Action'))
    const nota = coincidentes[0].linea.match(/\((sin [^)]*)\)/)?.[1] ?? ''
    const estados = coincidentes.map((r) => r.estado).filter((e): e is string => e !== null)
    let estado = estadoAgregado(estados, enRegistro.length, nota)
    if (enRegistro.length === 0 && estado === 'cubierta') estado = 'sin equivalente verificado'
    salida.push({
      publica: false,
      nombre: a.nombre,
      archivo,
      estado,
      equiv: enRegistro.join(', ') || (fantasmas.length ? 'declarado, no existe: ' + fantasmas.join(', ') : '—'),
      doc: [...new Set(coincidentes.map((r) => r.doc))].join(', '),
      nota: nota || coincidentes[0].linea.replace(/\|/g, '/').replace(/`/g, '').slice(0, 240),
    })
  }

  const protegidas = salida.filter((s) => !s.publica)
  const porEstado = new Map<string, number>()
  for (const s of protegidas) porEstado.set(s.estado, (porEstado.get(s.estado) ?? 0) + 1)
  const fantasmas = salida.filter((s) => s.equiv.startsWith('declarado')).map((s) => `${s.nombre} -> ${s.equiv}`)

  const md = [
    '# Matriz de paridad ERP → MCP (generada)',
    '',
    'Generada por `scripts/paridad-matriz.ts` (`npx tsx scripts/paridad-matriz.ts`): cruce mecánico del inventario de acciones (`lib/auth/inventario-acciones.json`) × filas de `docs/paridad/*.md` × registro real de operaciones. Un equivalente cuenta solo si existe en el registro. No editar a mano.',
    '',
    `Acciones protegidas: ${protegidas.length}. Públicas (sitio web, fuera de alcance de la IA): ${salida.length - protegidas.length}.`,
    '',
    '| Estado | Acciones protegidas |',
    '|---|---|',
    ...[...porEstado.keys()].sort().map((k) => `| ${k} | ${porEstado.get(k)} |`),
    '',
    '| Acción ERP | Archivo | Estado | Equivalente MCP (verificado) | Documento | Nota |',
    '|---|---|---|---|---|---|',
    ...salida.map((s) => `| \`${s.nombre}\` | ${s.archivo} | ${s.estado} | ${s.equiv} | ${s.doc} | ${s.nota.replace(/\|/g, '/')} |`),
    '',
  ]
  writeFileSync(join(DIR_PARIDAD, 'MATRIZ.md'), md.join('\n'))

  console.log(`protegidas=${protegidas.length} publicas=${salida.length - protegidas.length}`)
  console.log([...porEstado.keys()].sort().map((k) => `${k}=${porEstado.get(k)}`).join('  '))
  console.log('fantasmas:', fantasmas.join(' | ') || 'ninguno')
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
