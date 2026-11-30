// Huella de regresión de documentos (WS-E, emisor centralizado).
//
// Uso: npx tsx tests/regresion/huella-documentos.ts antes|despues
// Escribe tests/regresion/huella-<modo>.txt y sale con código 1 si falta algún texto esperado.
//
// Dos capas:
// 1. Salida real de módulos puros (JSON-LD de lib/seo/jsonld.ts, canales de lib/contacto.ts).
//    Se serializa completa: cualquier cambio de un carácter aparece en el diff.
// 2. Texto visible de los sitios que son componentes React o plantillas que dependen de la base
//    de datos (contrato, cuenta de cobro, propuesta, PDF...). No se pueden renderizar sin datos,
//    así que el script toma el código fuente, resuelve las referencias a EMISOR (desde el objeto
//    local `const EMISOR` si el archivo aún lo tiene, o desde lib/negocio/emisor.ts), quita las
//    etiquetas HTML/JSX y verifica que cada texto esperado aparece. Los textos esperados se
//    transcribieron del código ORIGINAL, antes de tocar nada.

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { getHomeJsonLd } from '../../lib/seo/jsonld'
import { WHATSAPP_CANALES, obtenerCanal } from '../../lib/contacto'

const RAIZ = join(__dirname, '..', '..')
const MODO = process.argv[2] ?? 'antes'

const CONTRATO = 'app/erp/(modern)/cotizador/[proyectoId]/contrato/page.tsx'
const CUENTA = 'app/erp/(modern)/cotizador/[proyectoId]/cuenta-cobro/page.tsx'
const PDF = 'lib/pdf/cotizacion.ts'
const PROPUESTA = 'app/(publico)/propuesta/[proyectoId]/PropuestaPrintDocument.tsx'
const APPSHELL = 'components/veta/app-shell.tsx'
const CONOCENOS = 'app/(publico)/conocenos/page.tsx'
const PRIVACIDAD = 'app/(publico)/politica-de-privacidad/page.tsx'
const WHATSAPP_FLOAT = 'components/veta/whatsapp-float.tsx'
const LEAD = 'app/actions/lead-actions.ts'
const ERP_SHELL = 'components/veta/erp-shell.tsx'
const CHAT = 'lib/ops/adaptadores/chat.ts'
const COCINAS = 'app/(publico)/espacios/cocinas-integrales-bogota/page.tsx'
const PISOS = 'app/(publico)/espacios/pisos-de-madera/page.tsx'

const ESPERADOS: Array<[string, string]> = [
  // contrato (líneas 306-311, 627, 689-692, 711-712)
  [CONTRATO, 'Hermanos García González S.A.S'],
  [CONTRATO, 'NIT: 901421357-9'],
  [CONTRATO, 'Domicilio Principal: Cra 72a 71a 57, Bogotá D.C., Colombia'],
  [CONTRATO, 'Representante Legal: Airhon Javier García Rozo'],
  [CONTRATO, 'C.C. No. 123.350.6023'],
  [CONTRATO, 'Correo: Vetadeoro.co@gmail.com | Teléfono: 302 5922101'],
  [CONTRATO, 'pagaderos a la cuenta autorizada de Hermanos García González S.A.S bajo los siguientes hitos de avance:'],
  [CONTRATO, 'Entidad Bancaria: Bancolombia'],
  [CONTRATO, 'Tipo de Cuenta: Cuenta de Ahorros'],
  [CONTRATO, 'Número de Cuenta: 62700003257'],
  [CONTRATO, 'Titular: Hermanos García González S.A.S (NIT: 901421357-9)'],
  [CONTRATO, 'Nombre: Airhon Javier García Rozo'],
  [CONTRATO, 'Representante Legal - Hermanos García González S.A.S'],

  // cuenta de cobro (objeto EMISOR local, líneas 16-26; render en 152-248)
  [CUENTA, 'Hermanos García González S.A.S'],
  [CUENTA, 'NIT: 901421357-9'],
  [CUENTA, 'Domicilio: Cra 72a 71a 57, Bogotá D.C., Colombia'],
  [CUENTA, 'Vetadeoro.co@gmail.com | 302 5922101'],
  [CUENTA, 'Representante Legal: Airhon Javier García Rozo'],
  [CUENTA, 'C.C. No. 123.350.6023'],
  [CUENTA, 'Pagaderos a la cuenta autorizada de Hermanos García González S.A.S (NIT: 901421357-9)'],
  [CUENTA, 'Entidad Bancaria: Bancolombia'],
  [CUENTA, 'Tipo de Cuenta: Cuenta de Ahorros'],
  [CUENTA, 'Número de Cuenta: 62700003257'],
  [CUENTA, 'Titular: Hermanos García González S.A.S (NIT: 901421357-9)'],
  [CUENTA, 'Nombre: Airhon Javier García Rozo'],
  [CUENTA, 'Representante Legal - Hermanos García González S.A.S'],
  [CUENTA, 'Hermanos García González S.A.S · NIT 901421357-9 · Cra 72a 71a 57, Bogotá D.C., Colombia'],

  // PDF de cotización (plantilla HTML)
  [PDF, '302 5922101 &nbsp;&nbsp;|&nbsp;&nbsp; www.vetadorada.co &nbsp;&nbsp;|&nbsp;&nbsp; Cra 72A 71A 57'],
  [PDF, 'Bancolombia'],
  [PDF, 'Veta Dorada es una firma de diseño de Hermanos García Gonzalez SAS | NIT 901421357-9'],

  // propuesta impresa (pie)
  [PROPUESTA, 'Veta Dorada · Hermanos García González S.A.S · NIT 901421357-9'],
  [PROPUESTA, 'Cra 72a #71A 57, Bogotá · +57 302 5922101'],

  // layout público (pie de página)
  [APPSHELL, 'Cra. 72a #71A 57, Bogotá'],
  [APPSHELL, '+57 302 5922101'],
  [APPSHELL, 'Veta Dorada® es marca comercial registrada. Operación y facturación por HERMANOS GARCIA GONZALEZ SAS, NIT 901421357-9.'],

  // conócenos (JSON-LD y texto)
  [CONOCENOS, 'HERMANOS GARCIA GONZALEZ SAS'],
  [CONOCENOS, 'En 2014 se constituye formalmente la sociedad HERMANOS GARCIA GONZALEZ S.A.S.'],
  [CONOCENOS, 'Veta Dorada es marca comercial registrada; la operación legal la representa HERMANOS GARCIA GONZALEZ SAS, NIT 901421357-9.'],

  // política de privacidad
  [PRIVACIDAD, 'Hermanos García González S.A.S, que opera la marca Veta Dorada (Bogotá, Colombia), es responsable del tratamiento de los datos personales que recibimos a través de este sitio.'],
  [PRIVACIDAD, 'Contacto: WhatsApp y teléfono +57 302 592 2101.'],
  [PRIVACIDAD, 'tel:+573025922101'],

  // botón flotante de WhatsApp, número de WhatsApp de leads, pie del ERP, prompt del asistente
  [WHATSAPP_FLOAT, '+57 302 5922101'],
  [LEAD, '573025922101'],
  [ERP_SHELL, 'ERP Hermanos García González S.A.S. · Datos de prueba'],
  [CHAT, 'Eres el asistente del ERP de Hermanos García González S.A.S (Veta de Oro). Respondes en español.'],

  // JSON-LD de espacios
  [COCINAS, 'Cra. 72a #71A 57, Bogotá'],
  [COCINAS, 'Cra 72a #71a-57'],
  [PISOS, 'Cra 72a #71a-57'],
]

