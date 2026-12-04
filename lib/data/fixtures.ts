// Fixtures con datos reales del negocio.
// Fuente: destilación cotizador/contrato, inventario legacy, parámetros v1, REGISTRO.
import type { Cliente, Proyecto, EspacioVariante, Parametro, NovedadCritica, BomMaterial, Proveedor, Testimonio } from './contracts'

const UUID = (suffix: string) => `mock-${suffix}`

export const CLIENTES: Cliente[] = [
  { id: UUID('c01'), nombre: 'Casa Río', documento: 'CC-52345678', telefono: '3101112233', email: 'casa.rio@correo.com', domicilio: 'Carrera 15 #98-40, Bogotá', createdAt: '2026-05-10T10:00:00Z' },
  { id: UUID('c02'), nombre: 'Oficina Llanos', documento: 'NIT-900123456', telefono: '3145556677', email: 'admin@oficinalanos.com', domicilio: 'Calle 72 #10-34, Of. 502', createdAt: '2026-06-20T10:00:00Z' },
  { id: UUID('c03'), nombre: 'Cocina Márquez', documento: 'CC-79865432', telefono: '3189990011', email: 'marquez.cocina@correo.com', domicilio: 'Calle 134 #7B-21, Apto 401', createdAt: '2026-07-01T10:00:00Z' },
]

