// Anti-spam del formulario público de leads (DT-SEC-1). Pura: sin base de datos ni React.
//
// Honeypot: el formulario incluye un campo oculto fuera de pantalla con name="sitio_web" que
// un humano nunca llena. Si el servidor lo recibe con contenido, es un bot: se responde el
// error genérico y NO se escribe nada (ni lead, ni cliente, ni proyecto).
//
// Riesgo residual aceptado (no mitigado aquí): no hay límite de peticiones por IP. Hacerlo
// bien exige un almacén compartido entre instancias (tabla o Redis), que requiere migración
// y checkpoint del Supervisor. Ver arnes/planes/evidencia/DT-SEC-1.md.

export const CAMPO_HONEYPOT = 'sitio_web'

export const RESPUESTA_ENVIO_RECHAZADO = {
  success: false,
  error: 'No pudimos registrar la solicitud. Intenta de nuevo.',
} as const

/** true si el envío trae contenido en el campo honeypot (señal de bot). */
export function esEnvioHoneypot(input: unknown): boolean {
  if (typeof input !== 'object' || input === null) return false
  const valor = (input as Record<string, unknown>)[CAMPO_HONEYPOT]
  if (valor === undefined || valor === null) return false
  return String(valor).trim() !== ''
}
