// DT-06: regla de carpetas de drizzle/v3. Una migración nueva solo puede vivir en drizzle/v3/nuevas/
// (o en baseline/). La cadena histórica 0000–0040 queda permitida por lista explícita (no por patrón),
// para que un 0041 suelto o un 0040 duplicado en la raíz no se cuele.
// Uso: npx tsx lib/db/cadena-migraciones.test.ts
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const RAIZ = path.join(__dirname, '../../drizzle/v3')

/** Cadena histórica (superada, no se aplica a una base nueva). Lista explícita a propósito. */
export const HISTORIA_PERMITIDA: readonly string[] = [
  '0000_wealthy_vermin.sql',
  '0001_good_earthquake.sql',
  '0002_black_stardust.sql',
  '0003_youthful_stephen_strange.sql',
  '0004_veta_notify_trigger.sql',
  '0005_open_crystal.sql',
  '0006_add_galeria_catalogo.sql',
  '0007_curvy_trish_tilby.sql',
  '0008_talented_magus.sql',
  '0009_redundant_veda.sql',
  '0010_fresh_vision.sql',
  '0011_kanban_bidireccional.sql',
  '0012_atributos_tecnicos.sql',
  '0013_portafolio_nullable_y_catalogo_espacios.sql',
  '0014_notas_reunion_presentacion_comercial.sql',
  '0014_propuestas_versiones_item_comentario.sql',
  '0015_grupos_item.sql',
  '0016_costos_logisticos.sql',
  '0017_propuestas_versiones_nombre.sql',
  '0018_artefactos_fotos_archivos_descripcion.sql',
  '0019_catalogo_campos_ficha_tecnica.sql',
  '0020_items_variante_foto.sql',
  '0021_items_variante_ficha_tecnica.sql',
  '0022_contrato_plazo_alcance_anexo.sql',
  '0023_contrato_clausula_penalidad.sql',
  '0024_fecha_entrega_manual.sql',
  '0025_penalidad_definitiva.sql',
  '0026_declara_iva_incluido.sql',
  '0027_catalogo_acabados_marca_espacio_variante_acabados.sql',
  '0028_drop_espacio_variantes_colores.sql',
  '0029_proveedores_descripcion.sql',
  '0030_proveedor_cuentas_bancarias.sql',
  '0031_proveedores_contacto.sql',
  '0032_movimientos_financieros_proveedor.sql',
  '0033_notify_triggers_faltantes.sql',
  '0034_grupos_contenedores.sql',
  '0035_item_jornadas_leads_fks.sql',
  '0036_notify_contenedores.sql',
  '0037_plantillas_espacio.sql',
  '0038_asistente_chat.sql',
  '0039_tokens_mcp.sql',
  '0040_baseline_tablas_huerfanas.sql',
]

/** Carpetas donde sí pueden vivir archivos nuevos. `meta/` guarda documentación y el journal congelado. */
const CARPETAS_PERMITIDAS = ['nuevas', 'baseline', 'meta'] as const

/**
 * Pura: recibe las rutas relativas a drizzle/v3 (con `/` como separador) y devuelve los problemas.
 * Vacía = la regla se cumple.
 */
export function revisarRutas(rutas: readonly string[], historia: readonly string[] = HISTORIA_PERMITIDA): string[] {
  const problemas: string[] = []
  for (const ruta of rutas) {
    const partes = ruta.split('/')
    if (partes.length === 1) {
      if (!historia.includes(ruta)) {
        problemas.push(`${ruta}: archivo en la raíz de drizzle/v3/ fuera de la cadena histórica; las migraciones nuevas van en drizzle/v3/nuevas/`)
      }
      continue
    }
    if (!(CARPETAS_PERMITIDAS as readonly string[]).includes(partes[0])) {
      problemas.push(`${ruta}: carpeta "${partes[0]}" no permitida en drizzle/v3/ (solo ${CARPETAS_PERMITIDAS.join(', ')})`)
    }
  }
  return problemas
}

function listarRelativas(dir: string, prefijo = ''): string[] {
  const salida: string[] = []
  for (const entrada of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = prefijo ? `${prefijo}/${entrada.name}` : entrada.name
    if (entrada.isDirectory()) salida.push(...listarRelativas(path.join(dir, entrada.name), rel))
    else salida.push(rel)
  }
  return salida.sort()
}

function autoprueba(): void {
  // Un archivo fuera de nuevas/ o baseline/ DEBE fallar; uno en nuevas/ DEBE pasar.
  assert.deepEqual(revisarRutas(['0041_suelto.sql']).length, 1, 'un 0041 en la raíz debe fallar')
  assert.deepEqual(revisarRutas(['otra/0042_x.sql']).length, 1, 'una carpeta no permitida debe fallar')
  assert.deepEqual(revisarRutas(['nuevas/0042_x.sql']), [], 'una migración en nuevas/ debe pasar')
  assert.deepEqual(revisarRutas(['baseline/0001_linea_base_produccion.sql']), [], 'la línea base debe pasar')
  assert.equal(revisarRutas(['0040_baseline_tablas_huerfanas.sql']).length, 0, 'la historia listada pasa')
  // Un duplicado de la historia que no está listado (0040 con otro nombre) debe fallar.
  assert.equal(revisarRutas(['0040_otro_nombre.sql']).length, 1, 'un nombre de historia no listado debe fallar')
}

function run(): void {
  autoprueba()
  const rutas = listarRelativas(RAIZ)
  const problemas = revisarRutas(rutas)
  if (problemas.length > 0) {
    console.error(`cadena-migraciones.test.ts: ${problemas.length} problema(s)`)
    for (const p of problemas) console.error(`  - ${p}`)
    process.exitCode = 1
    return
  }
  // La historia listada debe existir: si alguien la renombra, la prueba lo marca.
  const faltantes = HISTORIA_PERMITIDA.filter((h) => !fs.existsSync(path.join(RAIZ, h)))
  assert.deepEqual(faltantes, [], `historia listada que no existe en disco: ${faltantes.join(', ')}`)
  console.log(`cadena-migraciones.test.ts: ok. ${rutas.length} archivos revisados, historia ${HISTORIA_PERMITIDA.length} listada.`)
}

run()