export const PARAMETROS: Parametro[] = [
  { id: UUID('par01'), clave: 'neto_diseno_3d_pct', grupo: 'compensacion', tipo: 'numerico', valorNumeric: '97.50', valorTexto: null, valorBooleano: null, unidad: '%', descripcion: 'Neto diseñador por diseño 3D (100 − retención 2.5% servicios CO)' },
  { id: UUID('par02'), clave: 'iva_diseno_3d_pct', grupo: 'compensacion', tipo: 'numerico', valorNumeric: '19', valorTexto: null, valorBooleano: null, unidad: '%', descripcion: 'IVA del diseño 3D facturado' },
  { id: UUID('par03'), clave: 'recargo_hora_extra_pct', grupo: 'nominas', tipo: 'numerico', valorNumeric: '25', valorTexto: null, valorBooleano: null, unidad: '%', descripcion: 'Recargo por hora extra diurna (CO estándar 25%)' },
  { id: UUID('par04'), clave: 'umbral_todo_bien_pct', grupo: 'cronograma', tipo: 'numerico', valorNumeric: '0.95', valorTexto: null, valorBooleano: null, unidad: 'ratio', descripcion: 'check_produccion: clasifica todo_bien si MIN(ratios) ≥ 0.95' },
  { id: UUID('par05'), clave: 'umbral_extremo_pct', grupo: 'cronograma', tipo: 'numerico', valorNumeric: '0.70', valorTexto: null, valorBooleano: null, unidad: 'ratio', descripcion: 'check_produccion: clasifica extremo si MIN(ratios) < 0.70' },
  { id: UUID('par06'), clave: 'reduccion_comision_novedad_pct', grupo: 'compensacion', tipo: 'numerico', valorNumeric: '0.50', valorTexto: null, valorBooleano: null, unidad: '%', descripcion: 'Reducción comisión en novedad (50%)' },
  { id: UUID('par07'), clave: 'reduccion_comision_extremo_pct', grupo: 'compensacion', tipo: 'numerico', valorNumeric: '1.00', valorTexto: null, valorBooleano: null, unidad: '%', descripcion: 'Reducción comisión en extremo (100%)' },
  { id: UUID('par08'), clave: 'transiciones_proyecto', grupo: 'comercial', tipo: 'texto', valorNumeric: null, valorTexto: JSON.stringify({
    activa: ['enviada', 'perdida', 'cancelada'],
    enviada: ['activa', 'negociacion', 'en_contrato', 'perdida', 'cancelada'],
    negociacion: ['en_contrato', 'enviada', 'perdida', 'cancelada'],
    en_contrato: ['pre_produccion', 'retoma', 'negociacion', 'perdida', 'cancelada'],
    retoma: ['en_contrato', 'pre_produccion', 'perdida', 'cancelada'],
    pre_produccion: ['produccion', 'retoma', 'cancelada'],
    produccion: ['entregado', 'retoma', 'pre_produccion', 'cancelada'],
    entregado: ['produccion', 'perdida', 'cancelada'],
    perdida: [],
    cancelada: [],
  }), valorBooleano: null, unidad: null, descripcion: 'Matriz de transiciones válidas del kanban comercial (C3) - Alineado con ACCIONES_POR_ESTADO (bidireccional 2026-08-19)' },
  { id: UUID('par09'), clave: 'arriendo_mensual_taller', grupo: 'taller', tipo: 'numerico', valorNumeric: '3000000', valorTexto: null, valorBooleano: null, unidad: 'COP/mes', descripcion: 'Arriendo mensual del taller de producción (C1)' },
  { id: UUID('par10'), clave: 'horas_mes_taller', grupo: 'taller', tipo: 'numerico', valorNumeric: '160', valorTexto: null, valorBooleano: null, unidad: 'horas', descripcion: 'Capacidad mensual del taller en horas productivas (C1, R5: debe ser > 0)' },
  { id: UUID('par11'), clave: 'pct_mantenimiento_maquinas', grupo: 'taller', tipo: 'numerico', valorNumeric: '10', valorTexto: null, valorBooleano: null, unidad: '%', descripcion: 'Porcentaje de mantenimiento mensual de máquinas sobre arriendo (C1)' },
  { id: UUID('par12'), clave: 'factor_logistica_instalacion', grupo: 'taller', tipo: 'numerico', valorNumeric: '1.5', valorTexto: null, valorBooleano: null, unidad: 'factor', descripcion: 'Factor de costo logístico para instalación en obra (C1)' },
{ id: UUID('par13'), clave: 'costo_hora_operario_base', grupo: 'taller', tipo: 'numerico', valorNumeric: '25000', valorTexto: null, valorBooleano: null, unidad: 'COP/hora', descripcion: 'Costo hora base del operario de taller (C1, desde parametros F0)' },
  { id: UUID('par14'), clave: 'tipo_costo_default', grupo: 'finanzas', tipo: 'texto', valorNumeric: null, valorTexto: 'por_tiempo', valorBooleano: null, unidad: null, descripcion: 'Tipo de costeo por defecto: por_tiempo | por_modulos (costeo decidido por el Supervisor: tarifa horaria + jornadas por espacio)' },
  { id: UUID('par15'), clave: 'valor_hora_desarrollador', grupo: 'finanzas', tipo: 'numerico', valorNumeric: null, valorTexto: '35000', valorBooleano: null, unidad: 'COP/hora', descripcion: 'Tarifa horaria del rol Desarrollador (capa por_tiempo del cotizador)' },
  { id: UUID('par16'), clave: 'valor_hora_carpintero', grupo: 'finanzas', tipo: 'numerico', valorNumeric: null, valorTexto: '30000', valorBooleano: null, unidad: 'COP/hora', descripcion: 'Tarifa horaria del rol Carpintero (capa por_tiempo del cotizador)' },
  { id: UUID('par17'), clave: 'valor_hora_auxiliar', grupo: 'finanzas', tipo: 'numerico', valorNumeric: null, valorTexto: '25000', valorBooleano: null, unidad: 'COP/hora', descripcion: 'Tarifa horaria del rol Auxiliar (capa por_tiempo del cotizador)' },
  { id: UUID('par18'), clave: 'arriendo_taller_por_dia', grupo: 'finanzas', tipo: 'numerico', valorNumeric: null, valorTexto: '0', valorBooleano: null, unidad: 'COP/día', descripcion: 'Arriendo de taller prorrateado por día (capa por_tiempo del cotizador)' },
  { id: UUID('par19'), clave: 'dias_habiles_por_mes', grupo: 'finanzas', tipo: 'numerico', valorNumeric: '25', valorTexto: null, valorBooleano: null, unidad: 'días', descripcion: 'Días hábiles por mes para prorratear arriendo de taller' },
  { id: UUID('par20'), clave: 'base_semanas_cronograma', grupo: 'cronograma', tipo: 'numerico', valorNumeric: '4', valorTexto: null, valorBooleano: null, unidad: 'semanas', descripcion: 'Base promedio del cronograma contractual: 1 desarrollo + 1 compras + 1 ensamblaje + 1 instalación' },
  { id: UUID('par21'), clave: 'holgura_maxima_dias', grupo: 'cronograma', tipo: 'numerico', valorNumeric: '12', valorTexto: null, valorBooleano: null, unidad: 'días', descripcion: 'Cláusula real de holgura operativa post-entrega (detalles menores, no condicionan el pago)' },
  { id: UUID('par22'), clave: 'promesa_semanas', grupo: 'cronograma', tipo: 'numerico', valorNumeric: '7', valorTexto: null, valorBooleano: null, unidad: 'semanas', descripcion: 'Promesa actual al cliente: 7 semanas (ideal 4; hoy se tarda 6.5)' },
  { id: UUID('par23'), clave: 'sla_novedad_critica_min_horas', grupo: 'cronograma', tipo: 'numerico', valorNumeric: '5', valorTexto: null, valorBooleano: null, unidad: 'horas', descripcion: 'Ventana mínima SLA de novedad crítica' },
  { id: UUID('par24'), clave: 'sla_novedad_critica_max_horas', grupo: 'cronograma', tipo: 'numerico', valorNumeric: '24', valorTexto: null, valorBooleano: null, unidad: 'horas', descripcion: 'Ventana máxima SLA de novedad crítica' },
  { id: UUID('par25'), clave: 'precio_asesoria_3d', grupo: 'comercial', tipo: 'numerico', valorNumeric: '130000', valorTexto: null, valorBooleano: null, unidad: 'COP', descripcion: 'Precio base de la asesoría con diseño 3D' },
  // ── comercial/leads: embudo y detección de riesgo ──
  // Nacen del incidente del 2026-09-30 (Cocina Integral Chía, $73.078.700 COP perdidos): un
  // lead en `cotizado` quedó 24 h sin respuesta y el cliente cerró con otro proveedor. Antes
  // de estos parámetros el riesgo era invisible porque `leads.etapa` nunca se movía.
  { id: UUID('par26'), clave: 'transiciones_lead', grupo: 'comercial', tipo: 'texto', valorNumeric: null, valorTexto: JSON.stringify({
    nuevo_lead: ['contactado', 'descartado'],
    contactado: ['asesoria_agendada', 'cotizado', 'descartado'],
    asesoria_agendada: ['cotizado', 'descartado'],
    cotizado: ['contrato_firmado', 'descartado'],
    contrato_firmado: [],
    descartado: [],
  }), valorBooleano: null, unidad: null, descripcion: 'Matriz de transiciones de leads. Espejo del enum estado_lead; override por parámetro de TRANSICIONES_LEAD en lib/modules/comercial/leads.ts' },
  { id: UUID('par27'), clave: 'lead_cotizado_silencio_horas', grupo: 'comercial', tipo: 'numerico', valorNumeric: '48', valorTexto: null, valorBooleano: null, unidad: 'horas', descripcion: 'Lead cotizado sin avanzar la etapa durante este tiempo = crítico. Corrección post-incidente: el umbral de 24 h del caso real seelvió porque el detector necesita margen para que el comercial responda primero' },
  { id: UUID('par28'), clave: 'lead_nuevo_sin_contacto_horas', grupo: 'comercial', tipo: 'numerico', valorNumeric: '24', valorTexto: null, valorBooleano: null, unidad: 'horas', descripcion: 'Lead nuevo sin ningún contacto en este tiempo = atención' },
  { id: UUID('par29'), clave: 'lead_ventana_abierta_horas', grupo: 'comercial', tipo: 'numerico', valorNumeric: '72', valorTexto: null, valorBooleano: null, unidad: 'horas', descripcion: 'Antigüedad máxima de un lead para seguir apareciendo en la bandeja de seguimiento comercial' },
  // ── comercial/respuesta_cliente: la regla de oro del incidente del 30/09 ──
  // Los tres valores nacen de la cuenta que se hizo ese día: "acuse de recibo en menos de 5
  // minutos con hora exacta de entrega". autonomía arranca en 0 (= la IA solo detecta y avisa;
  // no escribe a ningún cliente) hasta que exista la bandeja de WhatsApp que la revise.
  { id: UUID('par30'), clave: 'regla_ack_minutos', grupo: 'comercial', tipo: 'numerico', valorNumeric: '5', valorTexto: null, valorBooleano: null, unidad: 'minutos', descripcion: 'Regla de oro: todo requerimiento del cliente se confirma en menos de este tiempo con acuse de recibo y hora exacta de entrega' },
  { id: UUID('par31'), clave: 'alerta_comercial_horas', grupo: 'comercial', tipo: 'numerico', valorNumeric: '2', valorTexto: null, valorBooleano: null, unidad: 'horas', descripcion: 'Sin respuesta del comercial tras este tiempo, el caso escala a alerta de urgencia' },
  { id: UUID('par32'), clave: 'autonomia_ia', grupo: 'comercial', tipo: 'numerico', valorNumeric: '0', valorTexto: null, valorBooleano: null, unidad: 'nivel 0-3', descripcion: 'Escalera de autonomía de la IA sobre mensajes de clientes: 0=detecta y avisa, 1=redacta borrador para aprobación, 2=envía solo acuses de lista blanca, 3=envía cualquier borrador. Arranca en 0 a propósito' },
  { id: UUID('par33'), clave: 'tope_mensajes_ia_dia', grupo: 'comercial', tipo: 'numerico', valorNumeric: '3', valorTexto: null, valorBooleano: null, unidad: 'mensajes/día', descripcion: 'Tope duro de mensajes automáticos por conversación por día. Sin tope, un bucle de "sigo trabajando" se convierte en spam a un cliente que ya se fue' },
]

