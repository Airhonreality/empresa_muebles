# Estado — Línea de Demanda

Progreso de la línea de demanda (captación, conversión, marca). Ver `plan_demanda.md` para el plan vigente (Bloques A-F) y `plan_estructura_sitio_publico.md` para el entregable de pantallas.

---

## Campaña Pisos de Madera — negativas `piso`/`pisos` retiradas — 2026-11-26

- La campaña activa `Búsqueda – Pisos de Madera – Bogotá 9194e667` (ID `24429621538`, cuenta `9759491517`) tenía las negativas de frase `"pisos"` y `"piso"`, que bloqueaban toda la búsqueda (0 impresiones).
- Se eliminaron por SDK (`CampaignCriterionService.mutate`, operación remove) con autorización explícita del Supervisor. Verificado: 0 negativas `piso`/`pisos` restantes.
- Origen corregido en `scripts/crear_campana_pisos_madera.py` y en `03_campana_pisos_madera/palabras_clave_negativas.txt`.
- **Pendiente:** confirmar impresiones en 24–48 h (al cierre no había métricas en los últimos 7 días). Los scripts `crear_campana_sdk.py` y `crear_campana_rest.py` tienen las mismas negativas y no deben reutilizarse sin revisar.

---

## Cambio de dominio `vetadeoro.co` → `vetadorada.co` — 2026-10-23

**Hechos (reportados por el Supervisor, Javier):**
- Se compró el dominio **`vetadorada.co`** hoy (2026-10-23).
- En Vercel, **`vetadeoro.co` quedó con redirección permanente (301) hacia `vetadorada.co`**.
- Los destinos de los **2 anuncios de Google Ads de cocinas** se actualizaron a la página de cocinas del sitio nuevo.
- Marca ya resuelta desde el 2026-08-19 (Perfil de Empresa renombrado a "Veta Dorada").
- El **mapa de redirecciones 301 del Wix legacy** que estaba pendiente se hizo el mismo 2026-08-29 (confirmado por Javier; el repo solo tiene el redirect urgente `/cocinas` en `next.config.ts` — ubicación exacta del resto del mapa por confirmar).

**Cómo se tomó la decisión (queda registrado, sin maquillarlo):** la regla del plan era secuenciar y esperar **4-8 semanas de métricas estables** antes de mover el dominio. Se cumplieron las 8 semanas desde el corte del 2026-08-29, **pero la mudanza se hizo sin haber corrido el análisis de métricas** que esa regla exigía. La razón de la decisión fue **experiencia empírica del Supervisor**: los leads subieron notablemente durante casi 2 meses de operación del sitio nuevo. No es un informe; es una lectura de campo. Ver `plan_demanda.md` §1 y §3.

**Corte de métricas registrado (se hará después, por ahora queda escrito):** el análisis de Ads/analítica debe cortarse **hasta hoy, 2026-10-23**, y leerse en **tres tramos sin mezclar**:
1. Histórico **27-mar → 21-ago** (ya analizado, no se toca).
2. Post-relanzamiento **29-ago → 22-oct** (≈8 semanas sobre dominio viejo). Este es el tramo que faltaba y que valida (o refuta) la subida de leads.
3. **Desde 2026-10-23**: dominio nuevo, sin datos todavía — tramo nuevo, con su propia regla de corte.

**Código ajustado hoy (para terminar la actualización):** `SITE_URL` en `lib/seo/jsonld.ts` → `https://www.vetadorada.co`; `metadataBase` en `app/layout.tsx` → `https://www.vetadorada.co` (fallback, sobreescribible con `NEXT_PUBLIC_SITE_URL`); dominio en el pie de PDF (`lib/pdf/cotizacion.ts`) y en `scripts/bootstrap-admin-produccion.ts`. Esto propaga canonical, JSON-LD, `robots.txt`, `sitemap.xml`, OG y `llms.txt`.

**Pendientes que NO son de código (requieren a Javier en navegador):**
- **Search Console:** añadir `vetadorada.co` como propiedad nueva, enviar `sitemap.xml`, y hacer **Change of Address** desde la propiedad antigua. Dejar la propiedad antigua viva para monitorear el 301.
- **GA4:** editar el *Data Stream* de la propiedad existente (no crear una nueva) para actualizar la URL a `vetadorada.co`. Verificar con Tag Assistant que las conversiones (clic WhatsApp / envío de formulario) siguen disparando en el dominio nuevo.
- **Google Business Profile:** actualizar la URL del sitio a `vetadorada.co`.
- **Ads:** además del Final URL, revisar *display URL*, sitelinks/extensiones y que las conversiones sigan registrando en el dominio nuevo.
- **Dominio viejo:** mantener `vetadeoro.co` registrado y con el 301 indefinidamente (no dejar que expire).

