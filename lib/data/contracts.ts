import type { FotoRaw, ImagenGuardada } from '@/lib/imagen/tipos'
import type { ImagenPublica } from '@/lib/imagen/publica'
import { urlsDe } from '@/lib/imagen/persistencia'
// Tipos de datos que las pantallas consumen.
// Derivados del REGISTRO_DE_ENTIDADES.md — una copia plana, sin dependencia de Drizzle.
// Las pantallas NUNCA importan lib/db/ directamente; siempre pasan por este contrato.

// Estados canónicos del proyecto según REGISTRO_DE_ENTIDADES.md:70 y
// glosario_h07.md §B.0. El corredor canónico convive con los legacy del kanban v1.
export type EstadoProyecto =
  | 'borrador' | 'en_revision' | 'cotizado' | 'negociacion' | 'en_contrato'
  | 'desarrollo' | 'aprobado_compras' | 'armado' | 'verificado' | 'en_instalacion' | 'instalado'
  | 'entregado' | 'perdida' | 'cancelada'
  | 'activa' | 'enviada' | 'pre_produccion' | 'produccion' | 'retoma'

export interface Proyecto {
  id: string
  /** t-150: código amigable COT-AAAA-MM-DD-NN — único, generado en el server (jamás del cliente). */
  codigo: string
  nombreProyecto: string
  estado: EstadoProyecto
  tipoProyecto: string
  direccionObra: string | null
  /** Cubre operación general Y logística/transporte (consolidado 2026-09-11: eran conceptos
   * redundantes en dos campos separados, no una necesidad real de dos números distintos). */
  costosOperativos: string
  imprevistosInstalacion: string
  descuentoComercial: string
  ajusteArbitrario: string
  aplicaIva: boolean
  porcentajeIva: string
  garantiaAnios: number
  diasEntregaEstimados: number | null
  descripcionSemantica: string | null
  clienteId: string | null
  comercialId: string | null
  /** F3 (D3/I-035): verificador único del proyecto = comercial vendedor. Guard de los botones Aprobar (E-18). */
  verificadorId: string | null
  /** F3: fecha de ingreso a desarrollo técnico; T0 para el gate E-18. */
  fechaEntradaDesarrollo: string | null
  /** F3 (D3/I-035): comercial vendedor — dueño del gate de schema/calidad. */
  comercialVendedorId: string | null
  createdAt: string
  updatedAt: string
}

export interface Cliente {
  id: string
  nombre: string
  documento: string | null
  telefono: string | null
  email: string | null
  domicilio: string | null
  createdAt?: string
}

// t-188: etapa del lead según el enum `estado_lead` del schema (misma lista, sin Drizzle).
export type EstadoLead =
  | 'nuevo_lead' | 'contactado' | 'asesoria_agendada' | 'cotizado' | 'contrato_firmado' | 'descartado'

/** t-188: lead captado por el sitio (formulario de asesoría), con su atribución de Google Ads. */
export interface Lead {
  id: string
  nombre: string
  telefonoWhatsapp: string | null
  email: string | null
  gclid: string | null
  wbraid: string | null
  gbraid: string | null
  utmSource: string | null
  utmMedium: string | null
  utmCampaign: string | null
  utmTerm: string | null
  utmContent: string | null
  hashedPhone: string | null
  hashedEmail: string | null
  tipoProyecto: string | null
  ubicacion: string | null
  scoreConversion: number | null
  etapa: EstadoLead
  proyectoId: string | null
  clienteId: string | null
  createdAt: string
  updatedAt: string
}

export type EstadoEnvioGoogle = 'pendiente' | 'procesando' | 'enviado_exitoso' | 'error_matching'

/**
 * t-188: cola de conversiones offline. Se escribe al firmar contrato y queda en `pendiente`
 * hasta que exista la integración con la API de Google Ads (t-110, bloqueada por credenciales).
 */
export interface EventoConversionOffline {
  id: string
  leadId: string
  contratoId: string | null
  nombreEventoGoogle: string
  valorConversion: string
  gclidUsado: string | null
  hashedPhoneUsado: string | null
  estadoEnvio: EstadoEnvioGoogle
  respuestaGoogleApi: unknown
  reintentos: number | null
  createdAt: string
  enviadoEn: string | null
}

export interface EspacioVariante {
  id: string
  proyectoId: string
  nombreEspacio: string
  nombreVariante: string
  /** Tipo canónico del espacio (lib/catalogos/tipos-espacio.ts) — Portafolio lo hereda vía espacioVarianteId. */
  tipoEspacio: string | null
  /** Trazabilidad al prototipo de catálogo (clase) de la que se materializó este espacio (instancia).
   *  Nullable: espacios creados a mano no tienen plantilla origen. ON DELETE SET NULL en DB. */
  plantillaEspacioId: string | null
  /** Variante activa (la que se cotiza y factura). Se controla desde el header/tab del espacio, no desde formulario. */
  activa: boolean
  /** Visible en la propuesta pública (PDF + pantalla de propuesta al cliente). */
  visibleEnPropuestaPublica: boolean
  orden: number
  jornadasDesarrolloTecnico: string
  jornadasEnsamblajeTaller: string
  jornadasInstalacionObra: string
  // Campos descriptivos (2026-10-29): movidos a ContenedorDescriptivo, cargados opcionalmente
  descripcion?: string | null
  /** Solo URLs (proyección para pantallas y presentación). */
  fotosEspacio?: string[]
  fotosDisenio?: string[]
  fotosReferencia?: string[]
  /** Forma completa con alt, pie y valores (t-200). Fuente de verdad al editar. */
  imagenesEspacio?: ImagenGuardada[]
  imagenesDisenio?: ImagenGuardada[]
  imagenesReferencia?: ImagenGuardada[]
  /** Solo lo público (t-200): alt, pie y textos de campos `publica: true`. Lo único que sale a la propuesta. */
  imagenesPublicas?: { espacio: ImagenPublica[]; disenio: ImagenPublica[]; referencia: ImagenPublica[] }
}

/** NUEVA (2026-10-29): Schema descriptivo compartido — espacios y grupos usan la misma tabla para
 * descripción, fotos y artefactos. Relación polimorfa: uno u otro FK es NOT NULL, nunca ambos. */
export interface ContenedorDescriptivo {
  id: string
  espacioVarianteId: string | null
  grupoItemId: string | null
  descripcion: string | null
  /** Columnas jsonb: forma vieja (URLs) o nueva (objetos). Leer con leerImagenes/urlsDe. */
  fotosEspacio: FotoRaw[]
  fotosDisenio: FotoRaw[]
  fotosReferencia: FotoRaw[]
  createdAt: string
  updatedAt: string
}

/** Helper: EspacioVariante + ContenedorDescriptivo cargado.
 * Usado por queries y componentes que necesitan los datos descriptivos.
 * El contenedor puede ser null si no existe fila en contenedores_descriptivos (caso legacy). */
export interface EspacioVarianteHidratado extends EspacioVariante {
  contenedor: ContenedorDescriptivo | null
}

/** Acceso de conveniencia: si contenedor existe, sus fotos; si no, arrays vacíos. */
export function obtenerFotosEspacio(e: EspacioVarianteHidratado): string[] {
  return urlsDe(e.contenedor?.fotosEspacio)
}
export function obtenerFotosDisenio(e: EspacioVarianteHidratado): string[] {
  return urlsDe(e.contenedor?.fotosDisenio)
}
export function obtenerFotosReferencia(e: EspacioVarianteHidratado): string[] {
  return urlsDe(e.contenedor?.fotosReferencia)
}
export function obtenerDescripcion(e: EspacioVarianteHidratado): string | null {
  return e.contenedor?.descripcion ?? null
}

/** GrupoItem + ContenedorDescriptivo + ítems cargados. Objeto completo para UI. */
export interface GrupoItemHidratado extends GrupoItem {
  contenedor: ContenedorDescriptivo | null
  items: ItemVariante[]  // Ítems que pertenecen a este grupo
  subgrupos: GrupoItemHidratado[]  // Subgrupos anidados
}

/** Cálculo de precio público de grupo: suma de ítems + valor mano de obra */
export interface GrupoItemCalculado extends GrupoItemHidratado {
  sumaItemsNeto: string
  sumaItemsConIVA: string
  valorManoObraEstimada: string
  precioPublicoGrupo: string  // sumaItemsConIVA + valorManoObraEstimada
}

export interface ItemVariante {
  id: string
  varianteId: string
  catalogoId: string | null
  nombrePersonalizado: string | null
  cantidad: string
  precioUnitario: string
  totalLinea: string | null
  anulado: boolean
  /** C2: item de "Presupuesto Adicional (Referenciales)" — visibilidad de inversión estimada con terceros. No suma a Grand Totals ni al objeto de contrato. */
  esReferencial: boolean
  fuenteReferencial: 'electrodomestico' | 'obra_civil' | 'servicio_tercero' | 'otro' | null
  grupoReferencial: string | null
  /** Comentario libre por ítem (requerimiento Supervisor 2026-09-10), editable desde el
   * cotizador y visible en el slot de ese ítem en la propuesta pública. */
  comentario: string | null
  /** t-157 (2026-09-10): grupo/subgrupo de `grupos_item` al que pertenece este ítem dentro de
   * su espacio. null = sin grupo (agrupación opcional, no obligatoria). NUNCA relacionado con
   * `modulos` (producción) — ver comentario de `GrupoItem` abajo. */
  grupoItemId: string | null
  /** Foto propia del ítem (editable desde el cotizador, 2026-09-18). Tiene precedencia sobre la
   * imagen del ProductoCatalogo vinculado. Se guarda en R2 (`cotizador/items/`). */
  fotoUrl: string | null
  /** Ficha técnica por ítem cotizado (2026-09-22, aprobado por Supervisor): 6 campos
   * universales por cotización (NO por producto) — marca, referencia, color, dimensiones,
   * acabado, espesor. Nullable: null = sin dato para ese ítem. */
  marca: string | null
  referencia: string | null
  color: string | null
  dimensiones: string | null
  acabado: string | null
  espesor: string | null
  /** Claves personalizadas por familia de ítem (herrajes/vidrio/piedra/nevera) — mismo patrón
   * que ProductoCatalogo.camposPersonalizados (clave/valor libres). jsonb `[{clave, valor}]`,
   * default [] NOT NULL. */
  camposPersonalizados: CampoPersonalizadoProducto[]
  /** 🆕 Jornadas propias del item (Fase 3.2, 2026-10-29): horas de trabajo por fase */
  jornadasDesarrolloTecnico: string
  jornadasEnsamblajeTaller: string
  jornadasInstalacionObra: string
  createdAt: string
  updatedAt: string
}

/**
 * t-157 (2026-09-10): agrupación de ítems de COTIZACIÓN dentro de un espacio — árbol
 * Espacio → Grupo → Subgrupo → Ítems. Recursiva vía `padreId` (mismo patrón que `Modulo`),
 * pero un concepto NUEVO y SEPARADO de `Modulo`: `Modulo` es de PRODUCCIÓN (taller/calidad/
 * garantía, post-contrato); `GrupoItem` es de COTIZACIÓN (pre-contrato, vive en
 * `app/erp/cotizador/`). Cero relación entre los dos — ver arnes/tareas/t-157.json.
 *
 * 2026-10-29: extendido para ser entidad completa con jornadas propias + ciclo de vida
 * (temporal → permanente al convertirse en ProductoCatalogo).
 */
