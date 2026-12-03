// Instala en la base LOCAL DESECHABLE de pruebas los triggers de reactividad (LISTEN/NOTIFY)
// que `drizzle-kit push` NO crea: los triggers viven en migraciones SQL escritas a mano
// (drizzle/v3/*.sql), no en lib/db/schema.ts. Sin ellos, un cambio en la base no emite
// NOTIFY 'veta_changes' y el long-poll de reactividad nunca se despierta (el caso f de
// tests/e2e/plantillas.spec.ts falla por eso).
//
// Qué instala (SOLO función y triggers; no aplica ninguna otra sentencia de esas migraciones):
//   1. Función notify_veta_change() (de drizzle/v3/0004_veta_notify_trigger.sql): emite
//      pg_notify('veta_changes', 'tabla:OP') en cada INSERT/UPDATE/DELETE.
//   2. Trigger veta_notify_trigger AFTER INSERT OR UPDATE OR DELETE FOR EACH ROW, en 75 tablas:
//        - 64 de 0004_veta_notify_trigger.sql
//        -  8 de 0033_notify_triggers_faltantes.sql
//        -  1 de 0036_notify_contenedores.sql (contenedores_descriptivos)
//        -  2 de 0030_proveedor_cuentas_bancarias.sql (bancos, proveedor_cuentas_bancarias)
//      Todas existen en lib/db/schema.ts (verificado al escribir este script).
//
// Idempotente: CREATE OR REPLACE FUNCTION y DROP TRIGGER IF EXISTS antes de cada CREATE TRIGGER.
// Todo corre en una sola transacción: si algo falla, no queda la base a medio instalar.
//
// Guard: solo acepta postgres://…@localhost|127.0.0.1:55432/muebles_test. Cualquier otra URL se
// rechaza ANTES de conectar. No lee .env.local ni ningún otro archivo: la URL llega solo por el
// entorno del comando.
//
// Uso:
//   DATABASE_URL='postgres://test:test@localhost:55432/muebles_test' npx tsx scripts/test-local-setup.ts
//
// Requiere que la base ya tenga las tablas (drizzle-kit push desde lib/db/schema.ts).

import postgres from 'postgres'

const url = process.env.DATABASE_URL
if (!url) {
  console.error('SETUP LOCAL BLOQUEADO: DATABASE_URL no definida.')
  process.exit(1)
}

let parsed: URL
try {
  parsed = new URL(url)
} catch {
  console.error('SETUP LOCAL BLOQUEADO: DATABASE_URL no es una URL válida.')
  process.exit(1)
}
const esLocal =
  (parsed.protocol === 'postgres:' || parsed.protocol === 'postgresql:') &&
  (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') &&
  parsed.port === (process.env.TEST_DB_PORT ?? '55432') &&
  parsed.pathname.replace(/^\//, '') === 'muebles_test'
if (!esLocal) {
  console.error('SETUP LOCAL BLOQUEADO: la URL no es la base local de pruebas (localhost:55432/muebles_test).')
  process.exit(1)
}

// Tablas por migración de origen (ver encabezado). Los nombres se verifican contra schema.ts.
const TABLAS_0004 = [
  'roles', 'personas', 'personas_roles', 'leads', 'contratos', 'espacio_variantes', 'hitos_pago',
  'portfolio_publico', 'imagenes_portfolio', 'items_variante', 'espacios_artefactos',
  'cuentas_financieras', 'movimientos_financieros', 'obligaciones_pendientes', 'clientes',
  'proveedores', 'ordenes_trabajo', 'pedidos_web', 'tareas_produccion', 'usuarios',
  'productos_catalogo', 'proyectos', 'proyectos_estados_historial', 'parametros',
  'parametros_historial', 'eventos', 'procedencia', 'audit_logs', 'cronogramas',
  'cronograma_etapas', 'desfases_cronograma', 'checks_produccion', 'novedades_criticas',
  'comunicaciones_progreso', 'schemas_proyecto', 'bom_material', 'verificaciones', 'retomas',
  'cambios_contrato', 'modulos', 'estimaciones', 'ordenes_compra', 'items_orden_compra',
  'recepciones_material', 'herramientas', 'registros_gate_caja', 'cuentas_cobro_proveedor',
  'citaciones_calidad', 'reprocesos', 'instalaciones', 'actas_entrega', 'casos_garantia',
  'citas_garantia', 'categorias', 'productos_tienda', 'productos_tienda_componentes',
  'catalogo_acabados', 'catalogo_producto_acabados', 'acabados_muestras', 'portafolio',
  'testimonios', 'modulos_artefactos', 'documentos_proyecto', 'bitacora_articulos',
]
// 0033: tablas agregadas después de 0004 (atributos, catálogo de espacios, propuestas, renders, etc.).
const TABLAS_0033 = [
  'atributos_tecnicos', 'catalogo_espacios_arquitectonicos', 'espacio_variante_acabados',
  'eventos_conversion_offline', 'grupos_item', 'notas_reunion', 'propuestas_versiones',
  'renders_conceptuales',
]
// 0036: tabla descriptiva compartida (contenedores de espacio, Fase 2).
const TABLAS_0036 = ['contenedores_descriptivos']
// 0030: cuentas bancarias de proveedor.
const TABLAS_0030 = ['bancos', 'proveedor_cuentas_bancarias']

const TABLAS = [...TABLAS_0004, ...TABLAS_0033, ...TABLAS_0036, ...TABLAS_0030]

const FUNCION_NOTIFY = `
CREATE OR REPLACE FUNCTION notify_veta_change() RETURNS trigger AS $$
BEGIN
  PERFORM pg_notify('veta_changes', TG_TABLE_NAME || ':' || TG_OP);
  RETURN NULL;
END;
$$ LANGUAGE plpgsql`

async function main() {
  const sql = postgres(url as string, { prepare: false, max: 1 })
  try {
    await sql.begin(async (tx) => {
      // Falla explícita si falta alguna tabla: significa que no se corrió drizzle-kit push.
      const existentes = await tx<{ table_name: string }[]>`
        SELECT table_name FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = ANY(${TABLAS})`
      const set = new Set(existentes.map((r) => r.table_name))
      const faltantes = TABLAS.filter((t) => !set.has(t))
      if (faltantes.length > 0) {
        throw new Error(`faltan tablas (correr drizzle-kit push antes): ${faltantes.join(', ')}`)
      }

      await tx.unsafe(FUNCION_NOTIFY)

      for (const tabla of TABLAS) {
        // DROP IF EXISTS antes del CREATE: re-ejecutar el script no duplica ni rompe triggers.
        await tx.unsafe(`DROP TRIGGER IF EXISTS veta_notify_trigger ON "${tabla}"`)
        await tx.unsafe(
          `CREATE TRIGGER veta_notify_trigger AFTER INSERT OR UPDATE OR DELETE ON "${tabla}" ` +
            `FOR EACH ROW EXECUTE FUNCTION notify_veta_change()`,
        )
      }
    })

    const [conteo] = await sql<{ triggers: number }[]>`
      SELECT count(*)::int AS triggers FROM information_schema.triggers
      WHERE trigger_name = 'veta_notify_trigger'`
    console.log(`Setup local OK: función notify_veta_change() y ${conteo.triggers} triggers veta_notify_trigger.`)
  } finally {
    await sql.end()
  }
}

main().catch((error) => {
  console.error('Setup local falló:', error instanceof Error ? error.message : error)
  process.exit(1)
})
