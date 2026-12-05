// Prueba de equivalencia (WS-F, deuda técnica cero): fija el comportamiento ACTUAL de las
// funciones de cálculo de jornadas/tarifas. Los valores esperados se obtuvieron ejecutando el
// código original (página del cotizador, antes de la extracción). No cambiarlos para "hacer pasar"
// un cambio de comportamiento: si cambian, es una regresión.
import assert from 'node:assert/strict'
import type { CotizadorCompatStore } from '@/lib/data/queries/cotizador-compat'
import type { EspacioVariante } from '@/lib/data'
import {
  buildJornadasMap,
  derivarTarifas,
  destinosEstadoValidos,
  aDigitos,
  obtenerParametrosJornadas,
  parseNum,
  HORAS_POR_JORNADA,
} from './tarifas'

type Fila = { valorTexto?: string | null; valorNumeric?: string | null }

// Store mínimo con la misma forma que usa el código original: store.parametros.obtenerPorClave(k).
function storeCon(m: Record<string, Fila>): Pick<CotizadorCompatStore, 'parametros'> {
  const parametros = { obtenerPorClave: (k: string) => (k in m ? m[k] : undefined) }
  return { parametros } as unknown as Pick<CotizadorCompatStore, 'parametros'>
}

// 1. Tarifas por rol y parámetros de jornadas
assert.equal(HORAS_POR_JORNADA, 8)

assert.deepStrictEqual(derivarTarifas(storeCon({})), { tarifaDev: 0, tarifaAssembly: 0, tarifaInstall: 0, errores: [] })

assert.deepStrictEqual(
  derivarTarifas(
    storeCon({
      valor_hora_desarrollador: { valorTexto: '120000' },
      valor_hora_carpintero: { valorTexto: '95000' },
      valor_hora_auxiliar: { valorTexto: '60000' },
      arriendo_taller_por_dia: { valorTexto: '45000' },
      dias_habiles_por_mes: { valorTexto: '22' },
    })
  ),
  { tarifaDev: 120000, tarifaAssembly: 95000, tarifaInstall: 60000, errores: [] }
)

// Parámetro faltante: solo el rol presente tiene tarifa
assert.deepStrictEqual(
  derivarTarifas(storeCon({ valor_hora_carpintero: { valorTexto: '80000' } })),
  { tarifaDev: 0, tarifaAssembly: 80000, tarifaInstall: 0, errores: [] }
)

// Política pesos enteros (t-195): centavos se RECHAZAN con error explícito, nunca se redondean.
// El rol queda en 0 y el error va en `errores` (la UI lo muestra; no es un 0 silencioso).
assert.deepStrictEqual(
  derivarTarifas(storeCon({ valor_hora_auxiliar: { valorTexto: '65000,75' } })),
  {
    tarifaDev: 0,
    tarifaAssembly: 0,
    tarifaInstall: 0,
    errores: ['Tarifa Auxiliar: el valor debe ser en pesos enteros; no se admiten centavos'],
  }
)
assert.deepStrictEqual(
  derivarTarifas(storeCon({ valor_hora_carpintero: { valorTexto: '95000.50' } })),
  {
    tarifaDev: 0,
    tarifaAssembly: 0,
    tarifaInstall: 0,
    errores: ['Tarifa Carpintero: el valor debe ser en pesos enteros; no se admiten centavos'],
  }
)
// Coma con ceros ("65000,00") es entero: se acepta
assert.deepStrictEqual(
  derivarTarifas(storeCon({ valor_hora_auxiliar: { valorTexto: '65000,00' } })),
  { tarifaDev: 0, tarifaAssembly: 0, tarifaInstall: 65000, errores: [] }
)
// Miles con punto (formato es-CO) es entero
assert.deepStrictEqual(
  derivarTarifas(storeCon({ valor_hora_desarrollador: { valorTexto: '1.250.000' } })),
  { tarifaDev: 1250000, tarifaAssembly: 0, tarifaInstall: 0, errores: [] }
)
// Negativo, letras: error explícito (mensaje de monto-entrada)
assert.equal(derivarTarifas(storeCon({ valor_hora_auxiliar: { valorTexto: '-5000' } })).errores.length, 1)
assert.equal(derivarTarifas(storeCon({ valor_hora_auxiliar: { valorTexto: 'abc' } })).errores.length, 1)

// Solo valorNumeric (sin valorTexto): se usa como fallback; "70000.00" es entero (ceros decimales)
assert.deepStrictEqual(
  derivarTarifas(storeCon({ valor_hora_desarrollador: { valorNumeric: '70000.00' } })),
  { tarifaDev: 70000, tarifaAssembly: 0, tarifaInstall: 0, errores: [] }
)

// valorTexto vacío: no cae a valorNumeric ni a default, queda en 0 sin error (sin tarifa cargada)
assert.deepStrictEqual(
  derivarTarifas(storeCon({ valor_hora_carpintero: { valorTexto: '' } })),
  { tarifaDev: 0, tarifaAssembly: 0, tarifaInstall: 0, errores: [] }
)