export interface GrupoItem {
  id: string
  espacioVarianteId: string
  nombre: string
  padreId: string | null
  orden: number
  jornadasDesarrolloTecnico: string
  jornadasEnsamblajeTaller: string
  jornadasInstalacionObra: string
  estado: 'temporal' | 'permanente'
  productoCatalogoId: string | null
  /** 2026-10-29: descripción markdown del grupo. Vive en `contenedores_descriptivos`
   *  (`grupoItemId`) y se proyecta al leer, igual que los campos descriptivos del espacio.
   *  No es columna de `grupos_item`: opcional y solo presente cuando el consumidor la carga. */
  descripcion?: string | null
}

/** Plantilla de espacio (CLASE / blueprint): vive en el catálogo, sin proyecto.
 *  Ej. "Cocina Integral Estándar", "Escritorio Ejecutivo". */
export interface PlantillaEspacio {
  id: string
  nombre: string
  tipoEspacio: string
  descripcion: string | null
  icono: string | null
  orden: number
  activa: boolean
  jornadasDesarrolloTecnico: string
  jornadasEnsamblajeTaller: string
  jornadasInstalacionObra: string
  createdAt: string
  updatedAt: string
}

/** Grupo de ítems dentro de una plantilla de espacio. Árbol recursivo vía padreId. */
export interface PlantillaGrupo {
  id: string
  plantillaEspacioId: string
  nombre: string
  padreId: string | null
  orden: number
  jornadasDesarrolloTecnico: string
  jornadasEnsamblajeTaller: string
  jornadasInstalacionObra: string
  createdAt: string
  updatedAt: string
}

/** Ítem dentro de una plantilla de espacio (opcionalmente asignado a un grupo). */
export interface PlantillaItem {
  id: string
  plantillaEspacioId: string
  plantillaGrupoId: string | null
  nombrePersonalizado: string
  cantidad: string
  precioUnitario: string
  esReferencial: boolean
  fuenteReferencial: 'electrodomestico' | 'obra_civil' | 'servicio_tercero' | 'otro' | null
  grupoReferencial: string | null
  orden: number
  createdAt: string
  updatedAt: string
}

/** PlantillaEspacio con grupos e ítems anidados (árbol completo), para edición en UI. */
export interface PlantillaEspacioHidratado extends PlantillaEspacio {
  grupos: PlantillaGrupoHidratado[]
}

/** Grupo de plantilla con subgrupos e ítems anidados. */
export interface PlantillaGrupoHidratado extends PlantillaGrupo {
  subgrupos: PlantillaGrupoHidratado[]
  items: PlantillaItem[]
}

export interface CampoPersonalizadoProducto {
  clave: string
  valor: string
}

export interface ProductoCatalogo {
  id: string
  sku: string
  descripcion: string
  tipo: string | null
  unidadMedida: string
  precioDirecto: string | null
  precioPublico: string | null
  stockActual: number
  proveedorId: string | null
  imagenUrl: string | null
  /** P-27 (t-139, 2026-08-15): galería multi-imagen del producto para el slider
   * de la ficha de presentación. Patrón idéntico a `Portafolio.galeriaPortafolioUrl`
   * y `EspacioVariante.fotosEspacio` (array de URLs). La portada sigue siendo `imagenUrl`. */
  /** WS-D (2026-11-30): FotoRaw con alt y pie. Leer con urlsDe(); escribir con galeriaAGuardar(). */
  galeriaImagenesUrl: FotoRaw[]
  /** Catálogo P-27 (2026-09-17): atributos técnicos libres clave+valor por producto
   * (ej. "número de aperturas" -> "60000", "módulo elástico" -> "0.42"). El valor se
   * guarda como string para admitir números y texto. Se edita en la ficha del catálogo. */
  camposPersonalizados: CampoPersonalizadoProducto[]
  /** Catálogo P-27: ficha técnica del producto — 1+ URLs a R2 (imágenes y/o archivos
   * PDF/DWG/DOCX...). Patrón idéntico a `EspacioArtefacto.archivosUrls`. */
  fichaTecnicaUrls: string[]
  /** P-27: modelo 3D del producto (diseño-desarrollo, POC-09). */
  modelo3dUrl: string | null
  categoriaComercial: string | null
  publicadoWeb: boolean
  /** P-27: proyecto del cual se "anexó" este producto al catálogo (si nació de un ítem referencial de cotización). */
  proyectoOrigenId: string | null
  /** P-27 R8/#8: soft-delete — no rompe totales históricos de items_variante que ya referencian este producto. */
  anulado: boolean
  createdAt: string
  updatedAt: string
}

export interface Parametro {
  id: string
  clave: string
  grupo: string | null
  tipo: 'numerico' | 'texto' | 'booleano'
  valorNumeric: string | null
  valorTexto: string | null
  valorBooleano: boolean | null
  unidad: string | null
  descripcion: string | null
}

export interface ProyectosEstadosHistorial {
  id: string
  proyectoId: string
  estadoAnterior: string
  estadoNuevo: string
  cambiadoPor: string | null
  razon: string | null
  createdAt: string
}

/** Campos de un hito de pago tal como viaja desde el formulario (sin `orden` ni `id`:
 *  el orden lo reasigna el servidor al reescribir el plan completo). */
export interface HitoPagoInput {
  tipo: 'percentage' | 'fixed'
  monto: string
  razon: string
}

/** t-166: payload de creación de contrato. `proyectoId` es obligatorio solo al crear. */
export interface DatosContratoNuevo {
  proyectoId: string
  codigoContrato: string
  valorTotal: string
  fechaContrato?: string | null
  plazoSemanas?: number | null
  plazoEjecucionTexto?: string
  /** t-173: la fecha de entrega se escribe a mano; es el dato que sostiene la mora. */
  fechaEntregaMaxima?: string | null
  holguraDias?: number
  garantiaAnios?: number
  objetoItems?: string | null
  alcanceSuministros?: string | null
  anexoPropuestaIdentificacion?: string | null
  especificacionesEstructura?: string | null
  especificacionesHerrajes?: string | null
  especificacionesMesones?: string | null
  especificacionesDesmonte?: string | null
  contratanteDomicilio?: string | null
  emailAsunto?: string | null
  emailCuerpo?: string | null
  /** t-170: ON = el contrato incluye el numeral SEXTA completo (penalidad del 5 %).
   *  OFF = el numeral no se imprime: sin penalidad de ningún tipo. */
  aplicaClausulaPenalidad?: boolean
  aplicaPenalidadDefinitiva?: boolean
  incluyeIVA?: boolean
  hitos?: HitoPagoInput[]
}

/** t-166: payload de edición. NO lleva `proyectoId` ni `codigoContrato` a propósito — la
 *  edición nunca mueve un contrato de proyecto ni le cambia el código, y dejarlos fuera de
 *  la firma hace que el compilador lo prohíba en vez de confiar en que nadie los manda. */
export interface DatosContratoEdicion {
  valorTotal: string
  fechaContrato?: string | null
  plazoSemanas?: number | null
  plazoEjecucionTexto?: string
  /** t-173: la fecha de entrega se escribe a mano; es el dato que sostiene la mora. */
  fechaEntregaMaxima?: string | null
  holguraDias?: number
  garantiaAnios?: number
  objetoItems?: string | null
  alcanceSuministros?: string | null
  anexoPropuestaIdentificacion?: string | null
  especificacionesEstructura?: string | null
  especificacionesHerrajes?: string | null
  especificacionesMesones?: string | null
  especificacionesDesmonte?: string | null
  contratanteDomicilio?: string | null
  emailAsunto?: string | null
  emailCuerpo?: string | null
  /** t-170: si viene `undefined`, el numeral NO se toca: se conserva lo que ya estaba
   *  pactado. Apagarlo o encenderlo es una decisión explícita del Supervisor. */
  aplicaClausulaPenalidad?: boolean
  aplicaPenalidadDefinitiva?: boolean
  incluyeIVA?: boolean
  /** t-166: si viene, el plan de pagos se REEMPLAZA por completo (borra los anteriores y
   *  reinserta estos). Si viene `undefined`, los hitos no se tocan. */
  hitos?: HitoPagoInput[]
}

export interface Contrato {
  id: string
  proyectoId: string
  codigoContrato: string
  fechaContrato: string | null
  valorTotal: string
  estado: string
  garantiaAnios: number
  plazoSemanas: number | null
  plazoEjecucionTexto: string
  fechaEntregaMaxima: string | null
  holguraDias: number
  objetoItems: string | null
  alcanceSuministros: string | null
  anexoPropuestaIdentificacion: string | null
  aplicaClausulaPenalidad: boolean
  aplicaPenalidadDefinitiva: boolean
  incluyeIVA: boolean
  especificacionesEstructura: string | null
  especificacionesHerrajes: string | null
  especificacionesMesones: string | null
  especificacionesDesmonte: string | null
  contratanteDomicilio: string | null
  emailAsunto: string | null
  emailCuerpo: string | null
  createdAt: string
  updatedAt: string
}

export interface HitoPago {
  id: string
  contratoId: string
  orden: number
  tipo: 'percentage' | 'fixed'
  montoOPorcentaje: string
  razon: string | null
}

export type TransicionesProyecto = Record<string, string[]>

// --- F3: Cronograma y control (REGISTRO_DE_ENTIDADES.md §5) ---

export interface Cronograma {
  id: string
  proyectoId: string
  /** Configurable vía parametros.base_semanas_cronograma. */
  baseSemanas: number
  /** Configurable vía parametros.holgura_maxima_dias (cláusula real del contrato). */
  holguraMaximaDias: number
  promesaSemanas: number
  fechaFijacion: string
  createdAt: string
  updatedAt: string
}

export type LineaCronograma = 'contractual' | 'interna'
export type EtapaCronograma = 'aprobacion' | 'compras' | 'ensamblaje' | 'instalacion'

export interface CronogramaEtapa {
  id: string
  cronogramaId: string
  linea: LineaCronograma
  etapa: EtapaCronograma
  /** Fecha ideal (plan). La línea contractual NUNCA varía (I-034). */
  fechaIdeal: string
  /** Fecha real (ejecución). Solo la línea interna se recalcula al aplicar E-33. */
  fechaReal: string
  estado: string
}

export type CausaDesfase = 'interna' | 'externa' | 'cambio_contrato'

export interface DesfaseCronograma {
  id: string
  proyectoId: string
  diasDesfase: number
  causa: CausaDesfase
  /** Composición causal (jsonb): qué aportó cada origen. */
  composicionCausal: { origen: string; aporteDias: number }[]
  motivo: string
  aplicado: boolean
  /** E-33/D4: decisión manual del gerente. */
  decisionManual: string | null
  autorizadoPor: string | null
  resultadoRecalculo: string | null
  createdAt: string
}

export type DesenlaceCheck = 'todo_bien' | 'novedad' | 'extremo'