**Riesgo a monitorear:** los hits al dominio viejo sobre rutas legacy hacen **2 saltos** (`vetadeoro.co/cocinas` → `vetadorada.co/cocinas` → `/espacios/...`). Aceptable, pero conviene revisar en Search Console que no aparezcan como "soft 404" ni cadenas problemáticas.

---

## Relanzamiento 2026-08-29 — sitio V3 en producción + ciclo de Ads reanudado

**El sitio V3 se lanzó a producción el 2026-08-28** (ver `arnes/estado.md`, entrada "CORTE DE PRODUCCIÓN DEL SITIO PÚBLICO"). Al día siguiente, **2026-08-29, se reanudó el ciclo de pago de Google Ads** ya corriendo sobre el sitio nuevo — no sobre Wix ni sobre una preview. Configuración reportada por el Supervisor: presupuesto **$1.122 COP/día**, CPA objetivo **$7.200 COP**, grupo de anuncios **Cocinas** activo, dirección directa a la landing de cocinas. Detalle completo, incluyendo lo pendiente de verificar, en `archivo/Ads_hisotrico_agosto_2026/RELANZAMIENTO_29_AGOSTO_2026.md`.

**Regla dura para el próximo análisis de Ads:** cortar en 2026-08-29 — no mezclar la data histórica (27 marzo–21 agosto, ver `archivo/parametros_auditoria_ads_agosto_2026.md` y `REPORTE_EJECUCION_Y_OPTIMIZACION_21_AGOSTO_2026.md`) con el rendimiento posterior al relanzamiento, porque cambiaron a la vez el sitio de destino y los parámetros de puja.

**Gap detectado el mismo día (auditoría SEO ad-hoc):** no existía mapa de redirecciones 301 del Wix legacy (3 años de trayectoria del dominio) hacia las rutas nuevas de V3. Con el ciclo de Ads reanudado el mismo día, se prioriza como urgente el redirect `/cocinas → /espacios/cocinas-integrales-bogota` (la ruta legacy devolvía 404 en producción antes del fix). El Supervisor confirma tener acceso al Wix antiguo para completar el resto del mapa — pendiente el listado completo de URLs legacy.

---

## Línea de demanda: captación, conversión y sistema de marca (2026-08-03) — t-034, `esperando_humano`

Se abrió la línea que atacaba la restricción #2 del negocio (demanda, ratio 4:1), documentada desde el mapeo y sin dueño: las 33 tareas del ledger eran todas técnicas. **Objetivo del Supervisor:** *más leads cualificados reales → más ventas → el departamento de diseño comercial visitando clientes en forma.*

**El marco pasó por dos correcciones del Supervisor antes de estabilizarse. Las dos valen como lección de método:**

1. **Recorte.** La v1 proponía un programa de investigación de mercados de 4 fases (JTBD, ZMET, sondas culturales, rejilla de repertorio, semiótica, diseño especulativo). El Supervisor lo cortó: *"es trabajo no requerido; el focus real es tomar lo que ya hay, organizarlo y darle mejora y estabilidad pro, no iniciar una nueva línea de investigación de mercados cuando los ads están produciendo leads."* → **§2.D obliga al abanico ancho de consultor, pero no exime de la pregunta previa: ¿el problema es de desconocimiento o de ejecución?** Este negocio ya sabe quién es su cliente. Su problema es de instrumentación.
2. **Sobrecorrección del asesor.** La v2 se fue al otro extremo y redujo todo a embudo y cualificación. El Supervisor lo señaló: *"se están centrando solo en el aspecto de una métrica y cualificación... me falta el plan de diagnóstico real sobre el sitio web, contenido, flow comercial, flow captación, organización del sistema de marca, tono."* → **"No es investigación de mercado" NO significa "solo métricas de embudo".** Diagnosticar el sitio, el contenido, el flujo comercial y la marca **propios** es exactamente "tomar lo que ya hay y organizarlo". Cabía desde el principio.

**Estructura final (v3): seis ramas paralelas, no fases.** R1 captación · R2 sitio y contenido · R3 lead y cualificación · R4 flujo comercial · R5 sistema de marca y tono · R6 ad management agentivo. **R6 desbloqueada 2026-11-02:** `t-110` completada y credenciales de Google Ads en Infisical. R6 sigue supeditada a verdad de terreno (H1/H2/H3/H5): sin `gclid` y conversiones reales capturadas, un agente optimizando campañas amplifica el error más rápido que un humano.

