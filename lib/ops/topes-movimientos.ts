// lib/ops/topes-movimientos.ts
// Lectura de los topes de movimiento y lote desde configuracion_asistente (clave `topes_movimientos`).
// Falla CERRADO: si la clave no existe o no cumple el esquema, la operación se rechaza con un mensaje claro.
// Se lee al usar (dentro de proponer o aplicar), con la conexión recibida: base o transacción.
import { eq } from 'drizzle-orm'
import * as s from '@/lib/db/schema'
import { CLAVE_TOPES_MOVIMIENTOS, esquemaTopesMovimientos, type TopesMovimientos } from '../validacion/topes-movimientos'
import type { Ejecutor } from './repositorio'
import { ConfiguracionInvalida } from './errores'

export async function leerTopesMovimientos(ex: Ejecutor): Promise<TopesMovimientos> {
  const [fila] = await ex
    .select({ valor: s.configuracionAsistente.valor })
    .from(s.configuracionAsistente)
    .where(eq(s.configuracionAsistente.clave, CLAVE_TOPES_MOVIMIENTOS))
  if (!fila) {
    throw new ConfiguracionInvalida(
      'Falta el tope de movimientos. Configúralo en Configuración del asistente (Topes de movimientos) antes de registrar movimientos o lotes.',
    )
  }
  const validado = esquemaTopesMovimientos.safeParse(fila.valor)
  if (!validado.success) {
    throw new ConfiguracionInvalida(
      `El tope de movimientos guardado no es válido (${validado.error.issues[0]?.message ?? 'revisa los valores'}). Corrígelo en Configuración del asistente.`,
    )
  }
  return validado.data
}