export interface CheckProduccion {
  id: string
  proyectoId: string
  fechaCheck: string
  ratioInsumos: number
  ratioPagos: number
  ratioProduccion: number
  /** Se DERIVA de MIN(ratios) contra umbrales — nunca se asienta a mano (R9). */
  desenlaceSugerido: DesenlaceCheck
  desenlaceFinal: DesenlaceCheck | null
  overrideJustificacion: string | null
  /** Derivado del desenlace final vía parametros (novedad 50%, extremo 100%). */
  comisionesReducidasPct: number | null
  verificadorId: string | null
  createdAt: string
}

export type EstadoNovedadCritica = 'abierta' | 'en_atencion' | 'resuelta' | 'escalada'

export interface NovedadCritica {
  id: string
  proyectoId: string
  descripcion: string
  fase: string
  /** SLA 5–24h configurable vía parametros.sla_novedad_critica_*. */
  ventanaSlaHoras: number
  estado: EstadoNovedadCritica
  escaladoA: string | null
  createdAt: string
  updatedAt: string
}

export interface ComunicacionProgreso {
  id: string
  proyectoId: string
  /** Solo adelantos positivos (R4: desenlace todo_bien → E-60), nunca atrasos. */
  tipo: 'adelanto'
  contenido: string
  /** R4: visible al cliente en el portal (F-07). True por defecto (comunicaciones que no deben verse son raramente creadas). */
  visibleAlCliente: boolean
  createdAt: string
}

// --- F3: Desarrollo y schema (REGISTRO §6) ---

export type EstadoSchema = 'borrador' | 'en_desarrollo' | 'para_revision' | 'aprobado_compras' | 'rechazado' | 'en_reproceso'

export interface SchemaProyecto {
  id: string
  proyectoId: string
  version: number
  estado: EstadoSchema
  createdAt: string
  aprobadoEn: string | null
}

export type OrigenBom = 'cotizacion' | 'desarrollo'

export interface BomMaterial {
  id: string
  schemaId: string
  productoId: string | null
  cantidad: string
  unidad: string
  origen: OrigenBom
  homologable: boolean
  itemVarianteId: string | null
}

export type TipoGate = 'schema' | 'recepcion' | 'calidad'
export type VeredictoGate = 'aprobado' | 'rechazado' | 'rechazado_total' | 'reproceso_parcial'

export interface Verificacion {
  id: string
  proyectoId: string
  tipoGate: TipoGate
  veredicto: VeredictoGate
  verificadorId: string
  creadoEn: string
}

export interface Retoma {
  id: string
  proyectoId: string
  /** Medidas, electrodomésticos, anomalías detectadas (jsonb por módulo). */
  medidas: Record<string, unknown> | null
  fotos: string[]
  anomaliaDetectada: boolean
  createdAt: string
  updatedAt: string
}

export interface CambioContrato {
  id: string
  proyectoId: string
  tipoCambio: 'adicional' | 'cambio' | 'reproceso'
  descripcion: string
  disparaDesfase: boolean
  createdAt: string
}

// --- F3: Equipo (REGISTRO §1 Cimientos F0) ---

export type RolCanonico = 'admin' | 'comercial' | 'desarrollador' | 'compras' | 'taller' | 'finanzas' | 'supervisora_qa'

export interface Persona {
  id: string
  nombre: string
  documento: string | null
  telefono: string | null
  /** C-02 (auditoría 2026-08-10): faltaba, Equipo no podía asociar foto al integrante.
   * WS-C (2026-11-30): lista de FotoRaw con alt y pie (máx. una). Leer con leerFotoEscalar(). */
  fotos: FotoRaw[]
  /** D-08a: perfil de persona necesita un dato de contacto además del teléfono. */
  email: string | null
  /** F10 (2026-08-15): datos legales/RRHH del empleado. */
  direccion: string | null
  referencia1Nombre: string | null
  referencia1Relacion: string | null
  referencia1Telefono: string | null
  referencia2Nombre: string | null
  referencia2Relacion: string | null
  referencia2Telefono: string | null
  /** F10 (2026-08-17): soft-delete — false = empleado desactivado, oculto de los listados operativos. */
  activo: boolean
}

export interface PersonaRol {
  id: string
  personaId: string
  rolId: RolCanonico
  activo: boolean
  desde: string
}

// --- F3: Producción (REGISTRO §8, mínimo para gates) ---

export interface Modulo {
  id: string
  proyectoId: string
  espacioVarianteId: string | null
  nombre: string
  /** Ciclo de vida: diseño → compras → armado → verificación → despacho → instalación. */
  estado: string
  /** REGISTRO §8: árbol recursivo (self-FK). null = nodo raíz. */
  padreId: string | null
  /** D-16: linaje de ancestros → descendiente (rastreo E-54). [] para raíz; para hijos, [padreId, ...abuelos]. */
  padreLinaje: string[]
  tipoModulo: string | null
  cantidad: number
  /** P-16: string por consistencia con el resto de jornadas/horas del contrato (no float). */
  horasEstimadas: string
  createdAt: string
}

export interface Estimacion {
  id: string
  proyectoId: string
  valor: string
  cantidadModulos: number
  duracionEstimada: string
  factorCrecimiento: number
  createdAt: string
}

export interface EspacioArtefacto {
  id: string
  espacioVarianteId: string
  categoria: 'determinante' | 'electrodomestico' | 'bloqueante' | 'obra_civil' | 'servicio_tercero'
  dimensionesMm: string | null
  tipoSpecifique: string | null
  ubicacion: string | null
  /** Descripción libre del artefacto (notas técnicas, aclaraciones, condiciones de instalación). */
  descripcion: string | null
  /** Colección de imágenes del artefacto (una o varias al tiempo, orden = orden de galería).
   * WS-C (2026-11-30): FotoRaw con alt y pie. Leer con urlsDe() o leerImagenes(). */
  fotoUrls: FotoRaw[]
  /** Colección de archivos asociados: fichas técnicas en PDF, planos, especificaciones (subidos a R2). */
  archivosUrls: string[]
  requiereVerificacion: boolean
  validadoPor: string | null
  validadoEn: string | null
  createdAt: string
  updatedAt: string
}

// --- F5: Taller, calidad, instalación, entrega, garantía (REGISTRO §8 Producción) ---

export type TipoOrdenTrabajo = 'produccion' | 'garantia'

export interface OrdenTrabajo {
  id: string
  proyectoId: string
  /** REGISTRO §8/§10: enganche de un pedido web (E-44). Nullable — la mayoría de OT nacen de proyectos, no de pedidos. */
  pedidoWebId: string | null
  tipo: TipoOrdenTrabajo
  estado: string
  createdAt: string
}

export interface PedidoWeb {
  id: string
  clienteId: string
  /** null hasta que P-24 lo engancha a producción (E-44); ver disenio_P24_pedidos_web.md. */
  proyectoId: string | null
  estado: string
  totalPedido: string
  createdAt: string
}

export interface CitacionCalidad {
  id: string
  proyectoId: string
  /** REGISTRO §8: jsonb — subconjunto de nodos citados (despacho parcial). */
  modulosIds: string[]
  /** 'citada' | 'atendida' (P-17 R2: sin citación con estado 'citada' el veredicto queda deshabilitado). */
  estado: string
  fecha: string
  createdAt: string
}

/** REGISTRO §6 dice schema/calidad/instalacion; P-20 (garantía) también dispara reprocesos —
 * 'garantia' agregado por consistencia entre pantallas (decisión a revisar por Supervisor).
 * 'recepcion' agregado en P-14 (disenio_P14_recepcion_material.md): recepción de material
 * defectuosa dispara reproceso igual que calidad/instalación/garantía. */
export type OrigenReproceso = 'schema' | 'calidad' | 'instalacion' | 'garantia' | 'recepcion'

export interface Reproceso {
  id: string
  proyectoId: string
  origen: OrigenReproceso
  moduloId: string | null
  culpable: string | null
  granularidad: 'modulo' | 'componente' | null
  descripcion: string | null
  estado: string
  createdAt: string
}

export type EstadoInstalacion = 'programada' | 'en_curso' | 'instalada' | 'fallida'

export interface Instalacion {
  id: string
  proyectoId: string
  rangoFechaInicio: string
  rangoFechaFin: string
  estado: EstadoInstalacion
  /** P-18 R4: FK al check_produccion que adelantó la instalación (nullable). */
  adelantadaPor: string | null
  createdAt: string
  updatedAt: string
}

export type EstadoActaEntrega = 'generada' | 'enviada' | 'firmada'

export interface ActaEntrega {
  id: string
  proyectoId: string
  pdfUrl: string | null
  estado: EstadoActaEntrega
  /** P-19 R2: default 12, editable. */
  holguraOperativaDias: number
  fotos: FotoRaw[]
  observaciones: string | null
  createdAt: string
  updatedAt: string
}

export type EstadoCasoGarantia = 'reportado' | 'diagnosticado' | 'en_reparacion' | 'resuelto' | 'cerrado'

export interface CasoGarantia {
  id: string
  proyectoId: string
  moduloId: string | null
  /** No está en las "columnas usadas" de P-20 pero sí en sus relaciones REGISTRO §8; agregado para
   * soportar R5 (el cliente solo ve sus propios casos) sin depender de un join a proyectos. */
  clienteId: string | null
  descripcion: string
  fotos: FotoRaw[]
  estado: EstadoCasoGarantia
  /** P-20 R2: fecha_reporte ≤ fecha de entrega + proyectos.garantiaAnios. */
  dentroGarantiaContractual: boolean
  fechaReporte: string
  diagnostico: string | null
  solucionAplicada: string | null
  createdAt: string
  updatedAt: string
}

export interface CitaGarantia {
  id: string
  casoId: string
  proyectoId: string
  fecha: string
  diagnosticadoPor: string | null
  resultado: string | null
  createdAt: string
}

// --- F6: Finanzas (REGISTRO §9) ---

export interface CuentaFinanciera {
  id: string
  nombre: string
  /** 'caja' | 'caja_menor' | 'banco' | 'billetera_digital' | 'otro' ... */
  tipo: string
  saldoInicial: string
  saldoActual: string
  createdAt: string
}

export type TipoMovimientoFinanciero = 'debito' | 'credito'
/** t-181: un movimiento anulado revierte el saldo pero se conserva en el libro (auditoría). */
export type EstadoMovimientoFinanciero = 'asentado' | 'anulado'

export interface MovimientoFinanciero {
  id: string
  fecha: string
  descripcion: string
  tipo: TipoMovimientoFinanciero
  estado: EstadoMovimientoFinanciero
  monto: string
  cuentaOrigenId: string | null
  cuentaDestinoId: string | null
  obligacionId: string | null
  ordenCompraId: string | null
  proyectoId: string | null
  contratoId: string | null
  /** A quién se pagó (P-21 columnas). */
  socioId: string | null
  /** t-181: proveedor asociado a una salida (opcional). */
  proveedorId: string | null
  medioPago: string | null
  comprobanteUrl: string | null
  prioridadPago: number | null
  createdAt: string
}