**Ocho hallazgos verificados en el código (evidencia, no hipótesis). Ninguno requiere investigación de mercado; los ocho sirven al objetivo. Destilados al `log_insights_fase2.md` como I-005 a I-010.**

*Medición — resuelta el 2026-08-21 (Bloque A / Atribución V3):*
- **H1** — `score_conversion` existe en schema.ts (`lib/db/schema.ts`) con `default(0)` y permite cualificación de leads de 1 a 10 por el equipo comercial.
- **H2** — **RESUELTO (2026-08-21):** Restablecida la captura de `gclid`, `wbraid` y `gbraid` en la tabla `leads` schema.ts (`lib/db/schema.ts`), junto con Enhanced Conversions (SHA-256) y persistencia en `sessionStorage` + cookies First-Party.
- **H3** — **RESUELTO (2026-08-21):** `leads` ampliada con `etapa` (`nuevo_lead`, `cotizado`, `contrato_firmado`), FK a `proyectos`, `clienteId` y nueva tabla `eventos_conversion_offline`.
- **H5** — **RESUELTO (2026-08-21):** Inyectados `AttributionTracker`, Microsoft Clarity (`ClarityAnalytics`), disparo de GTAG en `AsesoriaModal` y Server Action `submitLeadAction`.

*Sitio y conversión:*
- **H6** — NAP incompleto **a propósito** (jsonld.ts:4-8 (`lib/seo/jsonld.ts#L4-L8`) lo documenta con honestidad, esperando confirmación del Supervisor). Bloquea el SEO local, que para un negocio local de alto ticket es fuente de leads cualificados gratis y recurrente. Es un dato `[SOLO_HUMANO]` de cinco minutos.
- **H7** — **la prueba social se perdió**: el legacy tenía tabla `testimonios` (`inventario_legacy.md:53`), no existe en el schema nuevo ni en el sitio. En compra de alto ticket y alta consideración es palanca de conversión de primer orden, y el dato ya existía.
- **H8** — **desfase entre el canal real y el que ofrece el sitio**: todos los CTA públicos van a `/agendar` (5 enlaces) y **no hay un solo enlace a WhatsApp**, aunque el mapa dice que el flujo real es *lead llega → se atiende por WhatsApp*. Hipótesis fuerte, verificable en cuanto exista H5.
- **H4** — la visita comercial ya ocurre, ya está pagada y no deja un solo dato estructurado.

> **Lectura de conjunto:** el sitio nuevo tiene buena base técnica (`robots.ts`, `sitemap.ts`, JSON-LD por tipo, 16 páginas públicas, 6 landings SEO con contenido real). Lo que le falta no es construcción, es **medición, prueba social y una vía de contacto de baja fricción**.

**La carpeta de contexto previo del Supervisor ya no está sellada.** Las v1/v2 la sellaron para no sesgar una investigación abierta; con el alcance actual no es material que pueda sesgar preguntas, es **un activo existente que hay que diagnosticar y organizar**. Entra de primera, ruteada por rama (SEO→R1/R2, marca→R5, negocio→contraste contra el mapa), con protocolo de clasificación (evidencia / afirmación / decisión tomada / huérfano). Regla permanente: **cuando el material previo contradiga al comportamiento medido, gana el comportamiento.**

**Programa recortado (3 fases + 1 archivada):** A instrumentar y ver (embudo con números) → B definir cualificación y protocolo de visita → C mover la aguja en pauta y contenido. La Fase D (todo el bloque estratégico/especulativo) queda **archivada con condición de reapertura explícita**: solo si C demuestra que el embudo está sano y aun así no hay volumen, el problema sí era de mercado.

**Decisiones tomadas en esta línea:**
- **Sostenibilidad = viabilidad comercial en el tiempo** (Capacidades Dinámicas, Teece 1997). H1-H4 no son deuda técnica: son el órgano de sensado del mercado, o sea la condición material de la adaptabilidad. La capa ecológica queda parqueada **con condición de activación falsable**, no descartada.
- **Sin acceso a clientes nuevos ahora.** Se reemplaza por minería del corpus que ya existe (búsquedas, `leads`, WhatsApp) + un informe autoetnográfico del Supervisor. Ese informe entra con **protocolo antisesgo escrito antes de recibirlo**: cada afirmación va al registro de hipótesis con su falsador declarado, nunca al de hallazgos.
- **La carpeta previa del Supervisor deja de estar sellada hasta el final**: con el alcance recortado, las preguntas las decide el embudo y no el material, así que el riesgo de sesgo cae. Se abre en Fase C, y la parte de SEO probablemente se adelante a Fase A. Se mantiene: cuando el material previo contradiga al comportamiento medido, **gana el comportamiento**.
- **Ninguna escritura a la cuenta de Google Ads** (pujas, pausar campañas) sin checkpoint explícito — es plata real, mismo criterio que t-015.