const estaciones: Proyecto[] = [
  { id: UUID('proj01'), codigo: 'COT-2026-06-15-01', nombreProyecto: 'Cocina Márquez — Integral', estado: 'activa', tipoProyecto: 'personalizado', direccionObra: 'Calle 134 #7B-21, Apto 401', costosOperativos: '120000', imprevistosInstalacion: '0', descuentoComercial: '0', ajusteArbitrario: '0', aplicaIva: true, porcentajeIva: '19', garantiaAnios: 2, diasEntregaEstimados: 42, descripcionSemantica: 'Cocina integral en roble con isla central y mesón en granito', clienteId: UUID('c03'), comercialId: UUID('u01'), verificadorId: null, fechaEntradaDesarrollo: null, comercialVendedorId: null, createdAt: '2026-06-15T08:00:00Z', updatedAt: '2026-07-20T14:30:00Z' },
  { id: UUID('proj02'), codigo: 'COT-2026-07-01-01', nombreProyecto: 'Closet Vestier — Río', estado: 'enviada', tipoProyecto: 'personalizado', direccionObra: 'Carrera 15 #98-40', costosOperativos: '80000', imprevistosInstalacion: '0', descuentoComercial: '50000', ajusteArbitrario: '0', aplicaIva: true, porcentajeIva: '19', garantiaAnios: 2, diasEntregaEstimados: 28, descripcionSemantica: 'Closet vestier en nogal con puertas corredizas', clienteId: UUID('c01'), comercialId: UUID('u01'), verificadorId: null, fechaEntradaDesarrollo: null, comercialVendedorId: null, createdAt: '2026-07-01T10:00:00Z', updatedAt: '2026-07-22T09:00:00Z' },
  { id: UUID('proj03'), codigo: 'COT-2026-07-10-01', nombreProyecto: 'Escritorios — Llanos', estado: 'en_contrato', tipoProyecto: 'producto_fijo', direccionObra: 'Calle 72 #10-34, Of. 502', costosOperativos: '50000', imprevistosInstalacion: '0', descuentoComercial: '0', ajusteArbitrario: '0', aplicaIva: false, porcentajeIva: '19', garantiaAnios: 1, diasEntregaEstimados: 21, descripcionSemantica: '3 escritorios ejecutivos en cedro', clienteId: UUID('c02'), comercialId: UUID('u01'), verificadorId: null, fechaEntradaDesarrollo: null, comercialVendedorId: null, createdAt: '2026-07-10T11:00:00Z', updatedAt: '2026-08-01T16:00:00Z' },
  { id: UUID('proj04'), codigo: 'COT-2026-05-20-01', nombreProyecto: 'Barra Bar — Río', estado: 'pre_produccion', tipoProyecto: 'personalizado', direccionObra: 'Carrera 15 #98-40', costosOperativos: '200000', imprevistosInstalacion: '0', descuentoComercial: '100000', ajusteArbitrario: '0', aplicaIva: true, porcentajeIva: '19', garantiaAnios: 2, diasEntregaEstimados: 35, descripcionSemantica: 'Barra de bar en roble con iluminación LED', clienteId: UUID('c01'), comercialId: UUID('u01'), verificadorId: null, fechaEntradaDesarrollo: null, comercialVendedorId: null, createdAt: '2026-05-20T08:00:00Z', updatedAt: '2026-07-30T10:00:00Z' },
  { id: UUID('proj05'), codigo: 'COT-2026-04-01-01', nombreProyecto: 'Mueble TV — Gómez', estado: 'produccion', tipoProyecto: 'producto_fijo', direccionObra: 'Calle 80 #15-22, Apto 302', costosOperativos: '30000', imprevistosInstalacion: '0', descuentoComercial: '0', ajusteArbitrario: '0', aplicaIva: false, porcentajeIva: '19', garantiaAnios: 1, diasEntregaEstimados: 14, descripcionSemantica: 'Mueble TV flotante en nogal', clienteId: UUID('c02'), comercialId: UUID('u01'), verificadorId: null, fechaEntradaDesarrollo: null, comercialVendedorId: null, createdAt: '2026-04-01T09:00:00Z', updatedAt: '2026-07-25T12:00:00Z' },
  { id: UUID('proj06'), codigo: 'COT-2026-03-10-01', nombreProyecto: 'Cocina Pequeña — Díaz', estado: 'entregado', tipoProyecto: 'personalizado', direccionObra: 'Calle 63 #5-12, Apto 101', costosOperativos: '90000', imprevistosInstalacion: '0', descuentoComercial: '0', ajusteArbitrario: '0', aplicaIva: true, porcentajeIva: '19', garantiaAnios: 2, diasEntregaEstimados: 35, descripcionSemantica: 'Cocina compacta en cedro con electrodomésticos integrados', clienteId: UUID('c03'), comercialId: UUID('u01'), verificadorId: null, fechaEntradaDesarrollo: null, comercialVendedorId: null, createdAt: '2026-03-10T08:00:00Z', updatedAt: '2026-06-01T18:00:00Z' },
  { id: UUID('proj07'), codigo: 'COT-2026-02-01-01', nombreProyecto: 'Estantería — Rojas', estado: 'perdida', tipoProyecto: 'personalizado', direccionObra: 'Calle 100 #12-45', costosOperativos: '0', imprevistosInstalacion: '0', descuentoComercial: '0', ajusteArbitrario: '0', aplicaIva: true, porcentajeIva: '19', garantiaAnios: 2, diasEntregaEstimados: 28, descripcionSemantica: 'Estantería modular de piso a techo en pino', clienteId: UUID('c01'), comercialId: UUID('u01'), verificadorId: null, fechaEntradaDesarrollo: null, comercialVendedorId: null, createdAt: '2026-02-01T10:00:00Z', updatedAt: '2026-03-15T14:00:00Z' },
  { id: UUID('proj08'), codigo: 'COT-2026-01-15-01', nombreProyecto: 'Mesón — Cancelado', estado: 'cancelada', tipoProyecto: 'personalizado', direccionObra: 'Calle 45 #8-90', costosOperativos: '0', imprevistosInstalacion: '0', descuentoComercial: '0', ajusteArbitrario: '0', aplicaIva: false, porcentajeIva: '19', garantiaAnios: 1, diasEntregaEstimados: 7, descripcionSemantica: 'Solo mesón en granito (cancelado por el cliente)', clienteId: UUID('c02'), comercialId: UUID('u01'), verificadorId: null, fechaEntradaDesarrollo: null, comercialVendedorId: null, createdAt: '2026-01-15T09:00:00Z', updatedAt: '2026-02-01T11:00:00Z' },
  { id: UUID('proj09'), codigo: 'COT-2026-07-20-01', nombreProyecto: 'Biblioteca — Vargas', estado: 'negociacion', tipoProyecto: 'personalizado', direccionObra: 'Calle 85 #15-33, Apto 601', costosOperativos: '110000', imprevistosInstalacion: '0', descuentoComercial: '0', ajusteArbitrario: '0', aplicaIva: true, porcentajeIva: '19', garantiaAnios: 2, diasEntregaEstimados: 30, descripcionSemantica: 'Biblioteca de piso a techo en cedro con iluminación integrada', clienteId: UUID('c01'), comercialId: UUID('u01'), verificadorId: null, fechaEntradaDesarrollo: null, comercialVendedorId: null, createdAt: '2026-07-20T09:00:00Z', updatedAt: '2026-08-05T11:00:00Z' },
  // Proyectos canónicos F3 (disenio_f3) — corredor desarrollo → instalación (glosario_h07.md §B.0).
  { id: UUID('proj10'), codigo: 'COT-2026-07-25-01', nombreProyecto: 'Cocina La Pradera — Integral', estado: 'desarrollo', tipoProyecto: 'personalizado', direccionObra: 'Calle 23 #45-12, Apto 402', costosOperativos: '150000', imprevistosInstalacion: '0', descuentoComercial: '0', ajusteArbitrario: '0', aplicaIva: true, porcentajeIva: '19', garantiaAnios: 2, diasEntregaEstimados: 35, descripcionSemantica: 'Cocina integral en nogal con isla y electrodomésticos empotrados', clienteId: UUID('c01'), comercialId: UUID('u01'), verificadorId: UUID('p02'), fechaEntradaDesarrollo: '2026-08-01T08:00:00Z', comercialVendedorId: UUID('p02'), createdAt: '2026-07-25T09:00:00Z', updatedAt: '2026-08-01T08:00:00Z' },
  { id: UUID('proj11'), codigo: 'COT-2026-07-08-01', nombreProyecto: 'Closet Suite — Monte', estado: 'aprobado_compras', tipoProyecto: 'personalizado', direccionObra: 'Carrera 7 #115-30', costosOperativos: '90000', imprevistosInstalacion: '0', descuentoComercial: '30000', ajusteArbitrario: '0', aplicaIva: true, porcentajeIva: '19', garantiaAnios: 2, diasEntregaEstimados: 28, descripcionSemantica: 'Closet de suite principal con puertas corredizas en roble', clienteId: UUID('c02'), comercialId: UUID('u01'), verificadorId: UUID('p02'), fechaEntradaDesarrollo: '2026-07-10T09:00:00Z', comercialVendedorId: UUID('p02'), createdAt: '2026-07-08T09:00:00Z', updatedAt: '2026-08-03T16:00:00Z' },
  { id: UUID('proj12'), codigo: 'COT-2026-06-15-02', nombreProyecto: 'Cocina Gourmet — Bosque', estado: 'armado', tipoProyecto: 'personalizado', direccionObra: 'Calle 90 #45-70, Apto 501', costosOperativos: '180000', imprevistosInstalacion: '0', descuentoComercial: '0', ajusteArbitrario: '0', aplicaIva: true, porcentajeIva: '19', garantiaAnios: 2, diasEntregaEstimados: 42, descripcionSemantica: 'Cocina gourmet en nogal con isla doble y acabados premium', clienteId: UUID('c03'), comercialId: UUID('u01'), verificadorId: UUID('p02'), fechaEntradaDesarrollo: '2026-06-20T08:00:00Z', comercialVendedorId: UUID('p02'), createdAt: '2026-06-15T09:00:00Z', updatedAt: '2026-08-05T10:00:00Z' },
  { id: UUID('proj13'), codigo: 'COT-2026-05-30-01', nombreProyecto: 'Escritorios Ejecutivos — Norte', estado: 'en_instalacion', tipoProyecto: 'producto_fijo', direccionObra: 'Calle 100 #19-50, Of. 301', costosOperativos: '60000', imprevistosInstalacion: '0', descuentoComercial: '0', ajusteArbitrario: '0', aplicaIva: false, porcentajeIva: '19', garantiaAnios: 1, diasEntregaEstimados: 21, descripcionSemantica: '3 escritorios ejecutivos con set de cajones en cedro', clienteId: UUID('c02'), comercialId: UUID('u01'), verificadorId: UUID('p02'), fechaEntradaDesarrollo: '2026-06-01T08:00:00Z', comercialVendedorId: UUID('p02'), createdAt: '2026-05-30T09:00:00Z', updatedAt: '2026-08-06T14:00:00Z' },
]
export const PROYECTOS = estaciones