/** t-181: entrada/salida manual del libro contable simplificado. */
export interface MovimientoManualInput {
  /** Id generado por el cliente para idempotencia y optimismo (la PK ya es UUID). */
  id?: string
  /** 'entrada' = ingreso (credito) | 'salida' = egreso (debito). */
  tipo: 'entrada' | 'salida'
  fecha: string
  descripcion: string
  monto: string
  cuentaId: string
  /** Solo salidas: proveedor del catálogo. */
  proveedorId?: string | null
  proyectoId?: string | null
  /** Imagen o PDF del comprobante subido a R2. */
  comprobanteUrl?: string | null
}

/** t-181: edición de un movimiento ya registrado. El tipo y la cuenta no se cambian
 *  (cambiar de cuenta sería otro movimiento); sí se puede completar el proveedor/proyecto
 *  que faltó o corregir monto/descripción/comprobante. */
export interface MovimientoManualEdicionInput {
  fecha: string
  descripcion: string
  monto: string
  proveedorId?: string | null
  proyectoId?: string | null
  comprobanteUrl?: string | null
}

export type OrigenObligacion = 'contrato_hito' | 'proveedor' | 'diseno_3d' | 'nomina' | 'comision' | 'arriendo'
export type EstadoObligacion = 'pendiente' | 'parcial' | 'pagado' | 'atrasada'

export interface ObligacionPendiente {
  id: string
  descripcion: string
  origen: OrigenObligacion
  montoTotal: string
  montoPagado: string
  fechaVencimiento: string
  estado: EstadoObligacion
  personaId: string | null
  clienteId: string | null
  proveedorId: string | null
  proyectoId: string | null
  contratoId: string | null
  hitoId: string | null
  /** P-21/P-23 Fix: FK a la OrdenCompra que originó esta obligación (cuando origen='proveedor'). */
  ordenCompraId: string | null
  /** P-22 R1: solo requeridas cuando origen='comision'. */
  baseCalculo: string | null
  porcentaje: string | null
  tipoComision: string | null
  cantidadModulos: number | null
  desfaseId: string | null
  /** Solo para origen='arriendo'. */
  periodicidad: string | null
  /** E-30: se descuenta del primer hito (anticipo) si el diseño 3D ya fue pagado. */
  deduccionDiseno3d: boolean
  createdAt: string
}

// --- F7 (Compras): proveedores y órdenes de compra (REGISTRO §7) — necesarias como contexto de F5/F6 ---

export interface Proveedor {
  id: string
  nombre: string
  nit: string | null
  /** Columna `proveedores.categoria` — ya existe en el schema (F10). */
  categoria?: string | null
  /** Texto libre: qué vende, condiciones, notas de negociación, etc. */
  descripcion?: string | null
  /** Persona de contacto comercial y su cargo. */
  contactoNombre?: string | null
  contactoCargo?: string | null
  email?: string | null
  whatsapp?: string | null
  telefonoComercial: string | null
  telefonoAlterno?: string | null
  direccionDespacho: string | null
  ciudad: string | null
  medioPago: string | null
  diasEntregaDefault: number | null
  transportadora: string | null
  tarifaFlete: string | null
  createdAt: string
}

export interface Banco {
  id: string
  nombre: string
  /** Código ACH/Compensación cuando se conozca. */
  codigo: string | null
  activo: boolean
  createdAt: string
}

export type TipoCuentaProveedor = 'banco' | 'nequi' | 'daviplata' | 'bre_b' | 'otro'
/** Tipo de llave de pago inmediato (Nequi/Daviplata/Bre-B). */
export type TipoLlaveProveedor = 'telefono' | 'email' | 'documento' | 'alfanumerica'

export interface ProveedorCuentaBancaria {
  id: string
  proveedorId: string
  tipo: TipoCuentaProveedor
  /** Nombre corto para reconocerla en la UI (ej. "Bancolombia ahorros"). */
  alias: string | null
  /** FK al catálogo `bancos` — solo cuando tipo='banco'. */
  bancoId: string | null
  /** ahorros | corriente — solo cuando tipo='banco'. */
  tipoCuenta: string | null
  numeroCuenta: string | null
  titular: string | null
  documentoTitular: string | null
  /** Solo para Nequi/Daviplata/Bre-B. */
  tipoLlave: TipoLlaveProveedor | null
  llave: string | null
  esPrincipal: boolean
  activa: boolean
  notas: string | null
  createdAt: string
  updatedAt: string
}

export type EstadoOrdenCompra = 'solicitada' | 'aprobada' | 'en_pago' | 'pagada' | 'recibida_verificada' | 'rechazada' | 'cancelada'
export type MecanicaPagoOC = 'anticipo_saldo' | 'unico' | 'subcontratacion'

export interface OrdenCompra {
  id: string
  codigoOrden: string
  /** REGISTRO §7: nullable — E-45 operativa (ej. reposición de herramientas) no cuelga de un proyecto. */
  proyectoId: string | null
  proveedorId: string
  montoTotal: string
  anticipoMonto: string | null
  estado: EstadoOrdenCompra
  mecanicaPago: MecanicaPagoOC
  fechaRecepcionEsperada: string | null
  tiempoEntregaDias: number | null
  createdAt: string
  updatedAt: string
}

export interface RegistroGateCaja {
  id: string
  ordenCompraId: string
  fecha: string
  montoSolicitado: string
  saldoDisponible: string
  bloqueado: boolean
  decision: string | null
  resolucion: string | null
  createdAt: string
}

export type EstadoCuentaCobro = 'emitida' | 'vinculada' | 'pagada' | 'anulada'

export interface CuentaCobroProveedor {
  id: string
  proveedorId: string
  ordenCompraId: string | null
  /** P-23 Fix: FK a la ObligacionPendiente específica creada cuando se emitió esta cuenta de cobro. */
  obligacionId: string | null
  concepto: string
  valor: string
  estado: EstadoCuentaCobro
  firmaDigital: string
  urlDocumento: string | null
  fechaEmision: string
  fechaVencimiento: string | null
  createdAt: string
}

// --- F4: Compras (P-13/P-14/P-15, disenio_P13/P14/P15) ---

export interface ItemOrdenCompra {
  id: string
  ordenCompraId: string
  /** D-04 vía 2: nullable — un ítem "a pedido" (ej. tableros cortados a medida por un tercero)
   * no siempre corresponde a un producto de catálogo preexistente. Si es null, `especificacion`
   * describe el pedido. */
  productoCatalogoId: string | null
  /** D-04 vía 2: obligatorio cuando `productoCatalogoId` es null — la especificación del ítem
   * a pedido (medidas, acabado, proveedor sugerido, etc.). Null cuando el ítem sí viene de catálogo. */
  especificacion: string | null
  cantidadEsperada: number
  recibidoCantidad: number
  sinDefectos: boolean
}

export type EstadoRecepcionMaterial = 'pendiente' | 'recibido_verificado' | 'recibido_defectuoso'

export interface RecepcionMaterial {
  id: string
  ordenCompraId: string
  /** REGISTRO §7: nullable — OC operativa no cuelga de proyecto. */
  proyectoId: string | null
  checkPedidoBien: boolean
  checkDespachoBien: boolean
  checkMaterial: boolean
  estado: EstadoRecepcionMaterial
  descripcionDefecto: string | null
  createdAt: string
}

/** D-05 (2026-08-10): 'mantenimiento' colapsado con 'reparacion' — ambos capturaban la misma
 * señal (fuera de servicio temporal) sin distinción real (Axioma 1, Independencia). */
export type EstadoOperativoHerramienta = 'operativa' | 'reparacion' | 'fuera_servicio' | 'necesita_reposicion'

export interface Herramienta {
  id: string
  nombre: string
  estadoOperativo: EstadoOperativoHerramienta
  valor: string
  /** WS-C (2026-11-30): FotoRaw con alt y pie (máx. una). Leer con leerFotoEscalar(). */
  fotos: FotoRaw[]
  proveedorId: string | null
  /** Orden de compra operativa disparada por E-45 mientras está en 'necesita_reposicion'. */
  ordenCompraReposicionId: string | null
  createdAt: string
}

// --- F7: Documentación del proyecto (P-26, disenio_P26_documentacion_proyecto.md) ---
// Entidad materializada acá: existía solo en pases históricos de diseño (d3_schema_consolidado.md),
// nunca en REGISTRO_DE_ENTIDADES.md ni en lib/db/schema.ts. Se promueve al REGISTRO al abrir código.

export type AlojadorDocumento = 'r2' | 'drive_veta_erp'

/** Macro-fase, mismo vocabulario que proyectos.estado agrupado en P-01 (app/erp/comercial/page.tsx). */
export type MacroFaseProyecto = 'pre_venta' | 'cotizacion' | 'produccion' | 'instalacion' | 'post_venta'

export interface DocumentoProyecto {
  id: string
  proyectoId: string
  etapa: MacroFaseProyecto
  alojador: AlojadorDocumento
  /** WS-C (2026-11-30): antes `url: string`. Imagen (r2) o enlace de Drive (un elemento). Leer con leerImagenes(). */
  imagenes: FotoRaw[]
  nombre: string
  createdAt: string
}

// --- F-02: Tienda web (REGISTRO §2/§10) ---

/** REGISTRO §2 (FLAG4): pendiente de decisión final de taxonomía única — se crea acá con el alcance
 * mínimo que pide F-02 (árbol de categorías de tienda). NO se conecta a productos_catalogo.categoriaComercial
 * (ese campo sigue siendo texto libre, sin FK, por decisión explícita de la pasada P-27). */
export interface Categoria {
  id: string
  nombre: string
  /** 'tienda' | 'portafolio' | ... */
  tipo: string
  padreId: string | null
  activo: boolean
}

export enum SHOP_CATEGORIAS {
  COCINAS = 'Cocinas',
  CLOSET = 'Closets',
  ESTUDIO = 'Estudios',
  COMEDO = 'Comedores',
  BAÑO = 'Baños'
}

export interface ProductoTienda {
  id: string
  /** Componente principal/representativo (compat, usado por `/colecciones/[id]` para
   * mostrar datos base). La composición real de N componentes vive en
   * `ProductoTiendaComponente` — ver disenio_p27 §6.2 (2026-08-11). */
  catalogoId: string
  descripcionDiseno: string | null
  imagenPrincipalUrl: string | null
  categoria: SHOP_CATEGORIAS
  /** Distinto de `productos_catalogo.publicadoWeb`: ese es el flag de publicación en la CLASE (P-27,
   * área diseño-desarrollo); este es el flag de visibilidad de la fila de EXTENSIÓN de tienda (F-02,
   * área comercial/sitio público) — mismo producto puede tener una fila de tienda sin estar aún visible. */
  visibleEnTienda: boolean
  /** F-02 R2: precio web fijo, independiente de productos_catalogo.precioPublico. */
  valorTienda: string
  inventarioDisponible: number
  calificacionPromedio: number | null
  createdAt: string
  updatedAt: string
}

/** Composición de un producto de tienda (diseño consolidado) a partir de N
 * componentes del catálogo — disenio_p27_catalogo_diseno_desarrollo.md §6.2
 * (2026-08-11). Resuelve que "un ítem cotizado nunca se convierte en producto
 * de tienda": un ProductoCatalogo solo entra a la tienda si algún
 * ProductoTiendaComponente lo referencia. */