**Esta línea corre en paralelo a la Fase 2 técnica, no la reemplaza ni la bloquea.**

---

## Actualización 2026-08-08 — D2-D5 cerradas, pendientes acotados

Las decisiones D2 (Audiencia — híbrida, arquetipo El Creador Experto), D3 (Precio diseño 3D — $130.000 + DIAN por 2 espacios), D4 (Capacidad real — parámetro 1.25–2.5, no bloqueante) y D5 (Geografía — Bogotá + Chía/Cajicá/Cota con viáticos) quedan cerradas en `plan_demanda.md` §1.

**Pendientes vigentes del Supervisor (2026-08-08):**
- **D1 (Eslogan)** — única decisión de marca abierta. Ver t-112 para metodología.
- **Alcance** — aprobación del marco v3 (Base / Recomendada / Completa).
- **Credenciales de solo lectura Ads/GA4/Search Console** — ver t-110 [SOLO_HUMANO].
- **Checkpoint del schema para Bloque A (`leads`)** — ver t-111 (gclid, etapa, FK a proyectos).
- **Informe de sector** con el guion de `plan_demanda.md` §5.

Las tareas del ledger que trazan estos pendientes: t-110, t-111, t-112 (creadas 2026-08-08).

---

## Sub-línea: diseño de web pública (2026-08-08)

**Objetivo:** estructura, determinantes, requisitos y aproximación de detalle de TODO el sitio público — para que el Supervisor destile manualmente hacia `lineas/ola7/pantallas/` (diseños `disenio_FXX.md`).

**Artefactos creados (v3 — pantallas de confianza y conversión 2026-08-08):**
- `plan_diseno_web_publica.md` — universo completo F-00..F-19. Continúa/amplía `plan_estructura_sitio_publico.md` (regla de sucesión C3). 
  - **v2:** jerarquía corregida (F-14 anidado bajo F-10, F-16 anidado bajo F-12), rutas SEO-friendly (`/como-trabajamos`, `/agenda-tu-asesoria`, `/bitacora`), F-15 renombrada "Bitácora de Diseño" (engagement de nicho), F-12 expandida con dos tipos de asesoría.
  - **v3:** F-17 "Cotiza tu Espacio" (requerimiento bloqueado por parámetros ERP), F-18 "Conócenos" (historia + perfiles Hugo García / Airhon J. García, 3 tiempos 1995→2014→2019), F-19 "Para Arquitectos y Diseñadores" (segmento B2B). DC-4 (línea de tiempo) cerrada. FAQ descartado como página independiente (diseño axiomático Nam P. Suh). Matriz de ponderación exigida para copy de F-18.
- `plan_seo_2026.md` — subsistema SEO transversal actualizado con F-17..F-19 y línea de tiempo canónica.

**Decisiones aplicadas:** eslogan **"Diseña tu espacio. Habita el bienestar."** (D1 **cerrada 2026-08-09**), D2/D3/D4/D5 cerradas, tokens D4 (Luz & Biofilia). DC-1 **cerrada 2026-08-09** (testimonios ACTIVA), DC-3 **cerrada 2026-08-09** (embudo híbrido: modal + página). DC-4 cerrada: línea de tiempo 1995→2014→2019, `openingDate` = 2014. Precio asesoría 3D ($130.000) debe venir de parámetro ERP (D-parámetro). Copy de F-18 requiere matriz de ponderación (**D-matriz RESUELTA 2026-08-19**, ver `contenido_F18_conocenos.md` §9). Condiciones B2B para prescriptores pendientes (D-B2B).

**Bloqueado por:** ~~DC-1 (adelantar `testimonios` de DIFERIDO — bloquea F-13 y secciones de prueba social en F-01/F-03/F-14/F-15).~~ F-17 bloqueado por parámetros de costos en ERP (D-parámetro).