assert.deepStrictEqual(obtenerParametrosJornadas(storeCon({})), {
  valorHoraPorRol: { desarrollador: '0', carpintero: '0', auxiliar: '0' },
  horasPorTarea: {},
  arriendoTallerPorDia: '0',
  diasHabilesPorMes: 25,
})

assert.deepStrictEqual(
  obtenerParametrosJornadas(
    storeCon({
      valor_hora_desarrollador: { valorTexto: '120000' },
      valor_hora_carpintero: { valorTexto: '95000.50' },
      valor_hora_auxiliar: { valorTexto: '60000' },
      arriendo_taller_por_dia: { valorTexto: '45000' },
      dias_habiles_por_mes: { valorTexto: '22' },
    })
  ),
  {
    valorHoraPorRol: { desarrollador: '120000', carpintero: '95000.50', auxiliar: '60000' },
    horasPorTarea: {},
    arriendoTallerPorDia: '45000',
    diasHabilesPorMes: 22,
  }
)

assert.deepStrictEqual(
  obtenerParametrosJornadas(storeCon({ valor_hora_auxiliar: { valorTexto: '65000,75' } })).valorHoraPorRol,
  { desarrollador: '0', carpintero: '0', auxiliar: '65000,75' }
)

assert.deepStrictEqual(
  obtenerParametrosJornadas(storeCon({ dias_habiles_por_mes: { valorNumeric: '21.5' } })).diasHabilesPorMes,
  21
)

// Días no numéricos: parseInt devuelve NaN (el original no lo corrige)
assert.ok(Number.isNaN(obtenerParametrosJornadas(storeCon({ dias_habiles_por_mes: { valorTexto: 'veinte' } })).diasHabilesPorMes))

// 2. Mapa de jornadas por espacio
assert.deepStrictEqual(buildJornadasMap([]), {})

assert.deepStrictEqual(
  buildJornadasMap([
    { id: 'e1', jornadasDesarrolloTecnico: '1.5', jornadasEnsamblajeTaller: '2', jornadasInstalacionObra: '0.5' },
    { id: 'e2', jornadasDesarrolloTecnico: '', jornadasEnsamblajeTaller: '3,5', jornadasInstalacionObra: '0' },
  ] as unknown as EspacioVariante[]),
  {
    e1: { dev: '1.5', ens: '2', inst: '0.5' },
    e2: { dev: '', ens: '3,5', inst: '0' },
  }
)

// 3. Transiciones de estado del proyecto
const raw = JSON.stringify({ activa: ['enviada'], enviada: [], produccion: ['entregado', 'cancelada'] })
assert.deepStrictEqual(destinosEstadoValidos(storeCon({ transiciones_proyecto: { valorTexto: raw } }), 'activa'), ['enviada'])
assert.deepStrictEqual(destinosEstadoValidos(storeCon({ transiciones_proyecto: { valorTexto: raw } }), 'enviada'), [])
// Estado no definido en el parámetro: cae a la matriz por defecto
assert.deepStrictEqual(
  destinosEstadoValidos(storeCon({ transiciones_proyecto: { valorTexto: raw } }), 'retoma'),
  ['en_contrato', 'pre_produccion', 'perdida', 'cancelada']
)
// JSON roto: cae a la matriz por defecto
assert.deepStrictEqual(destinosEstadoValidos(storeCon({ transiciones_proyecto: { valorTexto: '{roto' } }), 'activa'), ['enviada', 'perdida', 'cancelada'])
assert.deepStrictEqual(destinosEstadoValidos(storeCon({}), 'activa'), ['enviada', 'perdida', 'cancelada'])
assert.deepStrictEqual(destinosEstadoValidos(storeCon({}), 'entregado'), ['produccion', 'perdida', 'cancelada'])
assert.deepStrictEqual(destinosEstadoValidos(storeCon({}), 'xyz'), [])

// 4. Montos: parte entera de numeric de Postgres y parseo tolerante
assert.equal(aDigitos('250000.00'), '250000')
assert.equal(aDigitos('250000'), '250000')
assert.equal(aDigitos('1.999,50'), '1')
assert.equal(aDigitos(''), '')
assert.equal(aDigitos('  300000.00 '), '300000')
assert.equal(aDigitos('-5000.00'), '5000')
assert.equal(aDigitos(null), '')
assert.equal(aDigitos(undefined), '')
assert.equal(aDigitos('12abc.99'), '12')

assert.equal(parseNum(''), 0)
assert.equal(parseNum(null), 0)
assert.equal(parseNum(undefined), 0)
assert.equal(parseNum('abc'), 0)
assert.equal(parseNum('12.5'), 12.5)
assert.equal(parseNum(' 12 '), 12)
assert.equal(parseNum('1e3'), 1000)
assert.equal(parseNum('-3'), -3)
assert.equal(parseNum('250000,50'), 0)
assert.equal(parseNum('250000.00'), 250000)
assert.equal(parseNum('0'), 0)

console.log('tarifas.test.ts: OK')