export interface ProductoTiendaComponente {
  id: string
  productoTiendaId: string
  catalogoId: string
  cantidad: string
  createdAt: string
  updatedAt: string
}

export interface CatalogoAcabado {
  id: string
  nombre: string
  familia: string | null
  color: string | null
  colorHex: string | null
  textura: string | null
  precioDiferencial: string | null
  imagenTexturaUrl: string | null
  /** t-172 (2026-09-30): marca comercial (ej. "Pelikano", "Formica", "Egger"), separada del nombre del color. */
  marca: string | null
}

/**
 * t-172 (2026-09-30): puente INSTANCIA — qué acabados concretos tiene un espacio cotizado,
 * cada uno con su propio texto libre de destino ("fachadas módulo X", "mesón de isla").
 * Reemplaza a `EspacioVariante.colores` (jsonb) como fuente de verdad. Mismo patrón que
 * `GrupoItem` (t-157): tabla NUEVA y SEPARADA, sin relación con `Modulo` (producción).
 */
export interface EspacioVarianteAcabado {
  id: string
  espacioVarianteId: string
  acabadoId: string
  descripcionUso: string
  orden: number
  createdAt: string
}

/** Puente CLASE (REGISTRO §2): qué acabados aplican a un producto de catálogo. */
export interface CatalogoProductoAcabado {
  id: string
  productoCatalogoId: string
  acabadoId: string
  esDefault: boolean
}

export interface AcabadoMuestra {
  id: string
  acabadoId: string
  imagenMuestraUrl: string | null
  disponibleWeb: boolean
}

// --- F-03: Portafolio de proyectos (REGISTRO §10) ---

// Decisión T-03 (2026-08-12): agregar campo `barrio` para ubicación real (I-049).
export interface Portafolio {
  id: string
  /** t-146 (2026-08-31): nullable — las entradas de portafolio pueden ser libres (sin proyecto) o estar relacionadas a un proyecto. */
  proyectoId: string | null
  titulo: string
  descripcionComercial: string | null
  categoriaEspacio: string
  /** Espacio de origen dentro del proyecto — cuando está seteado, categoriaEspacio se hereda de él. */
  espacioVarianteId: string | null
  materialesDestacados: string[]
  /** F-03 R2: rango estimado ("desde $8M COP"), nunca cifra exacta — validado en UI, no en el store. */
  precioReferencial: string | null
  /** Fotografía profesional del proyecto entregado (I-016). */
  imagenPortafolioUrl: string | null
  /** Galería de imágenes del proyecto para el portafolio público (máx. 10). */
  /** WS-D (2026-11-30): FotoRaw con alt y pie. Leer con urlsDe(); escribir con galeriaAGuardar(). */
  galeriaPortafolioUrl: FotoRaw[]
  /** Ubicación real del proyecto (barrio, no inventado — I-049). Ej: "Chicó", "Chapinero". */
  barrio: string | null
  /** Tipo de proyecto para el teaser (opcional). Ej: "Residencial", "Comercial". */
  tipoProyecto: string | null
  publicado: boolean
  destacado: boolean
  orden: number
  slug: string
  createdAt: string
  updatedAt: string
}

// Renders conceptuales (F09, 2026-08-17): diseños propios, no proyectos reales entregados —
// relleno visual por categoría mientras esa categoría no tiene fotos reales publicadas. Se
// muestran siempre etiquetados "Render conceptual" en público (regla anti-invención del arnés).
export interface RenderConceptual {
  id: string
  tipoEspacio: string
  imagenUrl: string
  titulo: string | null
  visible: boolean
  orden: number
  createdAt: string
}

// Atributos técnicos (2026-08-25): tarjetas del slider "Validación Técnica" de cada landing de
// espacio (antes hardcodeadas en lib/data/espacios-atributos.ts). Sin campo de "folio": el
// slider público agrupa de a 4 según `orden`, el número mostrado ("01", "02"...) se deriva de la
// posición, no se guarda.
export interface AtributoTecnico {
  id: string
  tipoEspacio: string
  titulo: string
  cuerpo: string
  badge: string | null
  imagenUrl: string | null
  visible: boolean
  orden: number
  createdAt: string
}

// t-147 (2026-08-31): taxonomía orgánica de espacios (catalogo_espacios_arquitectonicos) —
// independiente de las 7 landings. Tipa y modula espacios; crear uno aquí jamás genera landing.
export interface CatalogoEspacioArquitectonico {
  id: string
  /** Prefijo ESP-* (espacio de nombres distinto al de la landing, ej. 'cocina'). */
  codigo: string
  nombre: string
  descripcion: string | null
  unidadBase: 'metro_lineal' | 'metro_cuadrado' | 'metro_cubico' | null
  rangoMinimo: string | null
  rangoMaximo: string | null
  ejemploTamanio: string | null
  modulosTipicosJson: unknown
  createdAt: string
}

// --- Testimonios (REGISTRO §10, DC-1 ACTIVA 2026-08-09) ---
// Especificación: contenido (texto real), rating (1-5), curado, aprobado, publicado, fuente (GBP/WhatsApp/Notion/video), barrio (I-013), tipo_proyecto, url_fuente, fecha_publicacion.
export interface Testimonio {
  id: string
  contenido: string
  /** 2026-08-19: nombre del autor (texto libre, reseñas reales de GBP). */
  nombreAutor: string | null
  rating: number | null
  curado: boolean
  aprobado: boolean
  publicado: boolean
  fuente: 'GBP' | 'WhatsApp' | 'Notion' | 'video' | 'otro'
  barrio: string | null
  tipoProyecto: string | null
  urlFuente: string | null
  fechaPublicacion: string | null
  clienteId: string | null
  proyectoId: string | null
  createdAt: string
  updatedAt: string
}

// --- Propuestas versionadas (decisión axiomática 2026-09-10, Decisión 2 — cierra t-156) ---
// Insert-only, nunca update: cada fila es un snapshot JSONB inmutable de PropuestaPublicaData
// (lib/data/actions/public.ts) tal como se veía al momento de publicar. `version` + `proyectoId`
// es la relación declarada (DP6) — "la vigente" es siempre MAX(version), sin campo booleano
// `esActual` que pueda quedar en dos filas a la vez.
export interface PropuestaVersion {
  id: string
  proyectoId: string
  version: number
  /** Nombre libre opcional (ej. "Ajuste post-reunión") — control de versiones más amigable
   * para el empleado (2026-09-11), para no depender solo del número de versión. */
  nombre: string | null
  /** PropuestaPublicaData serializado — tipado unknown acá para no acoplar contracts.ts a
   * lib/data/actions/public.ts; el caller hace el cast. */
  snapshotJson: unknown
  publicadaEn: string
  publicadaPorId: string | null
}

export type TipoModuloArtefacto = 'imagen' | 'plano_armado' | 'orden_armado' | 'modelo_3d'
export type FuenteModuloArtefacto = 'heredado_catalogo' | 'dedicado_proyecto'

/** REGISTRO §8: assets de producción por NODO de módulo (imagen/plano/3D). No confundir con
 * `EspacioArtefacto` (instancia de objeto físico del espacio, ej. electrodoméstico) — dominio distinto. */
export interface ModuloArtefacto {
  id: string
  moduloId: string
  tipo: TipoModuloArtefacto
  fuente: FuenteModuloArtefacto
  url: string
  createdAt: string
}

// --- F-15: Bitácora de Diseño (Blog / Sistema de Proyectos) ---

export type BitacoraCategoria = 'casos_estudio' | 'materiales_tecnica' | 'diseno_arquitectura' | 'mantenimiento'

export interface BitacoraArticulo {
  id: string
  slug: string
  titulo: string
  extracto: string
  contenidoLargo: string
  categoria: BitacoraCategoria
  imagenPortada: string | null
  fechaPublicacion: string
  autorId: string | null
  proyectoRelacionadoId: string | null
  publicado: boolean
  createdAt: string
  updatedAt: string
}

export interface UsuarioMock {
  id: string
  email: string
  nombre: string
  rol: string
}

// ── F-08-ext · Modo Presentación Comercial (ZN-004) ──────────────────────
export type CategoriaNotaReunion =
  | 'requisito_cliente'
  | 'cambio_diseno'
  | 'cambio_presupuesto'
  | 'acuerdo'
  | 'libre'

export interface NotaReunion {
  id: string
  proyectoId: string
  espacioVarianteId: string | null
  categoria: CategoriaNotaReunion
  contenido: string
  creadoPor: string | null
  createdAt: string
}