**Próxima acción:** el Supervisor evalúa y aprueba los dos planes. Tras aprobación, se destilan manualmente a `lineas/ola7/pantallas/` como determinantes para los `disenio_F00.md`..`disenio_F19.md` (12 pantallas por diseñar + 1 requerimiento bloqueado F-17).

---

## Sub-línea: contenido de web pública (contenido/) — 2026-08-09

**Objetivo:** escribir el copy exacto, la estructura de secciones y la narrativa SEO por pantalla como insumo cerrado para la destilación del bucle F-web de la línea técnica. No es `disenio_FXX.md` — es la fuente de copy y contenido que el Iniciador de la línea técnica toma para completar las secciones §3 (Vocabulario), §5 (Componentes) y §7 (Criterios) de la PLANTILLA_PANTALLA, sin tener que inventar copy ni tono.

**Formato:** un archivo `contenido_FXX.md` por pantalla pública en `arnes/lineas/demanda/contenido/`, en espejo 1:1 con los futuros `disenio_FXX.md` de `ola7/pantallas/`. Cada archivo sigue `PLANTILLA_CONTENIDO.md` (7 bloques: eje de conversión · estructura de secciones · copy exacto · respuestas atómicas · testimonios · imágenes · SEO narrativo).

**Protocolo de destilación (input para el agente de la F-web):** cuando la línea técnica (ola7) abra las pantallas públicas de frontstage, el Iniciador consume este conjunto para cada `disenio_FXX.md`:
1. `contenido/contenido_FXX.md` — copy exacto y estructura de secciones de ESA pantalla
2. `plan_diseno_web_publica.md` — determinantes y aproximación de detalle
3. `plan_seo_2026.md` — JSON-LD, imágenes 5 niveles, checklist
4. `PLANTILLA_PANTALLA.md` (en `ola7/pantallas/`) — 7 secciones obligatorias

**Reglas duras:**
- Cada bloque de copy lleva `estado` (provisional / verificado) + `fuente` (Tono de voz de marca / inventario legacy / I-XXX / matriz F-18).
- Nunca inventar copy sin traza. Nunca escribir componentes ni tokens D4 — eso es territorio de la línea técnica.
- No se escribe `contenido_F17.md` (bloqueado por parámetros ERP).
- Testimonios: solo texto real (gate de publicación en `archivo/flags_testimonios_seo.md` §1) — D1 (eslogan) y DC-1 (testimonios ACTIVA) resueltas 2026-08-09.
- Copy de F-18 opera bajo la matriz de ponderación (**D-matriz RESUELTA 2026-08-19** — copy final en `contenido_F18_conocenos.md` §9; única salvedad: la interpretación del perfil de Airhon centrada en "buen vivir" es asumida y está pendiente de confirmación de Javier).

**Orden de producción (WIP=1):** F-00 → F-01 → F-09 → F-10 → F-11 → F-12(+F-16) → F-13 → F-14 → F-15 → F-18 → F-19. Una pantalla se escribe completa, se verifica el checkpoint y se continúa con la siguiente.