export const ESPACIOS: EspacioVariante[] = [
  { id: UUID('esp01'), proyectoId: UUID('proj01'), nombreEspacio: 'Cocina principal', nombreVariante: 'Inicial', tipoEspacio: 'cocina', descripcion: 'Muebles bajos + altos + isla central', activa: true, visibleEnPropuestaPublica: true, orden: 0, jornadasDesarrolloTecnico: '3.00', jornadasEnsamblajeTaller: '5.00', jornadasInstalacionObra: '4.00', fotosEspacio: [], fotosDisenio: [], fotosReferencia: [], plantillaEspacioId: null },
  { id: UUID('esp02'), proyectoId: UUID('proj01'), nombreEspacio: 'Isla central', nombreVariante: 'Inicial', tipoEspacio: 'cocina', descripcion: 'Isla con cubierta en granito', activa: false, visibleEnPropuestaPublica: true, orden: 1, jornadasDesarrolloTecnico: '2.00', jornadasEnsamblajeTaller: '3.00', jornadasInstalacionObra: '2.00', fotosEspacio: [], fotosDisenio: [], fotosReferencia: [], plantillaEspacioId: null },
  { id: UUID('esp03'), proyectoId: UUID('proj01'), nombreEspacio: 'Despensa', nombreVariante: 'Inicial', tipoEspacio: 'cocina', descripcion: 'Estantería de despensa en roble', activa: true, visibleEnPropuestaPublica: true, orden: 2, jornadasDesarrolloTecnico: '1.00', jornadasEnsamblajeTaller: '2.00', jornadasInstalacionObra: '1.00', fotosEspacio: [], fotosDisenio: [], fotosReferencia: [], plantillaEspacioId: null },
  { id: UUID('esp04'), proyectoId: UUID('proj02'), nombreEspacio: 'Closet principal', nombreVariante: 'Inicial', tipoEspacio: 'closet', descripcion: 'Closet vestier completo', activa: true, visibleEnPropuestaPublica: true, orden: 0, jornadasDesarrolloTecnico: '2.00', jornadasEnsamblajeTaller: '4.00', jornadasInstalacionObra: '3.00', fotosEspacio: [], fotosDisenio: [], fotosReferencia: [], plantillaEspacioId: null },
  { id: UUID('esp05'), proyectoId: UUID('proj03'), nombreEspacio: 'Escritorio 1', nombreVariante: 'Inicial', tipoEspacio: 'estudio_home_office', descripcion: 'Escritorio ejecutivo 1.60m', activa: true, visibleEnPropuestaPublica: true, orden: 0, jornadasDesarrolloTecnico: '1.00', jornadasEnsamblajeTaller: '2.00', jornadasInstalacionObra: '1.00', fotosEspacio: [], fotosDisenio: [], fotosReferencia: [], plantillaEspacioId: null },
]

