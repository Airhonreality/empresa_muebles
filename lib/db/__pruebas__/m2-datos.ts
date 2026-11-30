// SOLO PRUEBAS (plan M2). Datos sembrados fijos y utilidades para comparar efectos en base:
// volcado normalizado (sin ids ni marcas de tiempo) y sustitución de uuid por <uuid>.
// Nunca apunta a producción: quien lo usa conecta solo a una base efímera (verificarUrlSegura).
import type postgres from 'postgres'

export const SEMBRADO = {
  usuario: 'aaaaaaaa-0000-4000-8000-000000000001',
  conversacion: 'aaaaaaaa-0000-4000-8000-0000000000c0',
  clienteGarcia: 'aaaaaaaa-0000-4000-8000-0000000000c1',
  clienteLopez: 'aaaaaaaa-0000-4000-8000-0000000000c2',
  productoTablero: 'bbbbbbbb-0000-4000-8000-0000000000a1',
  productoBisagra: 'bbbbbbbb-0000-4000-8000-0000000000a2',
  productoAnulado: 'bbbbbbbb-0000-4000-8000-0000000000a3',
  cuentaCaja: 'cccccccc-0000-4000-8000-0000000000a1',
  cuentaBanco: 'cccccccc-0000-4000-8000-0000000000a2',
  proyecto: 'dddddddd-0000-4000-8000-0000000000a1',
  espacio: 'eeeeeeee-0000-4000-8000-0000000000a1',
}

/** Instante fijo para todas las pruebas de equivalencia (códigos de cotización y vencimientos). */
export const AHORA = new Date('2026-11-29T15:00:00.000Z')

/** Siembra la base con clientes, catálogo, cuentas, una cotización con un espacio y una conversación. */
export async function sembrar(cliente: postgres.Sql): Promise<void> {
  await cliente`INSERT INTO usuarios (id, email, tipo, rol_empleado, nombre) VALUES
    (${SEMBRADO.usuario}, 'm2-admin@prueba.test', 'empleado', 'admin', 'Prueba M2')`
  await cliente`INSERT INTO clientes (id, nombre, documento) VALUES
    (${SEMBRADO.clienteGarcia}, 'Garcia Prueba', '1001'),
    (${SEMBRADO.clienteLopez}, 'Lopez Prueba', '2002')`
  await cliente`INSERT INTO productos_catalogo (id, sku, descripcion, precio_publico, categoria_comercial, unidad_medida, anulado) VALUES
    (${SEMBRADO.productoTablero}, 'M2-TAB-1', 'Tablero melamina blanco', 45000, 'Tableros', 'm2', false),
    (${SEMBRADO.productoBisagra}, 'M2-BIS-1', 'Bisagra cierre suave', 3500, 'Herrajes', 'ud', false),
    (${SEMBRADO.productoAnulado}, 'M2-OLD-1', 'Tablero antiguo', 1000, 'Tableros', 'm2', true)`
  await cliente`INSERT INTO cuentas_financieras (id, nombre, tipo, saldo_actual) VALUES
    (${SEMBRADO.cuentaCaja}, 'Caja general', 'caja', 1000000),
    (${SEMBRADO.cuentaBanco}, 'Banco', 'banco', 5000000)`
  await cliente`INSERT INTO proyectos (id, cliente_id, nombre_proyecto, codigo, estado, created_at) VALUES
    (${SEMBRADO.proyecto}, ${SEMBRADO.clienteGarcia}, 'Cocina Garcia', 'COT-2026-11-01-01', 'cotizado', '2026-11-01T10:00:00Z')`
  await cliente`INSERT INTO espacio_variantes (id, proyecto_id, nombre_espacio, tipo_espacio, activa, orden) VALUES
    (${SEMBRADO.espacio}, ${SEMBRADO.proyecto}, 'Cocina principal', 'cocina', true, 1)`
  await cliente`INSERT INTO items_variante (variante_id, catalogo_id, cantidad, precio_unitario, total_linea) VALUES
    (${SEMBRADO.espacio}, ${SEMBRADO.productoTablero}, 2, 45000, 90000),
    (${SEMBRADO.espacio}, ${SEMBRADO.productoBisagra}, 4, 3500, 14000)`
  await cliente`INSERT INTO conversaciones_asistente (id, usuario_id) VALUES (${SEMBRADO.conversacion}, ${SEMBRADO.usuario})`
}

/** Tablas que cuentan como efecto de las operaciones del asistente. */
export const TABLAS_EFECTO = [
  'clientes',
  'productos_catalogo',
  'cuentas_financieras',
  'movimientos_financieros',
  'proyectos',
  'espacio_variantes',
  'items_variante',
  'propuestas_asistente',
  'procedencia_asistente',
] as const

/** Columnas de marca de tiempo: cambian entre ejecuciones y no son efecto de negocio. */
const COLUMNAS_TEMPORALES = new Set(['created_at', 'updated_at', 'creada_en', 'creado_en', 'vence_en', 'resuelta_en'])

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g

/** Cualquier uuid se reemplaza por <uuid>: los generados por la base no se pueden comparar entre ejecuciones. */
export function sinUuid<T>(valor: T): T {
  return JSON.parse(JSON.stringify(valor).replace(UUID, '<uuid>')) as T
}

/**
 * Volcado de efectos: una lista ordenada de filas por tabla, sin columnas temporales ni ids generados.
 * La procedencia se compara por número de filas: la versión anterior guarda `tipo` = nombre de la operación y la
 * nueva guarda el tipo de entidad (decisión M1, tabla compartida). Lo que cuenta es que el mismo número de ids
 * quede vigente; el tipo se revisa al cablear el chat en M3.
 */
export async function volcar(cliente: postgres.Sql): Promise<Record<string, string[]>> {
  const salida: Record<string, string[]> = {}
  for (const tabla of TABLAS_EFECTO) {
    const filas = await cliente.unsafe<{ j: Record<string, unknown> }[]>(`SELECT row_to_json(t)::jsonb AS j FROM ${tabla} t`)
    if (tabla === 'procedencia_asistente') {
      salida[tabla] = [`filas:${filas.length}`]
      continue
    }
    salida[tabla] = filas
      .map((f) => {
        const limpia: Record<string, unknown> = {}
        for (const [k, v] of Object.entries(f.j)) if (!COLUMNAS_TEMPORALES.has(k)) limpia[k] = v
        return JSON.stringify(sinUuid(limpia))
      })
      .sort()
  }
  return salida
}
