// lib/ops/__pruebas__/operaciones-prueba.ts
// SOLO PRUEBAS. Dos operaciones de prueba del núcleo (una lectura y una escritura con propuesta). No están
// en el registro de producción (lib/ops/registro.ts, OPERACIONES): las pruebas las pasan explícitamente.
import { z } from 'zod'
import { sql } from 'drizzle-orm'
import { definir } from '../definir'
import type { Ejecutor } from '../repositorio'

export const ID_CLIENTE_PRUEBA = '0a0a0a0a-0000-4000-8000-00000000c001'

/** Contadores de invocación de la escritura de prueba. Las pruebas los leen para demostrar idempotencia. */
export const CONTADORES_PRUEBA = { proponer: 0, aplicar: 0 }

/** Lectura: devuelve un cliente cuando el texto es PRUEBA, y registra su procedencia. */
export const lecturaPrueba = definir({
  nombre: 'prueba.buscar',
  dominio: 'prueba',
  descripcion: 'Operación de prueba.',
  tipo: 'lectura',
  permiso: 'clientes:leer',
  superficies: ['ui', 'chat'],
  produce: ['clientes'],
  entrada: z.object({ texto: z.string().min(1).max(60) }),
  salida: z.object({ resultados: z.array(z.object({ id: z.uuid(), etiqueta: z.string() })) }),
  ejecutar: async (entrada, ctx) => {
    if (entrada.texto !== 'PRUEBA') return { resultados: [] }
    await ctx.producir('clientes', ID_CLIENTE_PRUEBA)
    return { resultados: [{ id: ID_CLIENTE_PRUEBA, etiqueta: 'Cliente de prueba' }] }
  },
})

/**
 * Escritura: guarda una nota para un cliente. Exige que el cliente venga de una búsqueda reciente
 * (consume). `aplicar` ejecuta una sentencia dentro de la transacción de la confirmación; si el texto es
 * FALLA, aplicar lanza para probar que la propuesta queda fallida.
 */
export const escrituraPrueba = definir({
  nombre: 'prueba.nota',
  dominio: 'prueba',
  descripcion: 'Operación de prueba.',
  tipo: 'escritura',
  permiso: 'clientes:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['clientes'],
  entrada: z.object({ clienteId: z.uuid(), texto: z.string().min(1).max(200) }),
  salida: z.object({ ok: z.literal(true) }),
  proponer: async (entrada) => {
    CONTADORES_PRUEBA.proponer += 1
    return { resumen: `Nota para el cliente: ${entrada.texto}`, payload: entrada }
  },
  aplicar: async (payload: unknown, tx: Ejecutor) => {
    CONTADORES_PRUEBA.aplicar += 1
    const datos = payload as { texto: string }
    if (datos.texto === 'FALLA') throw new Error('falla de prueba al aplicar')
    await tx.execute(sql`SELECT 1`)
    return { ok: true as const }
  },
})