export interface DataStore {
  proyectos: {
    listar(): Proyecto[]
    obtenerPorId(id: string): Proyecto | undefined
    actualizarEstado(id: string, estado: string): Promise<Proyecto | null>
    actualizarParametrosFinancieros(id: string, partial: Partial<Pick<Proyecto, 'aplicaIva' | 'porcentajeIva' | 'garantiaAnios' | 'costosOperativos' | 'imprevistosInstalacion' | 'descuentoComercial' | 'ajusteArbitrario'>>): Promise<Proyecto | null>
    /** P-12 (D-15): designa el verificador único del proyecto (= comercial vendedor, I-035). Setea verificadorId y comercialVendedorId con el mismo valor. */
    actualizarVerificador(id: string, verificadorId: string): Promise<Proyecto | null>
    /** t-143: edición flexible de datos maestros de la cotización — nombre, cliente, tipo, obra, descripción semántica, días de entrega y ajustes financieros (costos, imprevistos, descuento, ajuste). */
    actualizar(id: string, partial: Partial<Pick<Proyecto, 'nombreProyecto' | 'clienteId' | 'tipoProyecto' | 'direccionObra' | 'descripcionSemantica' | 'diasEntregaEstimados'>>): Promise<Proyecto | null>
    crear(data: Partial<Proyecto> & { nombreProyecto: string }): Promise<Proyecto>
    /** Elimina una cotización en estado lead (`activa`) con todos sus datos asociados.
     * Rechaza si el proyecto no está en `activa` o si ya tiene contrato. Retorna true si borró. */
    eliminar(id: string): Promise<boolean>
    historialEstado(proyectoId: string): ProyectosEstadosHistorial[]
  }
  clientes: {
    listar(): Cliente[]
    obtenerPorId(id: string): Cliente | undefined
    crear(data: Partial<Cliente> & { nombre: string }): Promise<Cliente>
    /** t-143: edición de datos maestros del cliente (nombre, documento, teléfono, email, domicilio). */
    actualizar(id: string, partial: Partial<Omit<Cliente, 'id'>>): Promise<Cliente | null>
  }
  espacios: {
    porProyecto(proyectoId: string): EspacioVariante[]
    crear(data: Partial<EspacioVariante> & { proyectoId: string; nombreEspacio: string }): Promise<EspacioVariante>
    actualizarJornadas(id: string, jornadas: { jornadasDesarrolloTecnico: string; jornadasEnsamblajeTaller: string; jornadasInstalacionObra: string }): Promise<EspacioVariante | null>
    actualizar(id: string, partial: Partial<Pick<EspacioVariante, 'nombreEspacio' | 'nombreVariante' | 'tipoEspacio' | 'descripcion' | 'activa' | 'visibleEnPropuestaPublica' | 'fotosEspacio' | 'fotosDisenio' | 'fotosReferencia'>>): Promise<EspacioVariante | null>
    /**
     * Duplica una variante existente. Sin `nuevoNombreEspacio`: agrega una variante nueva
     * al mismo espacio (mismo `nombreEspacio`, `activa: false`). Con `nuevoNombreEspacio`:
     * duplica el espacio completo como grupo nuevo. `vacio: true` copia solo proyectoId/nombreEspacio;
     * `vacio: false` clona todos los campos y también los items/artefactos asociados.
     */
    duplicar(id: string, opciones: { vacio: boolean; nuevoNombreEspacio?: string }): Promise<EspacioVariante | null>
    /** Marca esta variante como la activa de su grupo (mismo nombreEspacio) y desactiva a las demás. Solo una variante activa por grupo cuenta para totales/contrato. */
    marcarActiva(id: string): Promise<EspacioVariante | null>
    /**
     * ZN-003 · P3: elimina una variante con Clean Delete protegido por Guardia de
     * Integridad (rechaza variantes que ya entraron a producción: con BOM o módulos).
     * Cascada: artefactos → ítems → espacio_variantes. Lanza `VarianteNoEliminableError`
     * si la guardia falla; retorna false si la variante no existe.
     */
    eliminar(id: string): Promise<boolean>
  }
  // --- Plantillas de espacio (clase/blueprint, sin proyecto) ---
  plantillas: {
    listar(): PlantillaEspacio[]
    obtener(id: string): PlantillaEspacioHidratado | undefined
    crear(data: Partial<PlantillaEspacio> & { nombre: string }): Promise<PlantillaEspacio>
    actualizar(id: string, patch: Partial<PlantillaEspacio>): Promise<PlantillaEspacio | null>
    eliminar(id: string): Promise<boolean>
    materializar(plantillaId: string, proyectoId: string): Promise<string>
    guardarComoPlantilla(espacioId: string, nombrePlantilla: string): Promise<PlantillaEspacio>
  }
  items: {
    porVariante(varianteId: string): ItemVariante[]
    crear(data: Partial<ItemVariante> & { varianteId: string; catalogoId: string | null; cantidad: string }): Promise<ItemVariante>
    actualizar(id: string, partial: Partial<Pick<ItemVariante, 'catalogoId' | 'cantidad' | 'precioUnitario' | 'nombrePersonalizado' | 'anulado' | 'esReferencial' | 'fuenteReferencial' | 'grupoReferencial' | 'comentario' | 'grupoItemId' | 'fotoUrl' | 'marca' | 'referencia' | 'color' | 'dimensiones' | 'acabado' | 'espesor' | 'camposPersonalizados'>>): Promise<ItemVariante | null>
    eliminar(id: string): Promise<boolean>
  }
  // --- Grupos de ítems de cotización (t-157, 2026-09-10) — árbol Espacio → Grupo → Subgrupo → Ítems ---
  gruposItem: {
    porEspacio(espacioVarianteId: string): GrupoItem[]
    crear(espacioVarianteId: string, nombre: string, padreId?: string | null): Promise<GrupoItem>
    actualizar(id: string, cambios: Partial<Pick<GrupoItem, 'nombre' | 'padreId' | 'orden'>>): Promise<GrupoItem | null>
    /**
     * Decisión de diseño (t-157): bloquea con `false` si el grupo tiene subgrupos hijos
     * (evita huérfanos recursivos silenciosos — habría que decidir qué hacer con los nietos).
     * Si no tiene subgrupos pero sí ítems asignados directamente, los reasigna a "sin grupo"
     * (`grupoItemId = null`) y luego borra el grupo — la agrupación es opcional, así que perder
     * el grupo nunca debe perder el ítem.
     */
    eliminar(id: string): Promise<boolean>
  }
  artefactos: {
    porEspacio(espacioVarianteId: string): EspacioArtefacto[]
    crear(data: Partial<EspacioArtefacto> & { espacioVarianteId: string; categoria: EspacioArtefacto['categoria'] }): Promise<EspacioArtefacto>
    actualizar(id: string, partial: Partial<Pick<EspacioArtefacto, 'dimensionesMm' | 'tipoSpecifique' | 'ubicacion' | 'descripcion' | 'fotoUrls' | 'archivosUrls'>>): Promise<EspacioArtefacto | null>
  }
  catalogo: {
    listar(): ProductoCatalogo[]
    buscar(query: string): ProductoCatalogo[]
    obtenerPorId(id: string): ProductoCatalogo | undefined
    /** P-27 R1-R6 + t-165 (SKU autogenerado): el SKU NO se recibe — se genera server-side
     * (abreviatura de la descripción + YYMMDD del día de guardado + sufijo -N ante colisión).
     * Valida descripción requerida, precios coherentes (≥0, directo≤público), stock≥0. Retorna null si alguna regla falla. */
    crear(data: Partial<Omit<ProductoCatalogo, 'id' | 'sku' | 'createdAt'>> & { descripcion: string; unidadMedida: string }): Promise<ProductoCatalogo | null>
    /** P-27 R1-R6 reaplicadas sobre el estado final; R5: publicadoWeb=true exige precioPublico e imagenUrl.
     * t-165: el SKU es INMUTABLE — no se acepta en el partial (resta de la firma). */
    actualizar(id: string, partial: Partial<Omit<ProductoCatalogo, 'id' | 'sku' | 'createdAt'>>): Promise<ProductoCatalogo | null>
    /** P-27 #8/R8: soft-delete (anulado=true) — no rompe totales históricos de items_variante existentes. */
    eliminar(id: string): Promise<boolean>
  }
   parametros: {
     listar(): Parametro[]
     obtenerPorClave(clave: string): Parametro | undefined
     transicionesProyecto(): TransicionesProyecto
     actualizar(clave: string, datos: Partial<Parametro>): Promise<void>
   }
  contratos: {
    porProyecto(proyectoId: string): Contrato | undefined
    crear(data: DatosContratoNuevo): Promise<Contrato>
    /** t-166: edita un contrato existente (y opcionalmente reemplaza su plan de pagos).
     *  Devuelve `null` si el contrato no existe — la UI decide si era un alta o una edición
     *  ANTES de llamar, con `porProyecto`. */
    actualizar(id: string, data: DatosContratoEdicion): Promise<Contrato | null>
  }
  hitos: {
    porContrato(contratoId: string): HitoPago[]
  }
  auth: {
    usuarioActual(): UsuarioMock
  }
  // --- F3: Cronograma y control ---
  cronogramas: {
    porProyecto(proyectoId: string): Cronograma | undefined
    obtenerPorId(id: string): Cronograma | undefined
    crear(data: { proyectoId: string }): Promise<Cronograma>
  }
  cronogramaEtapas: {
    porCronograma(cronogramaId: string): CronogramaEtapa[]
    crear(data: {
      cronogramaId: string
      linea: LineaCronograma
      etapa: EtapaCronograma
      fechaIdeal: string
      fechaReal: string
      estado: string
    }): Promise<CronogramaEtapa>
  }
  desfases: {
    porProyecto(proyectoId: string): DesfaseCronograma[]
    /** Aplica E-33: crea el desfase, valida P33, y recalcula SOLO la línea interna del cronograma (I-034). */
    aplicar(proyectoId: string, data: { causa: CausaDesfase; composicionCausal: { origen: string; aporteDias: number }[]; motivo: string; diasDesfase: number }): Promise<DesfaseCronograma | null>
    /** E-33/D4: decisión manual, solo gerente, justificación obligatoria. La autoría la pone el servidor desde la sesión. */
    decisionManual(desfaseId: string, data: { decisionManual: string }): Promise<DesfaseCronograma | null>
  }
  checks: {
    porProyecto(proyectoId: string): CheckProduccion[]
    crear(proyectoId: string, data: { ratioInsumos: number; ratioPagos: number; ratioProduccion: number }): Promise<CheckProduccion>
    /** R10: anular la sugerencia exige override_justificacion antes de habilitar Confirmar. */
    confirmar(checkId: string, data: { desenlaceFinal: DesenlaceCheck; overrideJustificacion?: string }): Promise<CheckProduccion | null>
  }
  novedades: {
    porProyecto(proyectoId: string): NovedadCritica[]
    crear(proyectoId: string, data: { descripcion: string; fase: string; ventanaSlaHoras: number }): Promise<NovedadCritica>
    actualizarEstado(id: string, estado: EstadoNovedadCritica, escaladoA?: string): Promise<NovedadCritica | null>
  }
  comunicaciones: {
    porProyecto(proyectoId: string): ComunicacionProgreso[]
    /** R4: filtra comunicaciones visibles al cliente. */
    visiblesAlCliente(proyectoId: string): ComunicacionProgreso[]
    /** R4: solo adelantos positivos (E-59→E-60); nunca atrasos. */
    crear(proyectoId: string, data: { contenido: string; visibleAlCliente?: boolean }): Promise<ComunicacionProgreso | null>
  }
  // --- F3: Desarrollo y schema ---
  schemas: {
    porProyecto(proyectoId: string): SchemaProyecto[]
    crear(proyectoId: string): Promise<SchemaProyecto>
    actualizarEstado(id: string, estado: EstadoSchema): Promise<SchemaProyecto | null>
  }
  bom: {
    porSchema(schemaId: string): BomMaterial[]
    crear(data: { schemaId: string; productoId: string | null; cantidad: string; unidad: string; origen: OrigenBom; homologable: boolean; itemVarianteId?: string | null }): Promise<BomMaterial>
  }
  verificaciones: {
    porProyecto(proyectoId: string): Verificacion[]
    /**
     * tipoGate='schema' (E-18): guard verificador único (D3/I-035). Mueve el estado del proyecto.
     * tipoGate='calidad' (E-24, P-17): R1 verificador = proyectos.verificadorId; R2 exige citación
     * 'citada' pendiente (si no hay, retorna null); R3 rechazo dispara reprocesos(origen='calidad');
     * R4 el proyecto NO cambia de estado al aprobar (determinismo anti-reapertura).
     */
    emitirVeredicto(data: { proyectoId: string; tipoGate: TipoGate; veredicto: VeredictoGate; verificadorId: string }): Promise<Verificacion | null>
  }
  retomas: {
    porProyecto(proyectoId: string): Retoma | undefined
    guardar(proyectoId: string, data: { medidas?: Record<string, unknown>; fotos?: string[]; anomaliaDetectada?: boolean }): Promise<Retoma>
  }
  cambiosContrato: {
    porProyecto(proyectoId: string): CambioContrato[]
    crear(data: { proyectoId: string; tipoCambio: CambioContrato['tipoCambio']; descripcion: string; disparaDesfase: boolean }): Promise<CambioContrato>
  }
  // --- F3: Equipo ---
  personas: {
    listar(): Persona[]
    obtenerPorId(id: string): Persona | undefined
    crear(data: Partial<Pick<Persona, 'documento' | 'telefono' | 'fotos' | 'email' | 'direccion' | 'referencia1Nombre' | 'referencia1Relacion' | 'referencia1Telefono' | 'referencia2Nombre' | 'referencia2Relacion' | 'referencia2Telefono'>> & { nombre: string }): Promise<Persona>
    /** D-08a: edición de datos de contacto desde el perfil (vista gerente). F10 2026-08-15: + dirección/referencias. */
    actualizar(id: string, data: Partial<Pick<Persona, 'nombre' | 'documento' | 'telefono' | 'fotos' | 'email' | 'direccion' | 'referencia1Nombre' | 'referencia1Relacion' | 'referencia1Telefono' | 'referencia2Nombre' | 'referencia2Relacion' | 'referencia2Telefono'>>): Promise<Persona | null>
    /** F10 (2026-08-17): soft-delete — desactiva la persona y todos sus roles activos (cascada a nivel app). */
    desactivar(id: string): Promise<Persona | null>
    reactivar(id: string): Promise<Persona | null>
  }
  personasRoles: {
    activos(): PersonaRol[]
    asignar(personaId: string, rolId: RolCanonico): Promise<PersonaRol>
    /** F10 (2026-08-17): revoca un rol específico sin tocar los demás. */
    desasignar(personaId: string, rolId: RolCanonico): Promise<PersonaRol | null>
  }
  // --- F3: Producción (mínimo para gates) ---
  modulos: {
    porProyecto(proyectoId: string): Modulo[]
    /** P-16 R2/CA-3: solo avanza si `estado` es la siguiente en la secuencia por_armar→en_armado→armado→en_calidad. */
    actualizarEstado(id: string, estado: string): Promise<Modulo | null>
  }
  estimaciones: {
    porProyecto(proyectoId: string): Estimacion | undefined
  }

