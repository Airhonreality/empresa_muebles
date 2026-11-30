// Datos del emisor: Hermanos García González S.A.S, operadora de la marca Veta Dorada.
//
// Son datos públicos de la empresa que aparecen en documentos legales (contrato, cuenta de
// cobro) y en el sitio. NO son credenciales: no van a .env ni a la base de datos.
//
// Fuente única de estos datos. Ningún archivo de la app escribe a mano el NIT, la dirección,
// el teléfono, la cuenta bancaria ni la cédula del representante; todo se importa de acá.
//
// Las variantes de formato (p. ej. `domicilio` vs `direccionWeb`) reproducen tal cual lo que el
// cliente ve hoy en cada medio. Son la misma dirección o el mismo número escritos distinto.
// Decisión: la forma del documento legal (contrato y cuenta de cobro) es la canónica para el
// dato; los demás medios conservan su tipografía porque cambiarla alteraría lo que ve el cliente.
// Unificar la tipografía de la web es una decisión de producto aparte.

const NIT_BASE = '901421357';
const NIT_DV = '9';
const TELEFONO_DIGITOS = '3025922101'; // 10 dígitos, sin prefijo de país

const telefonoLegal = `${TELEFONO_DIGITOS.slice(0, 3)} ${TELEFONO_DIGITOS.slice(3)}`;

export const EMISOR = {
  // Razón social en la forma de los documentos legales.
  razonSocial: 'Hermanos García González S.A.S',
  // Mismo nombre en otras formas tipográficas que ya están publicadas (ver nota arriba).
  razonSocialMayusculas: 'HERMANOS GARCIA GONZALEZ SAS',
  razonSocialMayusculasPuntos: 'HERMANOS GARCIA GONZALEZ S.A.S',
  razonSocialSeo: 'Hermanos Garcia Gonzalez SAS',
  razonSocialPdf: 'Hermanos García Gonzalez SAS',

  nit: `${NIT_BASE}-${NIT_DV}`,

  // Domicilio en la forma del documento legal.
  domicilio: 'Cra 72a 71a 57, Bogotá D.C., Colombia',
  // Misma dirección en otras tipografías.
  direccionCorta: 'Cra 72a #71A 57, Bogotá',
  direccionWeb: 'Cra. 72a #71A 57, Bogotá',
  direccionPdf: 'Cra 72A 71A 57',
  direccionSeo: 'Cra 72a #71a-57',

  telefono: {
    // Documentos legales y PDF.
    legal: telefonoLegal,
    // Web (pie, botón flotante, propuesta).
    internacional: `+57 ${telefonoLegal}`,
    // Política de privacidad y JSON-LD.
    internacionalEspaciado: `+57 ${TELEFONO_DIGITOS.slice(0, 3)} ${TELEFONO_DIGITOS.slice(3, 6)} ${TELEFONO_DIGITOS.slice(6)}`,
    // Enlaces tel: y canal general de WhatsApp.
    e164: `+57${TELEFONO_DIGITOS}`,
    // Enlaces wa.me y número de WhatsApp de leads (dígitos, sin +).
    whatsapp: `57${TELEFONO_DIGITOS}`,
  },

  email: 'Vetadeoro.co@gmail.com',

  repLegal: 'Airhon Javier García Rozo',
  cc: '123.350.6023',

  banco: 'Bancolombia',
  tipoCuenta: 'Cuenta de Ahorros',
  numeroCuenta: '62700003257',
} as const;