**Artefactos creados (2026-08-09):**
- `PLANTILLA_CONTENIDO.md` — template de 7 bloques para contenido_FXX.md.
- `contenido_F00_shell.md` — piloto: header, nav, footer, WhatsApp flotante, modal transversal (DC-3), JSON-LD transversal. ✅ **Aprobado por Supervisor.**
- `contenido_F01_home.md` — completo. Hero (H1 aprobado: "Carpintería arquitectónica. Diseñamos, fabricamos, instalamos." + eslogan D1 "Diseña tu espacio. Habita el bienestar." — 2026-08-09), Validación Técnica (3 cards, tercera rellenada con copy del sistema de tono), Conocemos Bogotá (copy textual aprobado), 7 categorías de espacios, 4 pasos del proceso, teaser 3 proyectos, Conócenos teaser, 2 Respuestas Atómicas indexables, CTA dual final. ✅ **Aprobado por Supervisor.** Testimonios desbloqueados (DC-1).
- `contenido_F09_landings.md` — 6 landings SEO con `<title>` corregidos (sin "Premium"), copy textual del legacy, bloques compartidos de F-01, Respuestas Atómicas provisionales. ✅ **Aprobado por Supervisor.**
- `contenido_F10_espacios.md` — índice de espacios `/espacios`: grid editorial de 7 categorías (6 F-09 + F-14 pisos), sin precios, `ItemList` + breadcrumb. ✅ **Aprobado por Supervisor.**
- `contenido_F11_proceso.md` — "Cómo Trabajamos" `/como-trabajamos`: 4 pasos del proceso real, nota de acabados en físico (v3), garantía, 3 Respuestas Atómicas, JSON-LD `Service` + `HowTo`. ✅ **Aprobado por Supervisor.**
- `contenido_F12_agendar.md` — "Agenda tu Asesoría" `/agenda-tu-asesoria`: dos types de asesoría (tabla comparativa, $130K desde parámetro ERP), cobertura geográfica F-16 anidada (D5), embudo híbrido modal+página (DC-3), 4 Respuestas Atómicas. ✅ **Aprobado por Supervisor.**
- `contenido_F14_pisos.md` — "Pisos de Madera" `/espacios/pisos-de-madera`: restauración (diagnóstico → pulido → reparación → sellado), materiales bajo VOC, galería antes/después, CTA "Solicitar diagnóstico gratuito", 2 Respuestas Atómicas. ✅ **Aprobado por Supervisor.**
- `contenido_F15_bitacora.md` — "Bitácora de Diseño" `/bitacora`, `/bitacora/[slug]`: portada con grid indexable + 4 categorías, entradas (caso Jose Talero, "Tipos de materiales", primer caso Bloque D), JSON-LD `Blog`/`Article`. ✅ **Aprobado por Supervisor.**
- `contenido_F18_conocenos.md` — "Conócenos" `/conocenos`: historia 3 generaciones (1995→2014→2019), perfiles Hugo/Airhon, identidad legal (I-039). **D-matriz RESUELTA 2026-08-19** — copy final aplicado (§9 Addendum: sin año 1971, sin "liderados por Víctor", abuelo fabricaba ladrillos, Hugo gestión de obras + infraestructura/plomería/electricidad/gas/acabados, Airhon "buen vivir" con salvedad pendiente de confirmación). ✅ **Aprobado por Supervisor (2026-08-19).**
- `contenido_F19_arquitectos.md` — "Para Arquitectos y Diseñadores" `/para-arquitectos`: canal de prescripción (I-021), flujo planos → cotización 3-5 días hábiles, formulario con adjunto, JSON-LD `ProfessionalService`. Condiciones comerciales marcadas **por definir** (D-B2B, sin inventar). ✅ **Aprobado por Supervisor (pendiente D-B2B).**
- **Serie completa de contenido** `contenido_F00..F-19` (11 archivos) — única excepción documentada: F-17 (bloqueado por parámetros ERP). ✅
- `contenido_F13_testimonios.md` — semilla de testimonios reales: Jose Talero (pendiente texto) + 4 reseñas reales de GBP (Daniela Barón Esparza, Glenda Danuro, Juan Spiro, Madeline Attara). ✅ **Aprobado por Supervisor.**
- `archivo/flags_testimonios_seo.md` — flags de código: gate de publicación, `aggregateRating` solo real, `Review` por testimonio, contexto barrial (protocolo I-013), seed de datos disponibles.
- `arnes/tareas/t-113.json` — mini-flow de Jose Talero (video → audio → transcripción), postergado hasta el checklist de tareas pendientes del Supervisor.
- Pendientes: [ninguno — serie completa].

**Decisiones tomadas en contenido (2026-08-09):**
- **H1 F-01:** "Carpintería arquitectónica. Diseñamos, fabricamos, instalamos." — elegido entre 3 alternativas Creador Experto. Reemplaza el "alta precisión" del plan de julio por copy sin adjetivos impostados ni palabras IA. Eco natural del "sin intermediarios" del descriptor.
- **D1 (eslogan):** "Diseña tu espacio. Habita el bienestar." — versión completa del `Tono de voz de marca.md`. Aplicado en F-01 (hero) y F-00 (footer).
- **DC-1 (testimonios):** ACTIVA en `REGISTRO_DE_ENTIDADES.md` §10 — sin tocar schema (aprobación Supervisor 2026-08-09).
- **DC-3 (embudo híbrido):** modal transversal (F-00) + página `/agenda-tu-asesoria` (SEO). Confirmado.
- **`<title>` de F-09:** se elimina "Premium" de las 6 landings — adjetivo impostado sin valor de búsqueda (I-019, I-023, I-031).

