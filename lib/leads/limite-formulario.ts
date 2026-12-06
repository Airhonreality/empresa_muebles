// Límite de envíos del formulario público por IP (anti-abuso, migración 0050).
//
// Reglas: máximo 5 envíos por ventana de 10 minutos y 20 por día, por IP. Cada intento cuenta,
// también los rechazados, así un bot persistente sigue bloqueado. La IP nunca se guarda en claro:
// solo su HMAC con SESSION_SECRET.
//
// Falla abierta: si la base o el secreto no están disponibles, se permite el envío y se registra
// el error. Un fallo del límite no debe impedir que entre un cliente real.
import { createHmac, randomInt } from 'node:crypto'
import { and, eq, gte, lt, sql } from 'drizzle-orm'
import { db } from '@/lib/db/client'
import * as s from '@/lib/db/schema'

export const LIMITE_FORMULARIO = {
  ventanaMs: 10 * 60 * 1000,
  maxPorVentana: 5,
  ventanaDiaMs: 24 * 60 * 60 * 1000,
  maxPorDia: 20,
} as const

/** Lector de cabeceras mínimo (compatible con Headers de Next y con pruebas). */
export interface LectorCabeceras {
  get(nombre: string): string | null
}

/**
 * IP del cliente. En Vercel `x-vercel-forwarded-for` y `x-real-ip` las fija la plataforma; el
 * primer valor de `x-forwarded-for` es falsificable, así que va al final como último recurso.
 */
export function extraerIp(cabeceras: LectorCabeceras): string | null {
  const candidatos = [
    cabeceras.get('x-vercel-forwarded-for'),
    cabeceras.get('x-real-ip'),
    cabeceras.get('x-forwarded-for')?.split(',')[0],
  ]
  for (const c of candidatos) {
    const ip = c?.trim()
    if (ip) return ip
  }
  return null
}

/** HMAC-SHA256 de la IP con el secreto de sesión. Sin secreto no se puede hashear: lanza. */
export function hashearIp(ip: string, secreto: string | undefined): string {
  if (!secreto || secreto.length < 32) throw new Error('SESSION_SECRET ausente o demasiado corta para hashear IPs')
  return createHmac('sha256', secreto).update(ip).digest('hex')
}

/** Decisión pura: ¿el envío cabe en los límites de ventana y de día? (cuentas incluyen este intento) */
export function decidirLimite(cuentaVentana: number, cuentaDia: number): boolean {
  return cuentaVentana <= LIMITE_FORMULARIO.maxPorVentana && cuentaDia <= LIMITE_FORMULARIO.maxPorDia
}

/** Inicio de la ventana de 10 minutos que contiene `ahora`. */
export function inicioVentana(ahora: Date): Date {
  return new Date(Math.floor(ahora.getTime() / LIMITE_FORMULARIO.ventanaMs) * LIMITE_FORMULARIO.ventanaMs)
}

/**
 * Registra un intento de la IP y devuelve si se acepta. Atómico por ventana (INSERT … ON CONFLICT).
 * Falla abierta: ante cualquier error devuelve true y registra en logs.
 */
export async function registrarIntentoFormulario(
  ip: string | null,
  ahora: Date,
  secreto: string | undefined = process.env.SESSION_SECRET,
): Promise<boolean> {
  if (!ip) return true
  try {
    const ipHash = hashearIp(ip, secreto)
    const ventana = inicioVentana(ahora)
    const [fila] = await db
      .insert(s.limiteFormularioPublico)
      .values({ ipHash, ventana: ventana.toISOString(), cuenta: 1 })
      .onConflictDoUpdate({
        target: [s.limiteFormularioPublico.ipHash, s.limiteFormularioPublico.ventana],
        set: { cuenta: sql`${s.limiteFormularioPublico.cuenta} + 1` },
      })
      .returning({ cuenta: s.limiteFormularioPublico.cuenta })

    const desde = new Date(ahora.getTime() - LIMITE_FORMULARIO.ventanaDiaMs).toISOString()
    const [dia] = await db
      .select({ total: sql<number>`coalesce(sum(${s.limiteFormularioPublico.cuenta}), 0)::int` })
      .from(s.limiteFormularioPublico)
      .where(and(eq(s.limiteFormularioPublico.ipHash, ipHash), gte(s.limiteFormularioPublico.ventana, desde)))

    // Limpieza ocasional de ventanas viejas (1 de cada 50 intentos), sin cron.
    if (randomInt(50) === 0) {
      const antes = new Date(ahora.getTime() - 2 * LIMITE_FORMULARIO.ventanaDiaMs).toISOString()
      await db.delete(s.limiteFormularioPublico).where(lt(s.limiteFormularioPublico.ventana, antes))
    }

    return decidirLimite(fila?.cuenta ?? 1, dia?.total ?? 1)
  } catch (error) {
    console.error('Límite del formulario no disponible; se permite el envío:', error)
    return true
  }
}