  // --- F5: Taller, calidad, instalación, entrega, garantía ---
  ordenesTrabajo: {
    porProyecto(proyectoId: string): OrdenTrabajo[]
    crear(data: { proyectoId: string; tipo: TipoOrdenTrabajo; pedidoWebId?: string | null }): Promise<OrdenTrabajo>
  }
  pedidosWeb: {
    listar(): PedidoWeb[]
    porCliente(clienteId: string): PedidoWeb[]
    crear(data: { clienteId: string; totalPedido: string }): Promise<PedidoWeb>
    actualizarEstado(id: string, estado: string): Promise<PedidoWeb | null>
    /** P-24 R1/R2/E-44: crea ordenes_trabajo(tipo='produccion', pedidoWebId). Reintentar sobre uno ya enganchado no duplica. */
    enganchar(id: string, proyectoId: string): Promise<PedidoWeb | null>
  }
  citacionesCalidad: {
    porProyecto(proyectoId: string): CitacionCalidad[]
    crear(data: { proyectoId: string; modulosIds: string[]; fecha: string }): Promise<CitacionCalidad>
  }
  reprocesos: {
    porProyecto(proyectoId: string): Reproceso[]
    crear(data: { proyectoId: string; origen: OrigenReproceso; moduloId?: string | null; culpable?: string | null; granularidad?: 'modulo' | 'componente' | null; descripcion?: string | null }): Promise<Reproceso>
  }
  instalaciones: {
    porProyecto(proyectoId: string): Instalacion[]
    /** P-18 R1/CA-2: rango ≤5 días. Retorna null si no cumple. */
    programar(data: { proyectoId: string; rangoFechaInicio: string; rangoFechaFin: string }): Promise<Instalacion | null>
    /** Guard P24 (E-24 aprobado, R2). Mueve proyectos.estado → en_instalacion. */
    iniciar(id: string): Promise<Instalacion | null>
    /** Mueve proyectos.estado → instalado (R3). */
    marcarInstalada(id: string): Promise<Instalacion | null>
    /** Crea reprocesos(origen='instalacion') (E-54, R18 modal en UI). */
    marcarFallida(id: string, motivo: string): Promise<Instalacion | null>
  }
  actasEntrega: {
    porProyecto(proyectoId: string): ActaEntrega | undefined
    /** R1: solo si instalaciones.estado='instalada'. Retorna null si no cumple. */
    generar(proyectoId: string, data?: { holguraOperativaDias?: number; fotos?: FotoRaw[]; observaciones?: string | null }): Promise<ActaEntrega | null>
    /** R: exige pdfUrl no vacío. */
    enviar(id: string): Promise<ActaEntrega | null>
    /** R3: mueve proyectos.estado → entregado (E-26), atómico. */
    firmar(id: string): Promise<ActaEntrega | null>
  }
  casosGarantia: {
    porProyecto(proyectoId: string): CasoGarantia[]
    porCliente(clienteId: string): CasoGarantia[]
    /** R1 (proyecto entregado), R2 (calcula dentroGarantiaContractual desde el historial de estados), R4 (máx 5 fotos). Retorna null si alguna falla. */
    reportar(data: { proyectoId: string; moduloId?: string | null; clienteId?: string | null; descripcion: string; fotos?: FotoRaw[] }): Promise<CasoGarantia | null>
    diagnosticar(id: string, diagnostico: string): Promise<CasoGarantia | null>
    /** R6: crea ordenes_trabajo(tipo='garantia'), mueve caso → en_reparacion. */
    crearOrdenReparacion(id: string): Promise<CasoGarantia | null>
    /** Dispara reprocesos(origen='garantia') (E-54); exige dentroGarantiaContractual=true. */
    dispararReproceso(id: string): Promise<CasoGarantia | null>
    resolver(id: string, solucionAplicada: string): Promise<CasoGarantia | null>
    cerrar(id: string): Promise<CasoGarantia | null>
  }
  citasGarantia: {
    porCaso(casoId: string): CitaGarantia[]
    agendar(data: { casoId: string; proyectoId: string; fecha: string }): Promise<CitaGarantia>
  }

  // --- F6: Finanzas ---
  cuentasFinancieras: {
    listar(): CuentaFinanciera[]
    crear(data: { id?: string; nombre: string; tipo: string; saldoInicial?: string; saldoActual?: string }): Promise<CuentaFinanciera>
    /** P-21 R4/E-20: SUM real recalculado en cada consulta, nunca cacheado. */
    disponible(): number
  }
  movimientosFinancieros: {
    listar(): MovimientoFinanciero[]
    porCuenta(cuentaId: string): MovimientoFinanciero[]
    porProyecto(proyectoId: string): MovimientoFinanciero[]
    /** t-181: registra una entrada (credito) o salida (debito) manual y actualiza el saldo. */
    crear(data: MovimientoManualInput): Promise<MovimientoFinanciero>
    /** t-181: edita un movimiento existente y ajusta el saldo si cambia el monto. */
    actualizar(id: string, data: MovimientoManualEdicionInput): Promise<MovimientoFinanciero | null>
    /** t-181: anula (soft delete) y revierte el saldo; el movimiento queda en el libro como anulado. */
    anular(id: string): Promise<MovimientoFinanciero | null>
  }
  obligacionesPendientes: {
    listar(): ObligacionPendiente[]
    porProyecto(proyectoId: string): ObligacionPendiente[]
    /** D-08a: saldos pendientes de comisión de un empleado (Persona). */
    porPersona(personaId: string): ObligacionPendiente[]
    /** D-08a: saldos pendientes hacia un proveedor. */
    porProveedor(proveedorId: string): ObligacionPendiente[]
    crear(data: Partial<ObligacionPendiente> & { descripcion: string; origen: OrigenObligacion; montoTotal: string; fechaVencimiento: string }): Promise<ObligacionPendiente>
    /** P-22 R3: movimiento + monto_pagado en la misma "transacción" (mock, sin tx real). */
    registrarPago(id: string, data: { monto: string; cuentaId: string; medioPago?: string }): Promise<ObligacionPendiente | null>
  }
  ordenesCompra: {
    listar(): OrdenCompra[]
    porProveedor(proveedorId: string): OrdenCompra[]
    crear(data: Partial<OrdenCompra> & { proveedorId: string; montoTotal: string }): Promise<OrdenCompra>
    actualizarEstado(id: string, estado: EstadoOrdenCompra): Promise<OrdenCompra | null>
  }
  registrosGateCaja: {
    listar(): RegistroGateCaja[]
    porOrdenCompra(ordenCompraId: string): RegistroGateCaja[]
  }
  caja: {
    /** P-21 R1/R2/E-20: paga si hay caja disponible; si no, bloquea y registra en registros_gate_caja (retorna null). */
    autorizarPago(data: { ordenCompraId: string; cuentaId: string; medioPago?: string }): Promise<MovimientoFinanciero | null>
  }
  proveedores: {
    listar(): Proveedor[]
    obtenerPorId(id: string): Proveedor | undefined
    crear(data: Partial<Proveedor> & { nombre: string }): Promise<Proveedor>
    actualizar(id: string, data: Partial<Omit<Proveedor, 'id' | 'createdAt'>>): Promise<Proveedor | null>
  }
  bancos: {
    listar(): Banco[]
    crear(data: Partial<Banco> & { nombre: string }): Promise<Banco>
  }
  proveedoresCuentasBancarias: {
    listar(): ProveedorCuentaBancaria[]
    porProveedor(proveedorId: string): ProveedorCuentaBancaria[]
    crear(data: Partial<ProveedorCuentaBancaria> & { proveedorId: string; tipo: TipoCuentaProveedor }): Promise<ProveedorCuentaBancaria>
    actualizar(id: string, data: Partial<Omit<ProveedorCuentaBancaria, 'id' | 'proveedorId' | 'createdAt' | 'updatedAt'>>): Promise<ProveedorCuentaBancaria | null>
    eliminar(id: string): Promise<boolean>
  }

  // --- F4: Compras (P-13/P-14/P-15) ---
  itemsOrdenCompra: {
    porOrdenCompra(ordenCompraId: string): ItemOrdenCompra[]
    /** D-04: exactamente uno de `productoCatalogoId` (vía 1, catálogo) o `especificacion` (vía 2, a pedido) debe venir. Retorna null si vienen ambos o ninguno. */
    crear(data: { ordenCompraId: string; productoCatalogoId?: string | null; especificacion?: string | null; cantidadEsperada: number }): Promise<ItemOrdenCompra | null>
    /** D-04 vía 1: crea todos los ítems sugeridos por `derivarListaCompraSugerida` para una OC de una sola vez. */
    crearDesdeSugeridos(ordenCompraId: string, sugeridos: { productoCatalogoId: string; cantidad: number }[]): Promise<ItemOrdenCompra[]>
  }
  recepcionesMaterial: {
    porOrdenCompra(ordenCompraId: string): RecepcionMaterial[]
    porProyecto(proyectoId: string): RecepcionMaterial[]
    crear(data: { ordenCompraId: string; proyectoId?: string | null }): Promise<RecepcionMaterial>
    /** P-14 R2/R3/E-21: 3/3 checks → recibido_verificado + OC pasa a recibida_verificada (misma operación).
     * Algún check en false exige descripcionDefecto no vacía → recibido_defectuoso. */
    actualizarChecks(id: string, data: { checkPedidoBien: boolean; checkDespachoBien: boolean; checkMaterial: boolean; descripcionDefecto?: string | null }): Promise<RecepcionMaterial | null>
  }
  herramientas: {
    listar(): Herramienta[]
    crear(data: { nombre: string; valor: string; fotos?: FotoRaw[]; proveedorId?: string | null }): Promise<Herramienta>
    actualizarEstado(id: string, estado: EstadoOperativoHerramienta): Promise<Herramienta | null>
    /** P-15 R1/R2/E-45: crea ordenes_compra operativa (proyectoId=null). No duplica si ya hay una OC de reposición abierta. */
    reponer(id: string): Promise<{ herramienta: Herramienta; ordenCompra: OrdenCompra } | null>
  }