**✅ CÓDIGO COMPLETADO (PLAN B3) — 2026-08-19**
- Todo el contenido de las pantallas F-11, F-12, F-13, F-18 y F-19 ha sido codificado, desplegado en la rama `dev`, e integrado al circuito cerrado de navegación del Home.
- `testimonios.proyectoId` fue resuelto como nullable y las reseñas GBP ya operan sin problemas.
- F-13 (Testimonios) ya renderiza nombres reales y usa degradación graciosa para manejar clientes sin fotos de proyecto (R3).
- **Pendientes remanentes (Recursos Humanos/Materiales, NO técnicos):**
  - Recuperar el texto/transcripción de Jose Talero para semilla de testimonios (t-113, postergado por el Supervisor).
  - Subir las imágenes reales de alta resolución (I-016) al directorio público para reemplazar los placeholders restantes en el Portafolio y Landings.
  - D-B2B (Condiciones comerciales para arquitectos) se resolvió con un CTA directo a WhatsApp con SLA de 1 día hábil, en vez de un formulario estático.

**Próxima acción:** Aprobar alcance de captación (`plan_demanda.md` §5) o continuar con el Bloque B4 (FAQs y Contacto) en la línea técnica.

---

## Actualización t-189 — Pisos de madera pasa a pública e indexable (2026-10-26)

La landing `/espacios/pisos-de-madera` (F-14) deja de estar pendiente de desbloqueo y pasa a **pública e indexable**:

- `robots: { index: true, follow: true }` (ya no noindex); canonical mantenido en sitemap.
- JSON-LD `Service` + `BreadcrumbList` + `FAQPage` presentes.
- Enlace en footer (`Servicios & Alianzas`), tarjeta del Home ("Restauración y mantenimiento") y artículo seed de bitácora (categoría `mantenimiento`) con CTA puente.
- Contacto directo al experto en pisos (Jair Daza, +57 3227008706) por llamada/WhatsApp, con evento de conversión Ads propio (`fireAdsConversion('pisos')`) y barra CTA fija en móvil.
- ISR `revalidate = 300` para velocidad de tráfico pagado.

Pendiente del Supervisor: label de conversión "Contacto Pisos" en Google Ads para `NEXT_PUBLIC_GTAG_SEND_TO_PISOS`.


## Actualización 2026-11-25 — Caída de leads, cruce de conversiones y pendientes

Documentos: `01_analisis_campanas/2026-08-22_a_2026-11-25_Veta_Carp/` (`AUDITORIA_CAIDA_LEADS`, `DIAGNOSTICO_PAGINA_COCINAS`, `CRUCE_LEADS_CONVERSIONES`, `PLAN_SEGMENTACION_ALTO_VALOR`).

Hecho hoy:
- Negativas de mesón, marcas, DIY y carpintero aplicadas en la campaña activa; exclusiones geográficas (95 municipios, Chía/Cota/Cajicá fuera de la exclusión); tCPA quitado; aplicación automática de recomendaciones desactivada.
- Número de WhatsApp del modal corregido (canal general en espacios; Jair Daza solo en pisos).
- Landing de cocinas con los cambios aprobados (H1, mesón sin remisiones, testimonios, dirección y cobertura, CTA, caché).
- Política de mesón corregida en `nucleo/logica_de_negocio.md` §Calificación 3: cambios de mesón suelto se descartan; la web y los anuncios no remiten a ningún proveedor.
- Acción de conversión offline creada en Google Ads: "Lead alto valor (offline, puntaje 0-10)".

**Pendiente (ejecución manual):**
1. **Subir el CSV de conversiones** `carga_conversiones_alto_valor.csv` en Google Ads (Herramientas → Conversiones → Cargas). Son 3 filas: Iván Pérez (10), Santiago Salgado (5), Martha Nazate (2). Vence el 7-dic-2026 (90 días desde el clic del 8-sep).
2. **Mapear manualmente el resto de conversiones:** asignar a cada lead con clic de Google (27) su proyecto del ERP, y aplicar la escala de 0 a 10 según el monto cotizado. Herramienta interactiva pendiente de construir.

**Decisiones del Supervisor pendientes:**
- ~~Aprobar la escala de puntaje~~ **Aprobada por Javier (2026-11-25)**: 70 M+ = 10; 40–70 M = 8; 20–40 M = 7; 10–20 M = 6; 5–10 M = 5; <5 M = 4; lead sin monto = 2; sin contacto útil = 0. Revisar cuando haya más contratos enlazados.
- Campaña de prueba de audiencias de mercado inmobiliario (Chía, Cota, Cajicá) según `PLAN_SEGMENTACION_ALTO_VALOR`.
- Cambio en ERP: enlaces con token por propuesta enviada (registra teléfono, proyecto y fecha) para que el mapeo de leads nuevos sea automático. Requiere checkpoint.
- Reautorizar la cuenta de Google Ads para la Data Manager API y automatizar la subida (la API de carga anterior está restringida a usuarios existentes).