// --- F3: Equipo (REGISTRO §1) ---

// --- F3: Cronograma y control (REGISTRO §5) ---

export const NOVEDADES: NovedadCritica[] = [
  { id: UUID('nov01'), proyectoId: UUID('proj10'), descripcion: 'El proveedor de herrajes despachó bisagras sin tratamiento anticorrosivo', fase: 'compras', ventanaSlaHoras: 24, estado: 'abierta', escaladoA: null, createdAt: '2026-08-04T09:00:00Z', updatedAt: '2026-08-04T09:00:00Z' },
  { id: UUID('nov02'), proyectoId: UUID('proj11'), descripcion: 'Cambio de mesón solicitado post-firma: se requiere corte adicional', fase: 'desarrollo', ventanaSlaHoras: 12, estado: 'escalada', escaladoA: UUID('p01'), createdAt: '2026-07-30T10:00:00Z', updatedAt: '2026-07-30T12:00:00Z' },
]

// --- F3: Desarrollo y schema (REGISTRO §6) ---

export const BOM: BomMaterial[] = [
  { id: UUID('bom01'), schemaId: UUID('sch01'), productoId: UUID('p02'), cantidad: '12', unidad: 'm²', origen: 'desarrollo', homologable: false, itemVarianteId: null },
  { id: UUID('bom02'), schemaId: UUID('sch01'), productoId: UUID('p03'), cantidad: '24', unidad: 'ud', origen: 'desarrollo', homologable: true, itemVarianteId: null },
  { id: UUID('bom03'), schemaId: UUID('sch01'), productoId: UUID('p04'), cantidad: '8', unidad: 'ud', origen: 'cotizacion', homologable: false, itemVarianteId: UUID('it09') },
]