  // --- F7: Documentación del proyecto (P-26) ---
  documentosProyecto: {
    porProyecto(proyectoId: string): DocumentoProyecto[]
    crear(data: { proyectoId: string; etapa: MacroFaseProyecto; alojador: AlojadorDocumento; imagenes: FotoRaw[]; nombre: string }): Promise<DocumentoProyecto | null>
    eliminar(id: string): Promise<boolean>
  }

  cuentasCobroProveedor: {
    listar(): CuentaCobroProveedor[]
    porProveedor(proveedorId: string): CuentaCobroProveedor[]
    /** P-23 R2/R4: crea obligaciones_pendientes(origen='proveedor') automáticamente; exige firma digital. */
    crear(data: { proveedorId: string; concepto: string; valor: string; firmaDigital: string; fechaEmision: string; fechaVencimiento?: string | null }): Promise<CuentaCobroProveedor | null>
    /** P-23 R3: el proveedor de la cuenta debe coincidir con el de la OC. */
    vincularOC(id: string, ordenCompraId: string): Promise<CuentaCobroProveedor | null>
    adjuntarFactura(id: string, urlDocumento: string): Promise<CuentaCobroProveedor | null>
    marcarPagada(id: string): Promise<CuentaCobroProveedor | null>
    anular(id: string): Promise<CuentaCobroProveedor | null>
  }

  // --- F-02: Tienda web ---
  categorias: {
    listar(): Categoria[]
    porTipo(tipo: string): Categoria[]
    crear(data: { nombre: string; tipo: string; padreId?: string | null }): Promise<Categoria>
  }
  productosTienda: {
    listar(): ProductoTienda[]
    /** F-02 R1: solo visibleEnTienda=true. */
    visibles(): ProductoTienda[]
    obtenerPorId(id: string): ProductoTienda | undefined
    crear(data: Partial<ProductoTienda> & { catalogoId: string; valorTienda: string }): Promise<ProductoTienda>
    actualizar(id: string, partial: Partial<Pick<ProductoTienda, 'descripcionDiseno' | 'imagenPrincipalUrl' | 'categoria' | 'visibleEnTienda' | 'valorTienda' | 'inventarioDisponible'>>): Promise<ProductoTienda | null>
  }
  productosTiendaComponentes: {
    porProductoTienda(productoTiendaId: string): ProductoTiendaComponente[]
    crear(data: { productoTiendaId: string; catalogoId: string; cantidad: string }): Promise<ProductoTiendaComponente>
    eliminar(id: string): Promise<void>
  }
  catalogoAcabados: {
    listar(): CatalogoAcabado[]
    crear(data: Partial<CatalogoAcabado> & { nombre: string }): Promise<CatalogoAcabado>
    /** t-172/t-173: edición desde la pantalla de administración de acabados. */
    actualizar(id: string, partial: Partial<Omit<CatalogoAcabado, 'id'>>): Promise<CatalogoAcabado | null>
    /** t-174: borrado desde la pantalla de administración. Falla (false) si el acabado está
     *  referenciado por catalogo_producto_acabados/acabados_muestras/espacio_variante_acabados —
     *  las FK no tienen ON DELETE CASCADE a propósito, para no desaparecer un acabado en uso. */
    eliminar(id: string): Promise<boolean>
  }
  // --- Acabados asociados a un espacio de cotización (t-172, 2026-09-30) ---
  espacioVarianteAcabados: {
    porEspacio(espacioVarianteId: string): EspacioVarianteAcabado[]
    /** Reemplazo completo (mismo patrón que el plan de pagos de contratos, t-166): se borra
     *  la asociación anterior del espacio y se reinserta la nueva con `orden` reasignado. */
    reemplazarTodos(espacioVarianteId: string, items: { acabadoId: string; descripcionUso: string }[]): Promise<EspacioVarianteAcabado[]>
  }
  catalogoProductoAcabados: {
    porProducto(productoCatalogoId: string): CatalogoProductoAcabado[]
    crear(data: { productoCatalogoId: string; acabadoId: string; esDefault?: boolean }): Promise<CatalogoProductoAcabado>
  }
  acabadosMuestras: {
    porAcabado(acabadoId: string): AcabadoMuestra[]
    crear(data: { acabadoId: string; imagenMuestraUrl?: string | null; disponibleWeb?: boolean }): Promise<AcabadoMuestra>
  }

  // --- t-147: Taxonomía orgánica de espacios (independiente de las landings) ---
  catalogosEspaciosArquitectonicos: {
    listar(): CatalogoEspacioArquitectonico[]
    crear(data: Partial<CatalogoEspacioArquitectonico> & { codigo: string; nombre: string }): Promise<CatalogoEspacioArquitectonico>
    actualizar(id: string, partial: Partial<Pick<CatalogoEspacioArquitectonico, 'codigo' | 'nombre' | 'descripcion' | 'unidadBase' | 'rangoMinimo' | 'rangoMaximo' | 'ejemploTamanio' | 'modulosTipicosJson'>>): Promise<CatalogoEspacioArquitectonico | null>
    eliminar(id: string): Promise<boolean>
  }

  // --- F-03: Portafolio de proyectos ---
   portafolio: {
     listar(): Portafolio[]
     /** F-03 R1/R4: solo publicado=true, ordenado destacado DESC luego orden ASC. */
     publicados(): Portafolio[]
     porSlug(slug: string): Portafolio | undefined
     /** El slug se genera server-side desde categoriaEspacio + barrio (lib/utils/portafolio-slug.ts) — no se recibe del caller. */
     crear(data: Partial<Portafolio> & { titulo: string; categoriaEspacio: string }): Promise<Portafolio>
     actualizar(id: string, partial: Partial<Pick<Portafolio, 'titulo' | 'descripcionComercial' | 'categoriaEspacio' | 'espacioVarianteId' | 'materialesDestacados' | 'precioReferencial' | 'imagenPortafolioUrl' | 'galeriaPortafolioUrl' | 'barrio' | 'tipoProyecto' | 'destacado' | 'orden'>>): Promise<Portafolio | null>
      publicar(id: string): Promise<Portafolio | null>
      despublicar(id: string): Promise<Portafolio | null>
      /** Elimina una entrada de portafolio (y solo esa entrada — no afecta al proyecto padre ni a sus otros espacios). */
      eliminar(id: string): Promise<boolean>
    }
    renderesConceptuales: {
      listar(): RenderConceptual[]
      porTipoEspacio(tipoEspacio: string): RenderConceptual[]
      crear(data: { tipoEspacio: string; imagenUrl: string; titulo?: string | null }): Promise<RenderConceptual>
      actualizar(id: string, partial: Partial<Pick<RenderConceptual, 'tipoEspacio' | 'imagenUrl' | 'titulo' | 'visible' | 'orden'>>): Promise<RenderConceptual | null>
      eliminar(id: string): Promise<boolean>
    }
    atributosTecnicos: {
      listar(): AtributoTecnico[]
      porTipoEspacio(tipoEspacio: string): AtributoTecnico[]
      crear(data: { tipoEspacio: string; titulo: string; cuerpo: string; badge?: string | null; imagenUrl?: string | null }): Promise<AtributoTecnico>
      actualizar(id: string, partial: Partial<Pick<AtributoTecnico, 'tipoEspacio' | 'titulo' | 'cuerpo' | 'badge' | 'imagenUrl' | 'visible' | 'orden'>>): Promise<AtributoTecnico | null>
      eliminar(id: string): Promise<boolean>
    }
    testimonios: {
      listar(): Testimonio[]
      porId(id: string): Testimonio | undefined
      porProyecto(proyectoId: string): Testimonio[]
      /** R1: solo publicado=true (paridad con portafolio.publicados()). */
      publicados(): Testimonio[]
      crear(data: Partial<Testimonio> & { contenido: string }): Promise<Testimonio>
      actualizar(id: string, partial: Partial<Testimonio>): Promise<Testimonio | null>
      publicar(id: string): Promise<Testimonio | null>
      despublicar(id: string): Promise<Testimonio | null>
    }
   modulosArtefactos: {
    porModulo(moduloId: string): ModuloArtefacto[]
    crear(data: { moduloId: string; tipo: TipoModuloArtefacto; fuente: FuenteModuloArtefacto; url: string }): Promise<ModuloArtefacto>
  }

  // --- F-15: Bitácora de Diseño ---
  bitacoraArticulos: {
    listar(): BitacoraArticulo[]
    /** R1 disenio_F15 §4: solo publicado=true, ordenado por fechaPublicacion DESC (más reciente primero). */
    publicados(): BitacoraArticulo[]
    porSlug(slug: string): BitacoraArticulo | undefined
    crear(data: Partial<BitacoraArticulo> & { slug: string; titulo: string; contenidoLargo: string }): Promise<BitacoraArticulo>
  }

  // --- F-08-ext: Notas de reunión comercial (ZN-004) ---
  notasReunion: {
    porProyecto(proyectoId: string): NotaReunion[]
    crear(data: {
      proyectoId: string
      espacioVarianteId?: string | null
      categoria: CategoriaNotaReunion
      contenido: string
      creadoPor?: string | null
    }): Promise<NotaReunion>
  }

  // --- Propuestas versionadas (decisión axiomática 2026-09-10, Decisión 2 — cierra t-156) ---
  propuestasVersiones: {
    /** Orden ascendente (v1, v2, v3...) — histórico completo para las tabs del portal cliente. */
    listarPorProyecto(proyectoId: string): PropuestaVersion[]
    /** null si el proyecto nunca fue publicado bajo este mecanismo (ver fallback en obtenerPropuestaPublicaAction). */
    obtenerUltima(proyectoId: string): PropuestaVersion | null
    /** Calcula version = MAX(version)+1 (o 1 si es la primera) internamente. */
    crear(proyectoId: string, snapshotJson: unknown, publicadaPorId: string | null, nombre?: string | null): Promise<PropuestaVersion>
    /** Elimina una versión puntual (2026-09-11: control de versiones amigable — permite
     * limpiar versiones de prueba que podrían contaminar el histórico final). `false` si
     * el id no existe. Eliminar la última versión hace que la anterior pase a ser "la
     * vigente" (MAX(version) restante); eliminar todas revierte al fallback en vivo. */
    eliminar(id: string): Promise<boolean>
  }

  /** Contrato de reactividad (M-07). Se suscribe a cualquier mutación del store. Devuelve la función de desuscripción. */
  subscribe(listener: () => void): () => void
  /** Contador que cambia en cada mutación. Usar como dependencia de useMemo/useSyncExternalStore en vez de un `trigger` manual. */
  getVersion(): number
}
