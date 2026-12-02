import type { MetadataRoute } from 'next'
import { SITE_URL } from '@/lib/seo/jsonld'
import { listarPortafolioPublicadosAction, listarProductosTiendaVisiblesAction } from '@/lib/data/actions/public'
import { listarBitacoraAction } from '@/lib/data/actions/portafolio'

// Infraestructura SEO básica (auditoría 2026-08-15, B1/plan_seo_2026.md §1 punto 3): no existía
// ningún sitemap.xml en el repo. Rutas estáticas + dinámicas (portafolio/colecciones/bitácora)
// vía las mismas Server Actions escopadas que ya usan esas páginas — sin duplicar lógica de
// filtrado (publicado/visible). /propuesta, /cuenta y /erp quedan fuera a propósito (no son
// contenido de marketing indexable).
//
// force-dynamic (bug real encontrado en Vercel, 2026-08-16): sin esto, Next intenta prerenderizar
// este archivo en build time, lo que ejecuta las Server Actions con el DATA_IMPL del entorno de
// build. En Vercel DATA_IMPL no está seteada (cae a 'mock'), y store de datos (retirado) rechaza mock a
// propósito cuando VERCEL=1 sin ALLOW_MOCK_PREVIEW=1 (lib/data/store.ts) — tumbaba el build
// entero. Mismo motivo por el que /colecciones y /portafolio ya lo tenían.
export const dynamic = 'force-dynamic'

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [portafolio, productos, articulos] = await Promise.all([
    listarPortafolioPublicadosAction(),
    listarProductosTiendaVisiblesAction(),
    listarBitacoraAction(),
  ])

  // Landing de espacios (SEO): cada una es un servicio indexable propio. Se listan todas las
  // rutas /espacios/* existentes (mapeadas contra app/(publico)/espacios/ para no dejar ninguna
  // fuera del rastreo).
  const espaciosUrls: MetadataRoute.Sitemap = [
    { url: `${SITE_URL}/espacios`, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${SITE_URL}/espacios/cocinas-integrales-bogota`, changeFrequency: 'monthly', priority: 0.9 },
    { url: `${SITE_URL}/espacios/closets-vestidores-bogota`, changeFrequency: 'monthly', priority: 0.8 },
    { url: `${SITE_URL}/espacios/centros-de-entretenimiento`, changeFrequency: 'monthly', priority: 0.8 },
    { url: `${SITE_URL}/espacios/estudios-home-office`, changeFrequency: 'monthly', priority: 0.8 },
    { url: `${SITE_URL}/espacios/cavas-y-bares`, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${SITE_URL}/espacios/consolas-recibidores`, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${SITE_URL}/espacios/pisos-de-madera`, changeFrequency: 'monthly', priority: 0.7 },
  ]

  const estaticas: MetadataRoute.Sitemap = [
    { url: SITE_URL, changeFrequency: 'weekly', priority: 1 },
    { url: `${SITE_URL}/portafolio`, changeFrequency: 'weekly', priority: 0.9 },
    { url: `${SITE_URL}/colecciones`, changeFrequency: 'weekly', priority: 0.8 },
    { url: `${SITE_URL}/bitacora`, changeFrequency: 'weekly', priority: 0.7 },
    { url: `${SITE_URL}/como-trabajamos`, changeFrequency: 'monthly', priority: 0.8 },
    { url: `${SITE_URL}/testimonios`, changeFrequency: 'weekly', priority: 0.7 },
    { url: `${SITE_URL}/conocenos`, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${SITE_URL}/para-arquitectos`, changeFrequency: 'monthly', priority: 0.7 },
  ]

  const portafolioUrls: MetadataRoute.Sitemap = portafolio.map((p) => ({
    url: `${SITE_URL}/portafolio/${p.slug}`,
    changeFrequency: 'monthly',
    priority: 0.6,
  }))

  const productosUrls: MetadataRoute.Sitemap = productos.map((p) => ({
    url: `${SITE_URL}/colecciones/${p.id}`,
    changeFrequency: 'monthly',
    priority: 0.5,
  }))

  const bitacoraUrls: MetadataRoute.Sitemap = articulos
    .filter((a) => a.publicado)
    .map((a) => ({
      url: `${SITE_URL}/bitacora/${a.slug}`,
      changeFrequency: 'monthly',
      priority: 0.6,
    }))

  return [...espaciosUrls, ...estaticas, ...portafolioUrls, ...productosUrls, ...bitacoraUrls]
}