**Restricción de tratamiento:** el mapeo de conversiones con los chats de WhatsApp se hace manualmente o con exportaciones que entrega el titular. No se automatiza la lectura de mensajes de terceros.

**Ajuste 2026-11-27 (aprobado por Javier):** tope de CPA de $14.000 en la campaña de cocinas (maximizar conversiones con meta) y presupuesto diario de $5.500 (antes $11.300). Motivo: tras quitar el tope, el gasto llegó a ~2× el presupuesto diario, el costo por clic subió a ~$2.400 y hubo 1 conversión en 3 días. Pendiente: revisar medición de conversiones en móvil (13 clics, 0 conversiones en 25–27 nov). Evaluar a 7 días antes de nuevos cambios.

**Ajuste 2026-11-27 (aprobado por Javier):** aumentos de puja por zona de Bogotá (+15% a +80%, 7 zonas) llevados a 0%. Se mantiene el −10% de la zona con mejor costo por conversión. Motivo: las zonas con aumento gastaron ~$53.000 con 2 conversiones; la zona con descuento tuvo 3 conversiones por $17.971.

**Ajuste 2026-11-27 (aprobado por Javier):** la zona con −10% (estratos altos de Bogotá, mejor costo por conversión en 30 días, muestra pequeña) también llevada a 0%. Todas las zonas con ajuste quedan en 0%. Reevaluar a 14 días antes de considerar cualquier ajuste.

**Ajuste 2026-11-27 (aprobado por Javier):** presupuesto diario de $5.500 a $7.500 para observar el efecto. Riesgo conocido: Google puede gastar hasta el doble en un día. Revisar gasto diario y costo por conversión a 7 días.

### Bitácora 25–27 nov 2026 (resumen de la sesión)

**Cambios en Google Ads (campaña `Hermanos_garcia_busqueda_noviembre_2023`):**
- 25-nov: 14 negativas amplias (mesón, marcas, DIY) y 5 de carpintero; 95 ubicaciones negativas (zonas fuera de Bogotá y sabana sur; Chía, Cota y Cajicá NO excluidas); declaración de publicidad política UE; tCPA de $14.117 quitado (aplicado por Google el 19-nov); aplicación automática de recomendaciones desactivada en la interfaz; IA Max desactivado.
- 25-nov: acción de conversión offline "Lead alto valor (offline, puntaje 0-10)" creada (sin datos aún).
- 27-nov: tope de CPA a $14.000; presupuesto diario $11.300 → $5.500 → $7.500 (aprobado); aumentos de puja por zona (+15% a +80%) llevados a 0%; zona de estratos altos (−10%) llevada a 0%.

**Cambios en la página de cocinas y el sitio (código, `dev`):** H1 y subtítulo con la búsqueda principal; mesón sin remisiones a otros proveedores; dirección y cobertura visibles; testimonios publicados; CTA "Agenda tu asesoría sin costo" y barra móvil; caché de 1 hora; foto optimizada a WebP; Clarity en carga diferida. Corrección del WhatsApp del modal (canal general; Jair solo en pisos).

**Conversiones:** el cambio de navegación ahora espera confirmación de gtag (tope 1 s) para no perder el evento en móvil.

**Diagnóstico:** agosto convirtió 12,8% por clic; desde el 22-ago baja a 5-8%. Coincide con la pausa del grupo de amoblamiento (21-ago), que aportó 8 de 15 conversiones de agosto, y con el cambio a V3 (28-29-ago). Sin separar ambos efectos. Costo por conversión a 30 días: ~$19.800. Móvil: 115 clics, 7 conversiones (46% de probabilidad de 0 en 13 clics: normal). Tracking: 9 acciones primarias habilitadas, la campaña las optimiza todas.

**Pendientes:**
1. Subir `carga_conversiones_alto_valor.csv` en Google Ads antes del 7-dic-2026 (Iván 10, Santiago 5, Martha 2).
2. Revisar a 7 días (≈4-dic): gasto diario, costo por conversión y conversiones de móvil con el cambio de navegación.
3. Decidir si se restringen las acciones primarias a una sola (objetivo de la campaña, en la interfaz).
4. Mapeo manual de los 27 leads con clic de Google a su proyecto, y escala de puntaje (aprobada).
5. Seguimiento automático el 9-dic-2026 (timer de systemd, script en `scripts/analisis_ads/`).