// Valores locales (archivo con `const EMISOR = {...}`) o del módulo central, según exista.
type Valores = Record<string, unknown>;

function valoresDe(archivo: string, texto: string, modulo: { EMISOR: Valores } | null): Valores | null {
  const bloque = texto.match(/const EMISOR = \{([\s\S]*?)\n\}/)
  if (bloque) {
    const valores: Record<string, string> = {}
    for (const m of bloque[1].matchAll(/^\s*(\w+):\s*'([^']*)'/gm)) valores[m[1]] = m[2]
    return valores
  }
  if (/EMISOR\./.test(texto)) {
    if (!modulo) throw new Error(`${archivo} usa EMISOR pero no existe lib/negocio/emisor.ts`)
    return modulo.EMISOR
  }
  return null
}

function resolver(texto: string, valores: Valores | null): string {
  if (!valores) return texto
  return texto.replace(/\$?\{EMISOR\.([\w.]+)\}|EMISOR\.([\w.]+)/g, (_, a, b) => {
    const ruta = (a ?? b) as string
    const valor = ruta.split('.').reduce<unknown>(
      (o, k) => (typeof o === 'object' && o !== null ? (o as Valores)[k] : undefined),
      valores,
    )
    if (typeof valor !== 'string') throw new Error(`referencia no resuelta: EMISOR.${ruta}`)
    return valor
  })
}

async function main() {
  const modulo = existsSync(join(RAIZ, 'lib/negocio/emisor.ts'))
    ? await import('../../lib/negocio/emisor')
    : null

  const lineas: string[] = []
  let fallos = 0

  lineas.push('== JSON-LD home (lib/seo/jsonld.ts) ==')
  lineas.push(JSON.stringify(getHomeJsonLd([]), null, 2))
  lineas.push('== Canales WhatsApp (lib/contacto.ts) ==')
  lineas.push(JSON.stringify({ canales: WHATSAPP_CANALES, general: obtenerCanal('general'), nulo: obtenerCanal(null) }, null, 2))

  lineas.push('== Texto visible de documentos y sitios ==')
  const cache = new Map<string, string>()
  for (const [archivo, esperado] of ESPERADOS) {
    if (!cache.has(archivo)) cache.set(archivo, readFileSync(join(RAIZ, archivo), 'utf8'))
    const texto = cache.get(archivo)!
    const resuelto = resolver(texto, valoresDe(archivo, texto, modulo))
    const sinEtiquetas = resuelto.replace(/<[^>]+>/g, '')
    const ok = resuelto.includes(esperado) || sinEtiquetas.includes(esperado)
    if (!ok) fallos++
    lineas.push(`${ok ? 'OK   ' : 'FALTA'} ${archivo} :: ${esperado}`)
  }
  lineas.push(`== resumen: ${ESPERADOS.length - fallos}/${ESPERADOS.length} textos presentes ==`)

  const salida = lineas.join('\n') + '\n'
  writeFileSync(join(RAIZ, 'tests/regresion', `huella-${MODO}.txt`), salida)
  process.stdout.write(salida)
  if (fallos > 0) {
    console.error(`${fallos} texto(s) esperado(s) no encontrado(s)`)
    process.exit(1)
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