// --- F3: Producción (mínimo para gates) ---

// --- F5: Taller, calidad, instalación, entrega, garantía (REGISTRO §8) ---

// --- F6: Finanzas (REGISTRO §9) ---

// --- F7 (Compras): proveedores y órdenes de compra — contexto de F5/F6 (REGISTRO §7) ---

export const PROVEEDORES: Proveedor[] = [
  { id: UUID('prov01'), nombre: 'Maderas del Llano S.A.S', nit: '900111222-1', telefonoComercial: '3101234567', direccionDespacho: 'Zona Industrial Km 5', ciudad: 'Villavicencio', medioPago: 'transferencia', diasEntregaDefault: 7, transportadora: 'Envía', tarifaFlete: '150000', createdAt: '2026-01-01T00:00:00Z' },
  { id: UUID('prov02'), nombre: 'Herrajes Blum Colombia', nit: '900333444-2', telefonoComercial: '3209876543', direccionDespacho: 'Cra 68 #25-40', ciudad: 'Bogotá', medioPago: 'transferencia', diasEntregaDefault: 3, transportadora: 'Coordinadora', tarifaFlete: '80000', createdAt: '2026-01-01T00:00:00Z' },
]

// --- F-02: Tienda web (REGISTRO §2/§10) ---

// --- F-03: Portafolio de proyectos (REGISTRO §10) ---
// Decisión T-03 (2026-08-12): campos `barrio` y `tipoProyecto` agregados para ubicación real (I-049).

