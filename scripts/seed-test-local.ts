// Semilla mínima y determinista para la base LOCAL DESECHABLE de pruebas (Postgres en Docker).
// Usa IDs fijos: los tests e2e pueden referenciar estas filas por id.
// Idempotente: ON CONFLICT DO NOTHING en cada fila.
//
// Guard: solo acepta host localhost/127.0.0.1, puerto 55432 y base muebles_test.
// Cualquier otra URL (Neon, producción, etc.) se rechaza antes de conectar.
//
// Uso (la URL se pasa solo en el entorno del comando, nunca en archivos):
//   DATABASE_URL='postgres://test:test@localhost:55432/muebles_test' npx tsx scripts/seed-test-local.ts
//
// Datos sembrados:
//   - usuario empleado admin@dev.local / dev-local (rol admin) — mismas credenciales demo que tests/e2e/auth.setup.ts
//   - cliente, proyecto con un espacio (espacio_variantes) y 2 ítems (items_variante)
//   - 2 productos de catálogo: uno con precio_publico, otro sin precio

import postgres from 'postgres'
import { hashPassword } from '../lib/auth/hash'

const url = process.env.DATABASE_URL
if (!url) {
  console.error('SEED LOCAL BLOQUEADO: DATABASE_URL no definida.')
  process.exit(1)
}
const parsed = new URL(url)
const esLocal =
  (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') &&
  parsed.port === (process.env.TEST_DB_PORT ?? '55432') &&
  parsed.pathname.replace(/^\//, '') === 'muebles_test'
if (!esLocal) {
  console.error('SEED LOCAL BLOQUEADO: la URL no es la base local de pruebas (localhost:55432/muebles_test).')
  process.exit(1)
}

// IDs fijos (UUID v4 válidos, deterministas).
const ID = {
  admin: '00000000-0000-4000-8000-000000000001',
  cliente: '00000000-0000-4000-8000-000000000101',
  proyecto: '00000000-0000-4000-8000-000000000201',
  espacio: '00000000-0000-4000-8000-000000000301',
  prodConPrecio: '00000000-0000-4000-8000-000000000401',
  prodSinPrecio: '00000000-0000-4000-8000-000000000402',
  itemA: '00000000-0000-4000-8000-000000000501',
  itemB: '00000000-0000-4000-8000-000000000502',
} as const

async function main() {
  const sql = postgres(url as string, { prepare: false, max: 1 })
  try {
    const passwordHash = await hashPassword('dev-local')

    await sql`
      INSERT INTO usuarios (id, email, password_hash, tipo, rol_empleado, nombre, activo)
      VALUES (${ID.admin}, 'admin@dev.local', ${passwordHash}, 'empleado', 'admin', 'Admin de Pruebas', true)
      ON CONFLICT (id) DO NOTHING`

    await sql`
      INSERT INTO clientes (id, nombre, documento, telefono, email, domicilio)
      VALUES (${ID.cliente}, 'Cliente de Pruebas', '1000000001', '3000000000', 'cliente@test.local', 'Calle de Prueba 1')
      ON CONFLICT (id) DO NOTHING`

    // proyectos.codigo (t-150) no está en la cadena de migraciones drizzle/v3 (ver drift en el reporte
    // de la tarea): se inserta solo si la columna existe, para que la semilla funcione en ambos casos.
    const [tieneCodigo] = await sql`
      SELECT EXISTS (SELECT 1 FROM information_schema.columns
                     WHERE table_name = 'proyectos' AND column_name = 'codigo') AS existe`
    if (tieneCodigo.existe) {
      await sql`
        INSERT INTO proyectos (id, codigo, cliente_id, nombre_proyecto, estado)
        VALUES (${ID.proyecto}, 'COT-TEST-0001', ${ID.cliente}, 'Proyecto de Pruebas', 'borrador')
        ON CONFLICT (id) DO NOTHING`
    } else {
      await sql`
        INSERT INTO proyectos (id, cliente_id, nombre_proyecto, estado)
        VALUES (${ID.proyecto}, ${ID.cliente}, 'Proyecto de Pruebas', 'borrador')
        ON CONFLICT (id) DO NOTHING`
    }

    await sql`
      INSERT INTO espacio_variantes (id, proyecto_id, nombre_espacio, nombre_variante, activa)
      VALUES (${ID.espacio}, ${ID.proyecto}, 'Cocina de Pruebas', 'Inicial', true)
      ON CONFLICT (id) DO NOTHING`

    await sql`
      INSERT INTO productos_catalogo (id, sku, descripcion, tipo, unidad_medida, precio_directo, precio_publico)
      VALUES
        (${ID.prodConPrecio}, 'TEST-PROD-001', 'Producto de prueba con precio', 'mueble', 'ud', 150000, 200000),
        (${ID.prodSinPrecio}, 'TEST-PROD-002', 'Producto de prueba sin precio', 'mueble', 'ud', NULL, NULL)
      ON CONFLICT (id) DO NOTHING`

    await sql`
      INSERT INTO items_variante (id, variante_id, catalogo_id, cantidad, precio_unitario, total_linea)
      VALUES
        (${ID.itemA}, ${ID.espacio}, ${ID.prodConPrecio}, 1, 200000, 200000),
        (${ID.itemB}, ${ID.espacio}, ${ID.prodSinPrecio}, 2, 0, 0)
      ON CONFLICT (id) DO NOTHING`

    const conteo = await sql`
      SELECT
        (SELECT count(*) FROM usuarios WHERE id = ${ID.admin})::int AS usuarios,
        (SELECT count(*) FROM clientes WHERE id = ${ID.cliente})::int AS clientes,
        (SELECT count(*) FROM proyectos WHERE id = ${ID.proyecto})::int AS proyectos,
        (SELECT count(*) FROM espacio_variantes WHERE id = ${ID.espacio})::int AS espacios,
        (SELECT count(*) FROM productos_catalogo WHERE id IN (${ID.prodConPrecio}, ${ID.prodSinPrecio}))::int AS productos,
        (SELECT count(*) FROM items_variante WHERE id IN (${ID.itemA}, ${ID.itemB}))::int AS items`
    console.log('Semilla local OK:', conteo[0])
  } finally {
    await sql.end()
  }
}

main().catch((error) => {
  console.error('Semilla local falló:', error instanceof Error ? error.message : error)
  process.exit(1)
})
