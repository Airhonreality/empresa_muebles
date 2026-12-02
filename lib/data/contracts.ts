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
  /** Variante de la plantilla (igual que EspacioVariante.nombreVariante). Filas con el mismo `nombre` son variantes de una misma plantilla. */
  nombreVariante: string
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
  /** Producto de catálogo vinculado. Si no es null, nombre y precio se leen vivos del producto. */
  catalogoId: string | null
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