// --- Testimonios (REGISTRO §10, DC-1 ACTIVA 2026-08-09) ---
// Campos: contenido, nombreAutor (2026-08-19), rating, curado, aprobado, publicado, fuente, barrio, tipoProyecto, urlFuente, fechaPublicacion, clienteId, proyectoId.
// Reseñas reales curadas de Google Business Profile (I-019/I-050); nombreAutor = nombre de la persona.
export const TESTIMONIOS: Testimonio[] = [
  { id: UUID('test01'), contenido: 'Cumplieron muy buen trabajo.', nombreAutor: 'Glenda Danuro', rating: 5, curado: true, aprobado: true, publicado: true, fuente: 'GBP', barrio: 'Chicó', tipoProyecto: 'Residencial', urlFuente: 'https://www.google.com/maps/place/Veta+Dorada', fechaPublicacion: '2026-07-01T00:00:00Z', clienteId: UUID('c01'), proyectoId: UUID('proj06'), createdAt: '2026-07-01T10:00:00Z', updatedAt: '2026-07-01T10:00:00Z' },
  { id: UUID('test02'), contenido: 'Muy cumplidos y dedicados. El modelo de mi cocina quedó tal cual como lo pedí. La calidad de su trabajo es excelente.', nombreAutor: 'Daniela Barón Esparza', rating: 5, curado: true, aprobado: true, publicado: true, fuente: 'GBP', barrio: 'Rosales', tipoProyecto: 'Residencial', urlFuente: 'https://www.google.com/maps/place/Veta+Dorada', fechaPublicacion: '2026-07-15T00:00:00Z', clienteId: UUID('c02'), proyectoId: UUID('proj12'), createdAt: '2026-07-15T10:00:00Z', updatedAt: '2026-07-15T10:00:00Z' },
  { id: UUID('test03'), contenido: 'Excelente trabajo muy recomendados', nombreAutor: 'Juan Spiro', rating: 5, curado: true, aprobado: true, publicado: true, fuente: 'GBP', barrio: 'Chapinero', tipoProyecto: 'Residencial', urlFuente: 'https://www.google.com/maps/place/Veta+Dorada', fechaPublicacion: '2026-08-01T00:00:00Z', clienteId: UUID('c03'), proyectoId: UUID('proj01'), createdAt: '2026-08-01T10:00:00Z', updatedAt: '2026-08-01T10:00:00Z' },
  { id: UUID('test04'), contenido: 'Agradecida con los trabajos obtenidos. Muy buen servicio pre y post venta. Super recomendado.', nombreAutor: 'Madeline Attara', rating: 5, curado: true, aprobado: true, publicado: true, fuente: 'GBP', barrio: 'Usaquén', tipoProyecto: 'Residencial', urlFuente: 'https://www.google.com/maps/place/Veta+Dorada', fechaPublicacion: '2026-08-10T00:00:00Z', clienteId: UUID('c01'), proyectoId: UUID('proj03'), createdAt: '2026-08-10T10:00:00Z', updatedAt: '2026-08-10T10:00:00Z' },
]

// --- F-09: Landings SEO (categorías de espacios) ---

// --- F-15: Bitácora de Diseño ---

// --- F4: Compras (P-13/P-14/P-15, disenio_P13/P14/P15) ---

// --- F7: Documentación del proyecto (P-26) ---

// --- Fase 3.1: Grupos de Items y Contenedores Descriptivos (2026-10-29) ---

