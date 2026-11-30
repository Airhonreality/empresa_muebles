// WS-L: tabla de comportamiento de los parseadores de montos y tarifas, sobre las 12 entradas de
// referencia. Imprime Markdown a stdout. Sirve para generar antes.md / despues.md y reproducir la
// diferencia. Uso:
//   DATABASE_URL='postgres://test:test@localhost:5432/no_connect_placeholder' npx tsx tests/regresion/parseo-montos/tabla.ts [--sin-nueva]
// --sin-nueva omite la columna del parseador nuevo (para generar la tabla "antes").
import { parseNum, aDigitos, derivarTarifas } from '@/lib/cotizador/tarifas'
import { parseMoney } from '@/components/veta/money-input'
import { parseNumeroFlexible, normalizarNumeroTexto } from '@/lib/utils/numero'
import { aNumero } from '@/lib/dinero/calculo'
import { parseMontoEstricto } from '@/lib/utils/parseo-montos'

const ENTRADAS = [
  '250000', '250.000', '250,5', '250000,50', '250.000,50', '250,000.50',
  '250000.50', '', 'abc', '-1000', '0,5', '1.250.000',
]

const sinNueva = process.argv.includes('--sin-nueva')

// Store mínimo: solo el rol auxiliar lleva la entrada, para medir derivarTarifas sin BD.
function storeConAuxiliar(texto: string) {
  const parametros = {
    obtenerPorClave: (k: string) => (k === 'valor_hora_auxiliar' ? { valorTexto: texto } : undefined),
  }
  return { parametros } as unknown as Parameters<typeof derivarTarifas>[0]
}

const fmt = (v: unknown) => (typeof v === 'string' ? JSON.stringify(v) : JSON.stringify(v ?? null) ?? String(v))

const cabecera = [
  'entrada',
  'parseNum',
  'aDigitos',
  'parseMoney',
  'parseNumeroFlexible',
  'normalizarNumeroTexto',
  'aNumero',
  'derivarTarifas.auxiliar',
  ...(sinNueva ? [] : ['parseMontoEstricto']),
]

const filas = ENTRADAS.map((e) => [
  JSON.stringify(e),
  fmt(parseNum(e)),
  fmt(aDigitos(e)),
  fmt(parseMoney(e)),
  fmt(parseNumeroFlexible(e)),
  fmt(normalizarNumeroTexto(e)),
  fmt(aNumero(e)),
  fmt(derivarTarifas(storeConAuxiliar(e)).tarifaInstall),
  ...(sinNueva ? [] : [fmt(parseMontoEstricto(e))]),
])

console.log(`| ${cabecera.join(' | ')} |`)
console.log(`| ${cabecera.map(() => '---').join(' | ')} |`)
for (const f of filas) console.log(`| ${f.join(' | ')} |`)
