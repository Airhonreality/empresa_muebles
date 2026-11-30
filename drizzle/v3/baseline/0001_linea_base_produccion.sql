-- Línea base de producción (plan M0). Generada desde pg_dump --schema-only de la base
-- de producción, en solo lectura. NO editar a mano: ver arnes/planes/evidencia/M0-baseline.md.
-- Idempotente: CREATE ... IF NOT EXISTS, CREATE OR REPLACE, y bloques DO que ignoran duplicados.
DO $bl$
BEGIN
CREATE TYPE public.alojador_documento AS ENUM (
    'r2',
    'drive_veta_erp'
);
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $bl$;

DO $bl$
BEGIN
CREATE TYPE public.bitacora_categoria AS ENUM (
    'casos_estudio',
    'materiales_tecnica',
    'diseno_arquitectura',
    'mantenimiento'
);
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $bl$;

DO $bl$
BEGIN
CREATE TYPE public.categoria_nota_reunion AS ENUM (
    'requisito_cliente',
    'cambio_diseno',
    'cambio_presupuesto',
    'acuerdo',
    'libre'
);
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $bl$;

DO $bl$
BEGIN
CREATE TYPE public.causa_desfase AS ENUM (
    'interna',
    'externa',
    'cambio_contrato'
);
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $bl$;

DO $bl$
BEGIN
CREATE TYPE public.desenlace_check AS ENUM (
    'todo_bien',
    'novedad',
    'extremo'
);
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $bl$;

DO $bl$
BEGIN
CREATE TYPE public.estado_acta_entrega AS ENUM (
    'generada',
    'enviada',
    'firmada'
);
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $bl$;

DO $bl$
BEGIN
CREATE TYPE public.estado_caso_garantia AS ENUM (
    'reportado',
    'diagnosticado',
    'en_reparacion',
    'resuelto',
    'cerrado'
);
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $bl$;

DO $bl$
BEGIN
CREATE TYPE public.estado_clave_asistente AS ENUM (
    'activa',
    'enfriada',
    'invalida',
    'desactivada'
);
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $bl$;

DO $bl$
BEGIN
CREATE TYPE public.estado_contrato AS ENUM (
    'borrador',
    'firmado'
);
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $bl$;

DO $bl$
BEGIN
CREATE TYPE public.estado_cuenta_cobro AS ENUM (
    'emitida',
    'vinculada',
    'pagada',
    'anulada'
);
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $bl$;

DO $bl$
BEGIN
CREATE TYPE public.estado_envio_google AS ENUM (
    'pendiente',
    'procesando',
    'enviado_exitoso',
    'error_matching'
);
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $bl$;

DO $bl$
BEGIN
CREATE TYPE public.estado_instalacion AS ENUM (
    'programada',
    'en_curso',
    'instalada',
    'fallida'
);
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $bl$;

DO $bl$
BEGIN
CREATE TYPE public.estado_lead AS ENUM (
    'nuevo_lead',
    'contactado',
    'asesoria_agendada',
    'cotizado',
    'contrato_firmado',
    'descartado'
);
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $bl$;

DO $bl$
BEGIN
CREATE TYPE public.estado_novedad_critica AS ENUM (
    'abierta',
    'en_atencion',
    'resuelta',
    'escalada'
);
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $bl$;

DO $bl$
BEGIN
CREATE TYPE public.estado_operativo_herramienta AS ENUM (
    'operativa',
    'reparacion',
    'fuera_servicio',
    'necesita_reposicion'
);
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $bl$;

DO $bl$
BEGIN
CREATE TYPE public.estado_orden_compra_v2 AS ENUM (
    'solicitada',
    'aprobada',
    'en_pago',
    'pagada',
    'recibida_verificada',
    'rechazada',
    'cancelada'
);
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $bl$;

DO $bl$
BEGIN
CREATE TYPE public.estado_propuesta_asistente AS ENUM (
    'pendiente',
    'ejecutada',
    'fallida',
    'cancelada',
    'vencida'
);
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $bl$;

DO $bl$
BEGIN
CREATE TYPE public.estado_proyecto AS ENUM (
    'borrador',
    'en_revision',
    'cotizado',
    'negociacion',
    'en_contrato',
    'desarrollo',
    'aprobado_compras',
    'armado',
    'verificado',
    'en_instalacion',
    'instalado',
    'entregado',
    'perdida',
    'cancelada',
    'activa',
    'enviada',
    'pre_produccion',
    'produccion',
    'retoma'
);
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $bl$;

DO $bl$
BEGIN
CREATE TYPE public.estado_recepcion_material AS ENUM (
    'pendiente',
    'recibido_verificado',
    'recibido_defectuoso'
);
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $bl$;

DO $bl$
BEGIN
CREATE TYPE public.estado_schema_proyecto AS ENUM (
    'borrador',
    'en_desarrollo',
    'para_revision',
    'aprobado_compras',
    'rechazado',
    'en_reproceso'
);
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $bl$;

DO $bl$
BEGIN
CREATE TYPE public.etapa_cronograma AS ENUM (
    'aprobacion',
    'compras',
    'ensamblaje',
    'instalacion'
);
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $bl$;

DO $bl$
BEGIN
CREATE TYPE public.fuente_modulo_artefacto AS ENUM (
    'heredado_catalogo',
    'dedicado_proyecto'
);
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $bl$;

DO $bl$
BEGIN
CREATE TYPE public.fuente_referencial AS ENUM (
    'electrodomestico',
    'obra_civil',
    'servicio_tercero',
    'otro'
);
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $bl$;

DO $bl$
BEGIN
CREATE TYPE public.fuente_testimonio AS ENUM (
    'GBP',
    'WhatsApp',
    'Notion',
    'video',
    'otro'
);
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $bl$;

DO $bl$
BEGIN
CREATE TYPE public.linea_cronograma AS ENUM (
    'contractual',
    'interna'
);
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $bl$;

DO $bl$
BEGIN
CREATE TYPE public.macro_fase_proyecto AS ENUM (
    'pre_venta',
    'cotizacion',
    'produccion',
    'instalacion',
    'post_venta'
);
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $bl$;

DO $bl$
BEGIN
CREATE TYPE public.mecanica_pago_oc AS ENUM (
    'anticipo_saldo',
    'unico',
    'subcontratacion'
);
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $bl$;

DO $bl$
BEGIN
CREATE TYPE public.origen_bom AS ENUM (
    'cotizacion',
    'desarrollo'
);
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $bl$;

DO $bl$
BEGIN
CREATE TYPE public.origen_obligacion AS ENUM (
    'contrato_hito',
    'proveedor',
    'diseno_3d',
    'nomina',
    'comision',
    'arriendo'
);
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $bl$;

DO $bl$
BEGIN
CREATE TYPE public.origen_reproceso AS ENUM (
    'schema',
    'calidad',
    'instalacion',
    'garantia',
    'recepcion'
);
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $bl$;

DO $bl$
BEGIN
CREATE TYPE public.proveedor_asistente AS ENUM (
    'openrouter',
    'anthropic',
    'google'
);
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $bl$;

DO $bl$
BEGIN
CREATE TYPE public.rol_canonico AS ENUM (
    'admin',
    'comercial',
    'desarrollador',
    'compras',
    'taller',
    'finanzas',
    'supervisora_qa'
);
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $bl$;

DO $bl$
BEGIN
CREATE TYPE public.rol_empleado AS ENUM (
    'admin',
    'comercial',
    'desarrollador',
    'compras',
    'taller',
    'finanzas',
    'supervisora_qa'
);
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $bl$;

DO $bl$
BEGIN
CREATE TYPE public.rol_mensaje_asistente AS ENUM (
    'usuario',
    'asistente',
    'herramienta'
);
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $bl$;

DO $bl$
BEGIN
CREATE TYPE public.shop_categoria AS ENUM (
    'Cocinas',
    'Closets',
    'Estudios',
    'Comedores',
    'Baños'
);
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $bl$;

DO $bl$
BEGIN
CREATE TYPE public.tipo_cambio_contrato AS ENUM (
    'adicional',
    'cambio',
    'reproceso'
);
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $bl$;

DO $bl$
BEGIN
CREATE TYPE public.tipo_gate AS ENUM (
    'schema',
    'recepcion',
    'calidad'
);
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $bl$;

DO $bl$
BEGIN
CREATE TYPE public.tipo_hito_pago AS ENUM (
    'percentage',
    'fixed'
);
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $bl$;

DO $bl$
BEGIN
CREATE TYPE public.tipo_llamada_asistente AS ENUM (
    'herramienta',
    'modelo',
    'rotacion_clave'
);
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $bl$;

DO $bl$
BEGIN
CREATE TYPE public.tipo_modulo_artefacto AS ENUM (
    'imagen',
    'plano_armado',
    'orden_armado',
    'modelo_3d'
);
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $bl$;

DO $bl$
BEGIN
CREATE TYPE public.tipo_orden_trabajo AS ENUM (
    'produccion',
    'garantia'
);
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $bl$;

DO $bl$
BEGIN
CREATE TYPE public.tipo_proyecto AS ENUM (
    'personalizado',
    'producto_fijo'
);
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $bl$;

DO $bl$
BEGIN
CREATE TYPE public.tipo_usuario AS ENUM (
    'empleado',
    'cliente'
);
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $bl$;

DO $bl$
BEGIN
CREATE TYPE public.veredicto_gate AS ENUM (
    'aprobado',
    'rechazado',
    'rechazado_total',
    'reproceso_parcial'
);
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL;
END $bl$;

CREATE OR REPLACE FUNCTION public.notify_veta_change() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  PERFORM pg_notify('veta_changes', TG_TABLE_NAME || ':' || TG_OP);
  RETURN NULL;
END;
$$;

CREATE SEQUENCE IF NOT EXISTS public.__drizzle_migrations_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

CREATE TABLE IF NOT EXISTS public.acabados_muestras (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    acabado_id uuid NOT NULL,
    imagen_muestra_url text,
    disponible_web boolean DEFAULT true NOT NULL
);

CREATE TABLE IF NOT EXISTS public.actas_entrega (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    proyecto_id uuid NOT NULL,
    pdf_url text,
    estado public.estado_acta_entrega DEFAULT 'generada'::public.estado_acta_entrega NOT NULL,
    holgura_operativa_dias integer DEFAULT 12 NOT NULL,
    fotos jsonb DEFAULT '[]'::jsonb,
    observaciones text,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.adjuntos_asistente (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    mensaje_id uuid NOT NULL,
    r2_clave text NOT NULL,
    nombre text NOT NULL,
    tipo_mime text NOT NULL,
    tamano_bytes integer NOT NULL,
    creado_en timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.agnostic_records (
    id text NOT NULL,
    namespace text NOT NULL,
    context text,
    data jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone
);

CREATE TABLE IF NOT EXISTS public.atributos_tecnicos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tipo_espacio text NOT NULL,
    titulo text NOT NULL,
    cuerpo text NOT NULL,
    badge text,
    imagen_url text,
    visible boolean DEFAULT true NOT NULL,
    orden integer DEFAULT 0 NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    "timestamp" timestamp without time zone DEFAULT now() NOT NULL,
    actor_id uuid,
    actor_rol text,
    accion text NOT NULL,
    entidad_tipo text,
    entidad_id uuid,
    cambios_json jsonb,
    gate_evaluado text,
    decision text,
    ip_origen text,
    razon_texto text
);

CREATE TABLE IF NOT EXISTS public.bancos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    nombre text NOT NULL,
    codigo text,
    activo boolean DEFAULT true NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.bitacora_articulos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    slug text NOT NULL,
    titulo text NOT NULL,
    extracto text NOT NULL,
    contenido_largo text NOT NULL,
    categoria public.bitacora_categoria NOT NULL,
    imagen_portada text,
    fecha_publicacion text NOT NULL,
    autor_id uuid,
    proyecto_relacionado_id uuid,
    publicado boolean DEFAULT false NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.bom_material (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    schema_id uuid NOT NULL,
    producto_id uuid,
    cantidad numeric(10,2) NOT NULL,
    unidad text NOT NULL,
    origen public.origen_bom NOT NULL,
    homologable boolean DEFAULT false NOT NULL,
    item_variante_id uuid
);

CREATE TABLE IF NOT EXISTS public.cambios_contrato (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    proyecto_id uuid NOT NULL,
    tipo_cambio public.tipo_cambio_contrato NOT NULL,
    descripcion text NOT NULL,
    dispara_desfase boolean DEFAULT false NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.casos_garantia (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    proyecto_id uuid NOT NULL,
    modulo_id uuid,
    cliente_id uuid,
    descripcion text NOT NULL,
    fotos jsonb DEFAULT '[]'::jsonb,
    estado public.estado_caso_garantia DEFAULT 'reportado'::public.estado_caso_garantia NOT NULL,
    dentro_garantia_contractual boolean DEFAULT true NOT NULL,
    fecha_reporte text NOT NULL,
    diagnostico text,
    solucion_aplicada text,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.catalogo_acabados (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    nombre text NOT NULL,
    familia text,
    color text,
    color_hex text,
    textura text,
    precio_diferencial numeric(14,2),
    imagen_textura_url text,
    marca text
);

CREATE TABLE IF NOT EXISTS public.catalogo_espacios_arquitectonicos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    codigo text NOT NULL,
    nombre text NOT NULL,
    descripcion text,
    unidad_base text,
    rango_minimo numeric(14,2),
    rango_maximo numeric(14,2),
    ejemplo_tamanio text,
    modulos_tipicos_json jsonb,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.catalogo_producto_acabados (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    producto_catalogo_id uuid NOT NULL,
    acabado_id uuid NOT NULL,
    es_default boolean DEFAULT false NOT NULL
);

CREATE TABLE IF NOT EXISTS public.categorias (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    nombre text NOT NULL,
    tipo text NOT NULL,
    padre_id uuid,
    activo boolean DEFAULT true NOT NULL
);

CREATE TABLE IF NOT EXISTS public.checks_produccion (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    proyecto_id uuid NOT NULL,
    fecha_check text NOT NULL,
    ratio_insumos numeric(5,2) NOT NULL,
    ratio_pagos numeric(5,2) NOT NULL,
    ratio_produccion numeric(5,2) NOT NULL,
    desenlace_sugerido public.desenlace_check NOT NULL,
    desenlace_final public.desenlace_check,
    override_justificacion text,
    comisiones_reducidas_pct numeric(5,2),
    verificador_id uuid,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.citaciones_calidad (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    proyecto_id uuid NOT NULL,
    modulos_ids jsonb DEFAULT '[]'::jsonb NOT NULL,
    estado text DEFAULT 'citada'::text NOT NULL,
    fecha text NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.citas_garantia (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    caso_id uuid NOT NULL,
    proyecto_id uuid NOT NULL,
    fecha text NOT NULL,
    diagnosticado_por uuid,
    resultado text,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.clientes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    nombre text NOT NULL,
    documento text,
    telefono text,
    email text,
    domicilio text,
    origen text DEFAULT 'manual'::text,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.comunicaciones_progreso (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    proyecto_id uuid NOT NULL,
    tipo text DEFAULT 'adelanto'::text NOT NULL,
    contenido text NOT NULL,
    visible_al_cliente boolean DEFAULT true NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.configuracion_asistente (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    clave text NOT NULL,
    valor jsonb NOT NULL,
    actualizada_por uuid,
    actualizada_en timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.contenedores_artefactos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    contenedor_descriptivo_id uuid NOT NULL,
    categoria text NOT NULL,
    dimensiones_mm text,
    tipo_specifique text,
    ubicacion text,
    foto_urls text[] DEFAULT '{}'::text[] NOT NULL,
    archivos_urls text[] DEFAULT '{}'::text[] NOT NULL,
    requiere_verificacion boolean DEFAULT false NOT NULL,
    validado_por uuid,
    validado_en timestamp without time zone,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.contenedores_descriptivos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    espacio_variante_id uuid,
    grupo_item_id uuid,
    descripcion text,
    "fotosEspacio" jsonb DEFAULT '[]'::jsonb CONSTRAINT contenedores_descriptivos_fotos_espacio_not_null NOT NULL,
    "fotosDisenio" jsonb DEFAULT '[]'::jsonb CONSTRAINT contenedores_descriptivos_fotos_disenio_not_null NOT NULL,
    "fotosReferencia" jsonb DEFAULT '[]'::jsonb CONSTRAINT contenedores_descriptivos_fotos_referencia_not_null NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL,
    CONSTRAINT one_parent CHECK ((((espacio_variante_id IS NOT NULL) AND (grupo_item_id IS NULL)) OR ((espacio_variante_id IS NULL) AND (grupo_item_id IS NOT NULL))))
);

CREATE TABLE IF NOT EXISTS public.contratos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    proyecto_id uuid NOT NULL,
    codigo_contrato text NOT NULL,
    fecha_contrato text,
    contratante_domicilio text,
    plazo_ejecucion_texto text DEFAULT '4 a 5'::text,
    holgura_dias integer DEFAULT 8,
    garantia_anios integer DEFAULT 2,
    objeto_items text,
    especificaciones_estructura text,
    especificaciones_herrajes text,
    especificaciones_mesones text,
    especificaciones_desmonte text,
    valor_total numeric(14,2) NOT NULL,
    estado public.estado_contrato DEFAULT 'borrador'::public.estado_contrato NOT NULL,
    email_asunto text,
    email_cuerpo text,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL,
    plazo_semanas integer,
    alcance_suministros text,
    anexo_propuesta_identificacion text,
    aplica_clausula_penalidad boolean DEFAULT true NOT NULL,
    fecha_entrega_maxima text,
    aplica_penalidad_definitiva boolean DEFAULT true NOT NULL,
    incluye_iva boolean DEFAULT false NOT NULL
);

CREATE TABLE IF NOT EXISTS public.conversaciones_asistente (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    usuario_id uuid NOT NULL,
    creada_en timestamp without time zone DEFAULT now() NOT NULL,
    actualizada_en timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.cronograma_etapas (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    cronograma_id uuid NOT NULL,
    linea public.linea_cronograma NOT NULL,
    etapa public.etapa_cronograma NOT NULL,
    fecha_ideal text NOT NULL,
    fecha_real text NOT NULL,
    estado text NOT NULL
);

CREATE TABLE IF NOT EXISTS public.cronogramas (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    proyecto_id uuid NOT NULL,
    base_semanas integer NOT NULL,
    holgura_maxima_dias integer NOT NULL,
    promesa_semanas integer NOT NULL,
    fecha_fijacion text NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.cuentas_cobro_proveedor (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    proveedor_id uuid NOT NULL,
    orden_compra_id uuid,
    obligacion_id uuid,
    concepto text NOT NULL,
    valor numeric(14,2) NOT NULL,
    estado public.estado_cuenta_cobro DEFAULT 'emitida'::public.estado_cuenta_cobro NOT NULL,
    firma_digital text NOT NULL,
    url_documento text,
    fecha_emision text NOT NULL,
    fecha_vencimiento text,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.cuentas_financieras (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    nombre text NOT NULL,
    tipo text,
    saldo_inicial numeric(14,2) DEFAULT '0'::numeric NOT NULL,
    saldo_actual numeric(14,2) DEFAULT '0'::numeric NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.desfases_cronograma (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    proyecto_id uuid NOT NULL,
    dias_desfase integer NOT NULL,
    causa public.causa_desfase NOT NULL,
    composicion_causal jsonb DEFAULT '[]'::jsonb NOT NULL,
    motivo text NOT NULL,
    aplicado boolean DEFAULT false NOT NULL,
    decision_manual text,
    autorizado_por uuid,
    resultado_recalculo text,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.documentos_proyecto (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    proyecto_id uuid NOT NULL,
    etapa public.macro_fase_proyecto NOT NULL,
    alojador public.alojador_documento NOT NULL,
    url text NOT NULL,
    nombre text NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.espacio_variante_acabados (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    espacio_variante_id uuid NOT NULL,
    acabado_id uuid NOT NULL,
    descripcion_uso text NOT NULL,
    orden integer DEFAULT 0 NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.espacio_variantes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    proyecto_id uuid NOT NULL,
    nombre_espacio text NOT NULL,
    nombre_variante text DEFAULT 'Inicial'::text,
    descripcion text,
    activa boolean DEFAULT false NOT NULL,
    visible_en_propuesta_publica boolean DEFAULT true NOT NULL,
    orden integer DEFAULT 0,
    jornadas_desarrollo_tecnico numeric(8,2) DEFAULT '0'::numeric,
    jornadas_ensamblaje_taller numeric(8,2) DEFAULT '0'::numeric,
    jornadas_instalacion_obra numeric(8,2) DEFAULT '0'::numeric,
    "fotosEspacio" jsonb DEFAULT '[]'::jsonb,
    "fotosDisenio" jsonb DEFAULT '[]'::jsonb,
    "fotosReferencia" jsonb DEFAULT '[]'::jsonb,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL,
    tipo_espacio text,
    plantilla_espacio_id uuid
);

CREATE TABLE IF NOT EXISTS public.espacios_artefactos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    espacio_variante_id uuid NOT NULL,
    categoria text NOT NULL,
    dimensiones_mm text,
    tipo_specifique text,
    ubicacion text,
    foto_url text,
    requiere_verificacion boolean DEFAULT false NOT NULL,
    validado_por uuid,
    validado_en timestamp without time zone,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL,
    descripcion text,
    foto_urls text[] DEFAULT '{}'::text[] NOT NULL,
    archivos_urls text[] DEFAULT '{}'::text[] NOT NULL
);

CREATE TABLE IF NOT EXISTS public.estimaciones (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    proyecto_id uuid NOT NULL,
    valor numeric(14,2) NOT NULL,
    cantidad_modulos integer NOT NULL,
    duracion_estimada text NOT NULL,
    factor_crecimiento numeric(5,2) NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.eventos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    ocurrencia_id text,
    tipo_evento text NOT NULL,
    entidad text NOT NULL,
    entidad_id uuid NOT NULL,
    estado_antes text,
    estado_despues text,
    actor_id uuid,
    actor_rol text,
    evento_referencia_id uuid,
    lead_id uuid,
    cliente_id uuid,
    proyecto_id uuid,
    contrato_id uuid,
    payload jsonb,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.eventos_conversion_offline (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    lead_id uuid NOT NULL,
    contrato_id uuid,
    nombre_evento_google text NOT NULL,
    valor_conversion numeric(14,2) DEFAULT '0'::numeric NOT NULL,
    gclid_usado text,
    hashed_phone_usado text,
    estado_envio public.estado_envio_google DEFAULT 'pendiente'::public.estado_envio_google NOT NULL,
    respuesta_google_api jsonb,
    reintentos integer DEFAULT 0,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    enviado_en timestamp without time zone
);

CREATE TABLE IF NOT EXISTS public.grupos_item (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    espacio_variante_id uuid NOT NULL,
    nombre text NOT NULL,
    padre_id uuid,
    orden integer DEFAULT 0 NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    jornadas_desarrollo_tecnico numeric(8,2) DEFAULT '0'::numeric NOT NULL,
    jornadas_ensamblaje_taller numeric(8,2) DEFAULT '0'::numeric NOT NULL,
    jornadas_instalacion_obra numeric(8,2) DEFAULT '0'::numeric NOT NULL,
    estado text DEFAULT 'temporal'::text NOT NULL,
    producto_catalogo_id uuid,
    updated_at timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.herramientas (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    nombre text NOT NULL,
    estado_operativo public.estado_operativo_herramienta DEFAULT 'operativa'::public.estado_operativo_herramienta NOT NULL,
    valor numeric(14,2) NOT NULL,
    foto_url text,
    proveedor_id uuid,
    orden_compra_reposicion_id uuid,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.hitos_pago (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    contrato_id uuid NOT NULL,
    orden integer NOT NULL,
    tipo public.tipo_hito_pago NOT NULL,
    monto_o_porcentaje numeric(14,2) NOT NULL,
    razon text,
    fecha_limite text
);

CREATE TABLE IF NOT EXISTS public.imagenes_portfolio (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    portfolio_id uuid NOT NULL,
    imagen_url text NOT NULL,
    descripcion text,
    orden integer DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.instalaciones (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    proyecto_id uuid NOT NULL,
    rango_fecha_inicio text NOT NULL,
    rango_fecha_fin text NOT NULL,
    estado public.estado_instalacion DEFAULT 'programada'::public.estado_instalacion NOT NULL,
    adelantada_por uuid,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.items_orden_compra (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    orden_compra_id uuid NOT NULL,
    producto_catalogo_id uuid,
    especificacion text,
    cantidad_esperada integer NOT NULL,
    recibido_cantidad integer DEFAULT 0 NOT NULL,
    sin_defectos boolean DEFAULT true NOT NULL
);

CREATE TABLE IF NOT EXISTS public.items_variante (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    variante_id uuid NOT NULL,
    catalogo_id uuid,
    nombre_personalizado text,
    cantidad numeric(10,2) DEFAULT '1'::numeric NOT NULL,
    precio_unitario numeric(14,2) DEFAULT '0'::numeric NOT NULL,
    total_linea numeric(14,2),
    anulado boolean DEFAULT false NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    es_referencial boolean DEFAULT false NOT NULL,
    fuente_referencial public.fuente_referencial,
    grupo_referencial text,
    updated_at timestamp without time zone DEFAULT now() NOT NULL,
    comentario text,
    grupo_item_id uuid,
    foto_url text,
    referencia text,
    color text,
    dimensiones text,
    acabado text,
    espesor text,
    campos_personalizados jsonb DEFAULT '[]'::jsonb NOT NULL,
    marca text,
    jornadas_desarrollo_tecnico numeric(8,2) DEFAULT '0'::numeric NOT NULL,
    jornadas_ensamblaje_taller numeric(8,2) DEFAULT '0'::numeric NOT NULL,
    jornadas_instalacion_obra numeric(8,2) DEFAULT '0'::numeric NOT NULL
);

CREATE TABLE IF NOT EXISTS public.leads (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    nombre text NOT NULL,
    telefono_whatsapp text,
    email text,
    utm_source text,
    utm_medium text,
    utm_campaign text,
    score_conversion integer DEFAULT 0,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    gclid text,
    wbraid text,
    gbraid text,
    utm_term text,
    utm_content text,
    hashed_phone text,
    hashed_email text,
    tipo_proyecto text,
    ubicacion text,
    etapa public.estado_lead DEFAULT 'nuevo_lead'::public.estado_lead NOT NULL,
    proyecto_id uuid,
    cliente_id uuid,
    updated_at timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.llamadas_herramienta_asistente (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    usuario_id uuid NOT NULL,
    tipo public.tipo_llamada_asistente NOT NULL,
    herramienta text,
    proveedor_clave_id uuid,
    modelo text,
    entrada_resumen text,
    resultado_resumen text,
    tokens_entrada integer,
    tokens_salida integer,
    costo_estimado numeric(12,6),
    duracion_ms integer,
    detalle text,
    creada_en timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.mensajes_asistente (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    conversacion_id uuid NOT NULL,
    rol public.rol_mensaje_asistente NOT NULL,
    contenido jsonb NOT NULL,
    creado_en timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.modulos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    proyecto_id uuid NOT NULL,
    espacio_variante_id uuid,
    nombre text NOT NULL,
    estado text NOT NULL,
    padre_id uuid,
    padre_linaje jsonb DEFAULT '[]'::jsonb NOT NULL,
    tipo_modulo text,
    cantidad integer DEFAULT 1 NOT NULL,
    horas_estimadas numeric(8,2) DEFAULT '0'::numeric NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.modulos_artefactos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    modulo_id uuid NOT NULL,
    tipo public.tipo_modulo_artefacto NOT NULL,
    fuente public.fuente_modulo_artefacto NOT NULL,
    url text NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.movimientos_financieros (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    fecha text NOT NULL,
    descripcion text,
    tipo text NOT NULL,
    monto numeric(14,2) NOT NULL,
    estado text DEFAULT 'asentado'::text NOT NULL,
    cuenta_origen_id uuid,
    cuenta_destino_id uuid,
    obligacion_id uuid,
    proyecto_id uuid,
    contrato_id uuid,
    orden_compra_id uuid,
    socio_id uuid,
    medio_pago text,
    comprobante_url text,
    prioridad_pago integer,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    proveedor_id uuid
);

CREATE TABLE IF NOT EXISTS public.notas_reunion (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    proyecto_id uuid NOT NULL,
    espacio_variante_id uuid,
    categoria public.categoria_nota_reunion NOT NULL,
    contenido text NOT NULL,
    creado_por uuid,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.novedades_criticas (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    proyecto_id uuid NOT NULL,
    descripcion text NOT NULL,
    fase text NOT NULL,
    ventana_sla_horas integer NOT NULL,
    estado public.estado_novedad_critica DEFAULT 'abierta'::public.estado_novedad_critica NOT NULL,
    escalado_a uuid,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.obligaciones_pendientes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    descripcion text NOT NULL,
    origen public.origen_obligacion NOT NULL,
    monto_total numeric(14,2) NOT NULL,
    monto_pagado numeric(14,2) DEFAULT '0'::numeric NOT NULL,
    fecha_vencimiento text NOT NULL,
    estado text DEFAULT 'pendiente'::text NOT NULL,
    cliente_id uuid,
    proveedor_id uuid,
    proyecto_id uuid,
    contrato_id uuid,
    persona_id uuid,
    hito_id uuid,
    orden_compra_id uuid,
    base_calculo text,
    porcentaje numeric(5,2),
    tipo_comision text,
    cantidad_modulos integer,
    desfase_id uuid,
    periodicidad text,
    deduccion_diseno_3d boolean DEFAULT false NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.ordenes_compra (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    codigo_orden text NOT NULL,
    proyecto_id uuid,
    proveedor_id uuid NOT NULL,
    monto_total numeric(14,2) NOT NULL,
    anticipo_monto numeric(14,2),
    estado public.estado_orden_compra_v2 DEFAULT 'solicitada'::public.estado_orden_compra_v2 NOT NULL,
    mecanica_pago public.mecanica_pago_oc NOT NULL,
    fecha_recepcion_esperada text,
    tiempo_entrega_dias integer,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.ordenes_trabajo (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    proyecto_id uuid NOT NULL,
    codigo_orden text NOT NULL,
    pedido_web_id uuid,
    tipo public.tipo_orden_trabajo DEFAULT 'produccion'::public.tipo_orden_trabajo NOT NULL,
    estado text DEFAULT 'pendiente'::text NOT NULL,
    fecha_entrega text,
    notas text,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.parametros (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    clave text NOT NULL,
    grupo text,
    tipo text NOT NULL,
    valor_numeric numeric(14,2),
    valor_texto text,
    valor_booleano boolean,
    unidad text,
    descripcion text,
    vigente_desde timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL,
    CONSTRAINT parametros_exclusion_valores CHECK ((((tipo = 'numerico'::text) AND (valor_numeric IS NOT NULL) AND (valor_texto IS NULL) AND (valor_booleano IS NULL)) OR ((tipo = 'texto'::text) AND (valor_numeric IS NULL) AND (valor_texto IS NOT NULL) AND (valor_booleano IS NULL)) OR ((tipo = 'booleano'::text) AND (valor_numeric IS NULL) AND (valor_texto IS NULL) AND (valor_booleano IS NOT NULL))))
);

CREATE TABLE IF NOT EXISTS public.parametros_historial (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    parametro_id uuid,
    clave_snapshot text NOT NULL,
    valor_numeric_anterior numeric(14,2),
    valor_numeric_nuevo numeric(14,2),
    valor_texto_anterior text,
    valor_texto_nuevo text,
    valor_booleano_anterior boolean,
    valor_booleano_nuevo boolean,
    actor_id uuid,
    actor_rol text,
    motivo text,
    vigente_desde timestamp without time zone DEFAULT now() NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.pedidos_web (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    cliente_id uuid NOT NULL,
    proyecto_id uuid,
    total_pedido numeric(14,2) NOT NULL,
    estado text DEFAULT 'pendiente'::text NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.personas (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    nombre text NOT NULL,
    documento text,
    telefono text,
    foto_url text,
    email text,
    activo boolean DEFAULT true NOT NULL,
    direccion text,
    referencia_1_nombre text,
    referencia_1_relacion text,
    referencia_1_telefono text,
    referencia_2_nombre text,
    referencia_2_relacion text,
    referencia_2_telefono text
);

CREATE TABLE IF NOT EXISTS public.personas_roles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    persona_id uuid,
    activo boolean DEFAULT true NOT NULL,
    desde timestamp without time zone DEFAULT now() NOT NULL,
    rol_id public.rol_canonico NOT NULL
);

CREATE TABLE IF NOT EXISTS public.plantilla_grupos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    plantilla_espacio_id uuid NOT NULL,
    nombre text NOT NULL,
    padre_id uuid,
    orden integer DEFAULT 0 NOT NULL,
    jornadas_desarrollo_tecnico numeric(8,2) DEFAULT '0'::numeric NOT NULL,
    jornadas_ensamblaje_taller numeric(8,2) DEFAULT '0'::numeric NOT NULL,
    jornadas_instalacion_obra numeric(8,2) DEFAULT '0'::numeric NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.plantilla_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    plantilla_espacio_id uuid NOT NULL,
    plantilla_grupo_id uuid,
    nombre_personalizado text NOT NULL,
    cantidad numeric(10,2) DEFAULT '1'::numeric NOT NULL,
    precio_unitario numeric(14,2) DEFAULT '0'::numeric NOT NULL,
    es_referencial boolean DEFAULT false NOT NULL,
    fuente_referencial text,
    grupo_referencial text,
    orden integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.plantillas_espacio (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    nombre text NOT NULL,
    tipo_espacio text NOT NULL,
    descripcion text,
    icono text,
    orden integer DEFAULT 0 NOT NULL,
    activa boolean DEFAULT true NOT NULL,
    jornadas_desarrollo_tecnico numeric(8,2) DEFAULT '0'::numeric NOT NULL,
    jornadas_ensamblaje_taller numeric(8,2) DEFAULT '0'::numeric NOT NULL,
    jornadas_instalacion_obra numeric(8,2) DEFAULT '0'::numeric NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.portafolio (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    proyecto_id uuid,
    titulo text NOT NULL,
    descripcion_comercial text,
    categoria_espacio text NOT NULL,
    materiales_destacados jsonb DEFAULT '[]'::jsonb NOT NULL,
    precio_referencial text,
    imagen_portafolio_url text,
    galeria_portafolio_url jsonb DEFAULT '[]'::jsonb NOT NULL,
    barrio text,
    tipo_proyecto text,
    publicado boolean DEFAULT false NOT NULL,
    destacado boolean DEFAULT false NOT NULL,
    orden integer DEFAULT 0 NOT NULL,
    slug text NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL,
    espacio_variante_id uuid
);

CREATE TABLE IF NOT EXISTS public.portfolio_publico (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    proyecto_id uuid,
    titulo text NOT NULL,
    slug text NOT NULL,
    categoria_espacio text,
    barrio text,
    publicado boolean DEFAULT false NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.procedencia (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    hijo_entidad text NOT NULL,
    hijo_id uuid NOT NULL,
    padre_entidad text NOT NULL,
    padre_id uuid NOT NULL,
    tipo_evento text,
    tipo_relacion text,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.productos_catalogo (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    sku text NOT NULL,
    descripcion text NOT NULL,
    tipo text,
    unidad_medida text DEFAULT 'ud'::text,
    precio_directo numeric(14,2),
    precio_publico numeric(14,2),
    stock_actual integer DEFAULT 0,
    proveedor_id uuid,
    imagen_url text,
    modelo_3d_url text,
    categoria_comercial text,
    publicado_web boolean DEFAULT false NOT NULL,
    anulado boolean DEFAULT false NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL,
    proyecto_origen_id uuid,
    galeria_imagenes_url jsonb DEFAULT '[]'::jsonb NOT NULL,
    campos_personalizados jsonb DEFAULT '[]'::jsonb NOT NULL,
    ficha_tecnica_urls jsonb DEFAULT '[]'::jsonb NOT NULL
);

CREATE TABLE IF NOT EXISTS public.productos_tienda (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    catalogo_id uuid NOT NULL,
    descripcion_diseno text,
    imagen_principal_url text,
    categoria public.shop_categoria NOT NULL,
    visible_en_tienda boolean DEFAULT false NOT NULL,
    valor_tienda numeric(14,2) NOT NULL,
    inventario_disponible integer DEFAULT 0 NOT NULL,
    calificacion_promedio numeric(3,2),
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.productos_tienda_componentes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    producto_tienda_id uuid NOT NULL,
    catalogo_id uuid NOT NULL,
    cantidad numeric(10,2) DEFAULT '1'::numeric NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.propuestas_asistente (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    conversacion_id uuid NOT NULL,
    usuario_id uuid NOT NULL,
    herramienta text NOT NULL,
    entrada jsonb NOT NULL,
    resumen text NOT NULL,
    estado public.estado_propuesta_asistente DEFAULT 'pendiente'::public.estado_propuesta_asistente NOT NULL,
    creada_en timestamp without time zone DEFAULT now() NOT NULL,
    vence_en timestamp without time zone NOT NULL,
    resuelta_en timestamp without time zone
);

CREATE TABLE IF NOT EXISTS public.propuestas_versiones (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    proyecto_id uuid NOT NULL,
    version integer NOT NULL,
    snapshot_json jsonb NOT NULL,
    publicada_en timestamp without time zone DEFAULT now() NOT NULL,
    publicada_por_id uuid,
    nombre text
);

CREATE TABLE IF NOT EXISTS public.proveedor_cuentas_bancarias (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    proveedor_id uuid NOT NULL,
    tipo text DEFAULT 'banco'::text NOT NULL,
    alias text,
    banco_id uuid,
    tipo_cuenta text,
    numero_cuenta text,
    titular text,
    documento_titular text,
    tipo_llave text,
    llave text,
    es_principal boolean DEFAULT false NOT NULL,
    activa boolean DEFAULT true NOT NULL,
    notas text,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.proveedores (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    nombre text NOT NULL,
    nit text,
    categoria text,
    telefono_comercial text,
    direccion_despacho text,
    ciudad text,
    medio_pago text,
    dias_entrega_default integer,
    transportadora text,
    tarifa_flete numeric(14,2),
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    descripcion text,
    contacto_nombre text,
    contacto_cargo text,
    email text,
    whatsapp text,
    telefono_alterno text
);

CREATE TABLE IF NOT EXISTS public.proveedores_asistente (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    proveedor public.proveedor_asistente NOT NULL,
    etiqueta text NOT NULL,
    clave_cifrada text NOT NULL,
    clave_ultimos4 text NOT NULL,
    orden integer NOT NULL,
    estado public.estado_clave_asistente DEFAULT 'activa'::public.estado_clave_asistente NOT NULL,
    enfriada_hasta timestamp without time zone,
    creada_en timestamp without time zone DEFAULT now() NOT NULL,
    actualizada_en timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.proyectos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    cliente_id uuid,
    comercial_id uuid,
    nombre_proyecto text NOT NULL,
    direccion_obra text,
    estado public.estado_proyecto DEFAULT 'activa'::public.estado_proyecto NOT NULL,
    costos_operativos numeric(14,2) DEFAULT '0'::numeric,
    imprevistos_instalacion numeric(14,2) DEFAULT '0'::numeric,
    descuento_comercial numeric(14,2) DEFAULT '0'::numeric,
    ajuste_arbitrario numeric(14,2) DEFAULT '0'::numeric,
    garantia_anios integer DEFAULT 2,
    dias_entrega_estimados integer,
    aplica_iva boolean DEFAULT false,
    porcentaje_iva numeric(5,2) DEFAULT '19'::numeric,
    descripcion_semantica text,
    verificador_id uuid,
    fecha_entrada_desarrollo text,
    comercial_vendedor_id uuid,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL,
    tipo_proyecto public.tipo_proyecto DEFAULT 'personalizado'::public.tipo_proyecto NOT NULL,
    codigo text NOT NULL,
    costos_logisticos numeric(14,2) DEFAULT '0'::numeric
);

CREATE TABLE IF NOT EXISTS public.proyectos_estados_historial (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    proyecto_id uuid NOT NULL,
    "estadoAnterior" public.estado_proyecto NOT NULL,
    "estadoNuevo" public.estado_proyecto NOT NULL,
    cambiado_por uuid,
    razon text,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.recepciones_material (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    orden_compra_id uuid NOT NULL,
    proyecto_id uuid,
    check_pedido_bien boolean DEFAULT false NOT NULL,
    check_despacho_bien boolean DEFAULT false NOT NULL,
    check_material boolean DEFAULT false NOT NULL,
    estado public.estado_recepcion_material DEFAULT 'pendiente'::public.estado_recepcion_material NOT NULL,
    descripcion_defecto text,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.registros_gate_caja (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    orden_compra_id uuid NOT NULL,
    fecha text NOT NULL,
    monto_solicitado numeric(14,2) NOT NULL,
    saldo_disponible numeric(14,2) NOT NULL,
    bloqueado boolean DEFAULT false NOT NULL,
    decision text,
    resolucion text,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.renders_conceptuales (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tipo_espacio text NOT NULL,
    imagen_url text NOT NULL,
    titulo text,
    visible boolean DEFAULT true NOT NULL,
    orden integer DEFAULT 0 NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.reprocesos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    proyecto_id uuid NOT NULL,
    origen public.origen_reproceso NOT NULL,
    modulo_id uuid,
    culpable text,
    granularidad text,
    descripcion text,
    estado text DEFAULT 'abierto'::text NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.retomas (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    proyecto_id uuid NOT NULL,
    medidas jsonb,
    fotos jsonb DEFAULT '[]'::jsonb,
    anomalia_detectada boolean DEFAULT false NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.roles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    codigo text NOT NULL,
    nombre text NOT NULL,
    descripcion text
);

CREATE TABLE IF NOT EXISTS public.schemas_proyecto (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    proyecto_id uuid NOT NULL,
    version integer NOT NULL,
    estado public.estado_schema_proyecto DEFAULT 'borrador'::public.estado_schema_proyecto NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    aprobado_en timestamp without time zone
);

CREATE TABLE IF NOT EXISTS public.tareas_produccion (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    orden_id uuid NOT NULL,
    nombre_tarea text NOT NULL,
    estado text DEFAULT 'pendiente'::text NOT NULL,
    operario_id uuid,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.testimonios (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    contenido text NOT NULL,
    rating integer,
    curado boolean DEFAULT false NOT NULL,
    aprobado boolean DEFAULT false NOT NULL,
    publicado boolean DEFAULT false NOT NULL,
    fuente public.fuente_testimonio NOT NULL,
    barrio text,
    tipo_proyecto text,
    url_fuente text,
    fecha_publicacion text,
    cliente_id uuid,
    proyecto_id uuid,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL,
    nombre_autor text
);

CREATE TABLE IF NOT EXISTS public.tokens_mcp (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    usuario_id uuid NOT NULL,
    etiqueta text NOT NULL,
    hash text NOT NULL,
    creado_en timestamp without time zone DEFAULT now() NOT NULL,
    ultimo_uso_en timestamp without time zone,
    revocado_en timestamp without time zone
);

CREATE TABLE IF NOT EXISTS public.usuarios (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    email text NOT NULL,
    password_hash text,
    tipo public.tipo_usuario NOT NULL,
    rol_empleado public.rol_empleado,
    cliente_id uuid,
    nombre text NOT NULL,
    activo boolean DEFAULT true NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    updated_at timestamp without time zone DEFAULT now() NOT NULL,
    persona_id uuid,
    invite_token text,
    invite_token_expira_en timestamp without time zone
);

CREATE TABLE IF NOT EXISTS public.verificaciones (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    proyecto_id uuid NOT NULL,
    tipo_gate public.tipo_gate NOT NULL,
    veredicto public.veredicto_gate NOT NULL,
    verificador_id uuid NOT NULL,
    creado_en timestamp without time zone DEFAULT now() NOT NULL
);

DO $bl$
BEGIN
ALTER TABLE ONLY public.acabados_muestras
    ADD CONSTRAINT acabados_muestras_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.actas_entrega
    ADD CONSTRAINT actas_entrega_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.actas_entrega
    ADD CONSTRAINT actas_entrega_proyecto_id_unique UNIQUE (proyecto_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.adjuntos_asistente
    ADD CONSTRAINT adjuntos_asistente_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.agnostic_records
    ADD CONSTRAINT agnostic_records_pkey PRIMARY KEY (namespace, id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.atributos_tecnicos
    ADD CONSTRAINT atributos_tecnicos_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT audit_logs_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.bancos
    ADD CONSTRAINT bancos_nombre_unique UNIQUE (nombre);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.bancos
    ADD CONSTRAINT bancos_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.bitacora_articulos
    ADD CONSTRAINT bitacora_articulos_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.bitacora_articulos
    ADD CONSTRAINT bitacora_articulos_slug_unique UNIQUE (slug);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.bom_material
    ADD CONSTRAINT bom_material_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.cambios_contrato
    ADD CONSTRAINT cambios_contrato_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.casos_garantia
    ADD CONSTRAINT casos_garantia_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.catalogo_acabados
    ADD CONSTRAINT catalogo_acabados_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.catalogo_espacios_arquitectonicos
    ADD CONSTRAINT catalogo_espacios_arquitectonicos_codigo_unique UNIQUE (codigo);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.catalogo_espacios_arquitectonicos
    ADD CONSTRAINT catalogo_espacios_arquitectonicos_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.catalogo_producto_acabados
    ADD CONSTRAINT catalogo_producto_acabados_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.categorias
    ADD CONSTRAINT categorias_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.checks_produccion
    ADD CONSTRAINT checks_produccion_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.citaciones_calidad
    ADD CONSTRAINT citaciones_calidad_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.citas_garantia
    ADD CONSTRAINT citas_garantia_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.clientes
    ADD CONSTRAINT clientes_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.comunicaciones_progreso
    ADD CONSTRAINT comunicaciones_progreso_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.configuracion_asistente
    ADD CONSTRAINT configuracion_asistente_clave_unique UNIQUE (clave);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.configuracion_asistente
    ADD CONSTRAINT configuracion_asistente_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.contenedores_artefactos
    ADD CONSTRAINT contenedores_artefactos_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.contenedores_descriptivos
    ADD CONSTRAINT contenedores_descriptivos_espacio_variante_id_unique UNIQUE (espacio_variante_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.contenedores_descriptivos
    ADD CONSTRAINT contenedores_descriptivos_grupo_item_id_unique UNIQUE (grupo_item_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.contenedores_descriptivos
    ADD CONSTRAINT contenedores_descriptivos_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.contratos
    ADD CONSTRAINT contratos_codigo_contrato_unique UNIQUE (codigo_contrato);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.contratos
    ADD CONSTRAINT contratos_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.conversaciones_asistente
    ADD CONSTRAINT conversaciones_asistente_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.cronograma_etapas
    ADD CONSTRAINT cronograma_etapas_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.cronogramas
    ADD CONSTRAINT cronogramas_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.cuentas_cobro_proveedor
    ADD CONSTRAINT cuentas_cobro_proveedor_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.cuentas_financieras
    ADD CONSTRAINT cuentas_financieras_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.desfases_cronograma
    ADD CONSTRAINT desfases_cronograma_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.documentos_proyecto
    ADD CONSTRAINT documentos_proyecto_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.espacio_variante_acabados
    ADD CONSTRAINT espacio_variante_acabados_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.espacio_variantes
    ADD CONSTRAINT espacio_variantes_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.espacios_artefactos
    ADD CONSTRAINT espacios_artefactos_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.estimaciones
    ADD CONSTRAINT estimaciones_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.estimaciones
    ADD CONSTRAINT estimaciones_proyecto_id_unique UNIQUE (proyecto_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.eventos_conversion_offline
    ADD CONSTRAINT eventos_conversion_offline_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.eventos
    ADD CONSTRAINT eventos_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.grupos_item
    ADD CONSTRAINT grupos_item_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.herramientas
    ADD CONSTRAINT herramientas_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.hitos_pago
    ADD CONSTRAINT hitos_pago_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.imagenes_portfolio
    ADD CONSTRAINT imagenes_portfolio_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.instalaciones
    ADD CONSTRAINT instalaciones_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.items_orden_compra
    ADD CONSTRAINT items_orden_compra_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.items_variante
    ADD CONSTRAINT items_variante_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.leads
    ADD CONSTRAINT leads_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.llamadas_herramienta_asistente
    ADD CONSTRAINT llamadas_herramienta_asistente_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.mensajes_asistente
    ADD CONSTRAINT mensajes_asistente_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.modulos_artefactos
    ADD CONSTRAINT modulos_artefactos_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.modulos
    ADD CONSTRAINT modulos_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.movimientos_financieros
    ADD CONSTRAINT movimientos_financieros_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.notas_reunion
    ADD CONSTRAINT notas_reunion_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.novedades_criticas
    ADD CONSTRAINT novedades_criticas_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.obligaciones_pendientes
    ADD CONSTRAINT obligaciones_pendientes_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.ordenes_compra
    ADD CONSTRAINT ordenes_compra_codigo_orden_unique UNIQUE (codigo_orden);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.ordenes_compra
    ADD CONSTRAINT ordenes_compra_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.ordenes_trabajo
    ADD CONSTRAINT ordenes_trabajo_codigo_orden_unique UNIQUE (codigo_orden);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.ordenes_trabajo
    ADD CONSTRAINT ordenes_trabajo_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.parametros
    ADD CONSTRAINT parametros_clave_unique UNIQUE (clave);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.parametros_historial
    ADD CONSTRAINT parametros_historial_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.parametros
    ADD CONSTRAINT parametros_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.pedidos_web
    ADD CONSTRAINT pedidos_web_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.personas
    ADD CONSTRAINT personas_documento_unique UNIQUE (documento);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.personas
    ADD CONSTRAINT personas_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.personas_roles
    ADD CONSTRAINT personas_roles_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.plantilla_grupos
    ADD CONSTRAINT plantilla_grupos_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.plantilla_items
    ADD CONSTRAINT plantilla_items_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.plantillas_espacio
    ADD CONSTRAINT plantillas_espacio_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.portafolio
    ADD CONSTRAINT portafolio_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.portafolio
    ADD CONSTRAINT portafolio_slug_unique UNIQUE (slug);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.portfolio_publico
    ADD CONSTRAINT portfolio_publico_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.portfolio_publico
    ADD CONSTRAINT portfolio_publico_slug_unique UNIQUE (slug);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.procedencia
    ADD CONSTRAINT procedencia_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.productos_catalogo
    ADD CONSTRAINT productos_catalogo_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.productos_catalogo
    ADD CONSTRAINT productos_catalogo_proyecto_origen_id_unique UNIQUE (proyecto_origen_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.productos_catalogo
    ADD CONSTRAINT productos_catalogo_sku_unique UNIQUE (sku);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.productos_tienda_componentes
    ADD CONSTRAINT productos_tienda_componentes_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.productos_tienda
    ADD CONSTRAINT productos_tienda_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.propuestas_asistente
    ADD CONSTRAINT propuestas_asistente_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.propuestas_versiones
    ADD CONSTRAINT propuestas_versiones_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.propuestas_versiones
    ADD CONSTRAINT propuestas_versiones_proyecto_id_version_unique UNIQUE (proyecto_id, version);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.proveedor_cuentas_bancarias
    ADD CONSTRAINT proveedor_cuentas_bancarias_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.proveedores_asistente
    ADD CONSTRAINT proveedores_asistente_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.proveedores
    ADD CONSTRAINT proveedores_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.proyectos_estados_historial
    ADD CONSTRAINT proyectos_estados_historial_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.proyectos
    ADD CONSTRAINT proyectos_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.recepciones_material
    ADD CONSTRAINT recepciones_material_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.registros_gate_caja
    ADD CONSTRAINT registros_gate_caja_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.renders_conceptuales
    ADD CONSTRAINT renders_conceptuales_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.reprocesos
    ADD CONSTRAINT reprocesos_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.retomas
    ADD CONSTRAINT retomas_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.retomas
    ADD CONSTRAINT retomas_proyecto_id_unique UNIQUE (proyecto_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.roles
    ADD CONSTRAINT roles_codigo_unique UNIQUE (codigo);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.roles
    ADD CONSTRAINT roles_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.schemas_proyecto
    ADD CONSTRAINT schemas_proyecto_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.tareas_produccion
    ADD CONSTRAINT tareas_produccion_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.testimonios
    ADD CONSTRAINT testimonios_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.tokens_mcp
    ADD CONSTRAINT tokens_mcp_hash_unique UNIQUE (hash);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.tokens_mcp
    ADD CONSTRAINT tokens_mcp_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.usuarios
    ADD CONSTRAINT usuarios_email_unique UNIQUE (email);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.usuarios
    ADD CONSTRAINT usuarios_invite_token_unique UNIQUE (invite_token);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.usuarios
    ADD CONSTRAINT usuarios_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.verificaciones
    ADD CONSTRAINT verificaciones_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

CREATE INDEX IF NOT EXISTS idx_agnostic_ns ON public.agnostic_records USING btree (namespace);

CREATE INDEX IF NOT EXISTS idx_espacio_variantes_plantilla_espacio_id ON public.espacio_variantes USING btree (plantilla_espacio_id);

CREATE INDEX IF NOT EXISTS idx_plantilla_grupos_plantilla_espacio_id ON public.plantilla_grupos USING btree (plantilla_espacio_id);

CREATE INDEX IF NOT EXISTS idx_plantilla_items_plantilla_espacio_id ON public.plantilla_items USING btree (plantilla_espacio_id);

CREATE INDEX IF NOT EXISTS idx_plantilla_items_plantilla_grupo_id ON public.plantilla_items USING btree (plantilla_grupo_id);

CREATE UNIQUE INDEX IF NOT EXISTS proveedor_cuentas_bancarias_principal_unique ON public.proveedor_cuentas_bancarias USING btree (proveedor_id) WHERE ((es_principal = true) AND (activa = true));

CREATE INDEX IF NOT EXISTS proveedor_cuentas_bancarias_proveedor_idx ON public.proveedor_cuentas_bancarias USING btree (proveedor_id);

CREATE UNIQUE INDEX IF NOT EXISTS proyectos_codigo_unique ON public.proyectos USING btree (codigo);

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.acabados_muestras FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.actas_entrega FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.atributos_tecnicos FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.audit_logs FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.bancos FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.bitacora_articulos FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.bom_material FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.cambios_contrato FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.casos_garantia FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.catalogo_acabados FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.catalogo_espacios_arquitectonicos FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.catalogo_producto_acabados FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.categorias FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.checks_produccion FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.citaciones_calidad FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.citas_garantia FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.clientes FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.comunicaciones_progreso FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.contenedores_descriptivos FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.contratos FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.cronograma_etapas FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.cronogramas FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.cuentas_cobro_proveedor FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.cuentas_financieras FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.desfases_cronograma FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.documentos_proyecto FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.espacio_variante_acabados FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.espacio_variantes FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.espacios_artefactos FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.estimaciones FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.eventos FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.eventos_conversion_offline FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.grupos_item FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.herramientas FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.hitos_pago FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.imagenes_portfolio FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.instalaciones FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.items_orden_compra FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.items_variante FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.leads FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.modulos FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.modulos_artefactos FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.movimientos_financieros FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.notas_reunion FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.novedades_criticas FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.obligaciones_pendientes FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.ordenes_compra FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.ordenes_trabajo FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.parametros FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.parametros_historial FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.pedidos_web FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.personas FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.personas_roles FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.portafolio FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.portfolio_publico FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.procedencia FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.productos_catalogo FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.productos_tienda FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.productos_tienda_componentes FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.propuestas_versiones FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.proveedor_cuentas_bancarias FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.proveedores FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.proyectos FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.proyectos_estados_historial FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.recepciones_material FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.registros_gate_caja FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.renders_conceptuales FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.reprocesos FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.retomas FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.roles FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.schemas_proyecto FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.tareas_produccion FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.testimonios FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.usuarios FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

CREATE OR REPLACE TRIGGER veta_notify_trigger AFTER INSERT OR DELETE OR UPDATE ON public.verificaciones FOR EACH ROW EXECUTE FUNCTION public.notify_veta_change();

DO $bl$
BEGIN
ALTER TABLE ONLY public.acabados_muestras
    ADD CONSTRAINT acabados_muestras_acabado_id_catalogo_acabados_id_fk FOREIGN KEY (acabado_id) REFERENCES public.catalogo_acabados(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.actas_entrega
    ADD CONSTRAINT actas_entrega_proyecto_id_proyectos_id_fk FOREIGN KEY (proyecto_id) REFERENCES public.proyectos(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.adjuntos_asistente
    ADD CONSTRAINT adjuntos_asistente_mensaje_id_mensajes_asistente_id_fk FOREIGN KEY (mensaje_id) REFERENCES public.mensajes_asistente(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT audit_logs_actor_id_usuarios_id_fk FOREIGN KEY (actor_id) REFERENCES public.usuarios(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.bitacora_articulos
    ADD CONSTRAINT bitacora_articulos_autor_id_personas_id_fk FOREIGN KEY (autor_id) REFERENCES public.personas(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.bitacora_articulos
    ADD CONSTRAINT bitacora_articulos_proyecto_relacionado_id_proyectos_id_fk FOREIGN KEY (proyecto_relacionado_id) REFERENCES public.proyectos(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.bom_material
    ADD CONSTRAINT bom_material_item_variante_id_items_variante_id_fk FOREIGN KEY (item_variante_id) REFERENCES public.items_variante(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.bom_material
    ADD CONSTRAINT bom_material_producto_id_productos_catalogo_id_fk FOREIGN KEY (producto_id) REFERENCES public.productos_catalogo(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.bom_material
    ADD CONSTRAINT bom_material_schema_id_schemas_proyecto_id_fk FOREIGN KEY (schema_id) REFERENCES public.schemas_proyecto(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.cambios_contrato
    ADD CONSTRAINT cambios_contrato_proyecto_id_proyectos_id_fk FOREIGN KEY (proyecto_id) REFERENCES public.proyectos(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.casos_garantia
    ADD CONSTRAINT casos_garantia_cliente_id_clientes_id_fk FOREIGN KEY (cliente_id) REFERENCES public.clientes(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.casos_garantia
    ADD CONSTRAINT casos_garantia_modulo_id_modulos_id_fk FOREIGN KEY (modulo_id) REFERENCES public.modulos(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.casos_garantia
    ADD CONSTRAINT casos_garantia_proyecto_id_proyectos_id_fk FOREIGN KEY (proyecto_id) REFERENCES public.proyectos(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.catalogo_producto_acabados
    ADD CONSTRAINT catalogo_producto_acabados_acabado_id_catalogo_acabados_id_fk FOREIGN KEY (acabado_id) REFERENCES public.catalogo_acabados(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.catalogo_producto_acabados
    ADD CONSTRAINT catalogo_producto_acabados_producto_catalogo_id_fk FOREIGN KEY (producto_catalogo_id) REFERENCES public.productos_catalogo(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.categorias
    ADD CONSTRAINT categorias_padre_id_categorias_id_fk FOREIGN KEY (padre_id) REFERENCES public.categorias(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.checks_produccion
    ADD CONSTRAINT checks_produccion_proyecto_id_proyectos_id_fk FOREIGN KEY (proyecto_id) REFERENCES public.proyectos(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.checks_produccion
    ADD CONSTRAINT checks_produccion_verificador_id_personas_id_fk FOREIGN KEY (verificador_id) REFERENCES public.personas(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.citaciones_calidad
    ADD CONSTRAINT citaciones_calidad_proyecto_id_proyectos_id_fk FOREIGN KEY (proyecto_id) REFERENCES public.proyectos(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.citas_garantia
    ADD CONSTRAINT citas_garantia_caso_id_casos_garantia_id_fk FOREIGN KEY (caso_id) REFERENCES public.casos_garantia(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.citas_garantia
    ADD CONSTRAINT citas_garantia_proyecto_id_proyectos_id_fk FOREIGN KEY (proyecto_id) REFERENCES public.proyectos(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.comunicaciones_progreso
    ADD CONSTRAINT comunicaciones_progreso_proyecto_id_proyectos_id_fk FOREIGN KEY (proyecto_id) REFERENCES public.proyectos(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.configuracion_asistente
    ADD CONSTRAINT configuracion_asistente_actualizada_por_usuarios_id_fk FOREIGN KEY (actualizada_por) REFERENCES public.usuarios(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.contenedores_artefactos
    ADD CONSTRAINT contenedores_artefactos_contenedor_descriptivo_id_fk FOREIGN KEY (contenedor_descriptivo_id) REFERENCES public.contenedores_descriptivos(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.contenedores_descriptivos
    ADD CONSTRAINT contenedores_descriptivos_espacio_variante_id_fk FOREIGN KEY (espacio_variante_id) REFERENCES public.espacio_variantes(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.contenedores_descriptivos
    ADD CONSTRAINT contenedores_descriptivos_grupo_item_id_fk FOREIGN KEY (grupo_item_id) REFERENCES public.grupos_item(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.contratos
    ADD CONSTRAINT contratos_proyecto_id_proyectos_id_fk FOREIGN KEY (proyecto_id) REFERENCES public.proyectos(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.conversaciones_asistente
    ADD CONSTRAINT conversaciones_asistente_usuario_id_usuarios_id_fk FOREIGN KEY (usuario_id) REFERENCES public.usuarios(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.cronograma_etapas
    ADD CONSTRAINT cronograma_etapas_cronograma_id_cronogramas_id_fk FOREIGN KEY (cronograma_id) REFERENCES public.cronogramas(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.cronogramas
    ADD CONSTRAINT cronogramas_proyecto_id_proyectos_id_fk FOREIGN KEY (proyecto_id) REFERENCES public.proyectos(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.cuentas_cobro_proveedor
    ADD CONSTRAINT cuentas_cobro_proveedor_obligacion_id_fk FOREIGN KEY (obligacion_id) REFERENCES public.obligaciones_pendientes(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.cuentas_cobro_proveedor
    ADD CONSTRAINT cuentas_cobro_proveedor_orden_compra_id_ordenes_compra_id_fk FOREIGN KEY (orden_compra_id) REFERENCES public.ordenes_compra(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.cuentas_cobro_proveedor
    ADD CONSTRAINT cuentas_cobro_proveedor_proveedor_id_proveedores_id_fk FOREIGN KEY (proveedor_id) REFERENCES public.proveedores(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.desfases_cronograma
    ADD CONSTRAINT desfases_cronograma_autorizado_por_personas_id_fk FOREIGN KEY (autorizado_por) REFERENCES public.personas(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.desfases_cronograma
    ADD CONSTRAINT desfases_cronograma_proyecto_id_proyectos_id_fk FOREIGN KEY (proyecto_id) REFERENCES public.proyectos(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.documentos_proyecto
    ADD CONSTRAINT documentos_proyecto_proyecto_id_proyectos_id_fk FOREIGN KEY (proyecto_id) REFERENCES public.proyectos(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.espacio_variante_acabados
    ADD CONSTRAINT espacio_variante_acabados_acabado_id_catalogo_acabados_id_fk FOREIGN KEY (acabado_id) REFERENCES public.catalogo_acabados(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.espacio_variante_acabados
    ADD CONSTRAINT espacio_variante_acabados_espacio_variante_id_espacio_variantes FOREIGN KEY (espacio_variante_id) REFERENCES public.espacio_variantes(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.espacio_variantes
    ADD CONSTRAINT espacio_variantes_plantilla_espacio_id_fk FOREIGN KEY (plantilla_espacio_id) REFERENCES public.plantillas_espacio(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.espacio_variantes
    ADD CONSTRAINT espacio_variantes_proyecto_id_proyectos_id_fk FOREIGN KEY (proyecto_id) REFERENCES public.proyectos(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.espacios_artefactos
    ADD CONSTRAINT espacios_artefactos_espacio_variante_id_espacio_variantes_id_fk FOREIGN KEY (espacio_variante_id) REFERENCES public.espacio_variantes(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.estimaciones
    ADD CONSTRAINT estimaciones_proyecto_id_proyectos_id_fk FOREIGN KEY (proyecto_id) REFERENCES public.proyectos(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.eventos
    ADD CONSTRAINT eventos_actor_id_usuarios_id_fk FOREIGN KEY (actor_id) REFERENCES public.usuarios(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.eventos
    ADD CONSTRAINT eventos_cliente_id_clientes_id_fk FOREIGN KEY (cliente_id) REFERENCES public.clientes(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.eventos
    ADD CONSTRAINT eventos_contrato_id_contratos_id_fk FOREIGN KEY (contrato_id) REFERENCES public.contratos(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.eventos_conversion_offline
    ADD CONSTRAINT eventos_conversion_offline_contrato_id_fkey FOREIGN KEY (contrato_id) REFERENCES public.contratos(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.eventos_conversion_offline
    ADD CONSTRAINT eventos_conversion_offline_lead_id_fkey FOREIGN KEY (lead_id) REFERENCES public.leads(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.eventos
    ADD CONSTRAINT eventos_evento_referencia_id_eventos_id_fk FOREIGN KEY (evento_referencia_id) REFERENCES public.eventos(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.eventos
    ADD CONSTRAINT eventos_lead_id_leads_id_fk FOREIGN KEY (lead_id) REFERENCES public.leads(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.eventos
    ADD CONSTRAINT eventos_proyecto_id_proyectos_id_fk FOREIGN KEY (proyecto_id) REFERENCES public.proyectos(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.grupos_item
    ADD CONSTRAINT grupos_item_espacio_variante_id_espacio_variantes_id_fk FOREIGN KEY (espacio_variante_id) REFERENCES public.espacio_variantes(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.grupos_item
    ADD CONSTRAINT grupos_item_padre_id_grupos_item_id_fk FOREIGN KEY (padre_id) REFERENCES public.grupos_item(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.grupos_item
    ADD CONSTRAINT grupos_item_producto_catalogo_id_productos_catalogo_id_fk FOREIGN KEY (producto_catalogo_id) REFERENCES public.productos_catalogo(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.herramientas
    ADD CONSTRAINT herramientas_orden_compra_reposicion_id_ordenes_compra_id_fk FOREIGN KEY (orden_compra_reposicion_id) REFERENCES public.ordenes_compra(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.herramientas
    ADD CONSTRAINT herramientas_proveedor_id_proveedores_id_fk FOREIGN KEY (proveedor_id) REFERENCES public.proveedores(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.hitos_pago
    ADD CONSTRAINT hitos_pago_contrato_id_contratos_id_fk FOREIGN KEY (contrato_id) REFERENCES public.contratos(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.imagenes_portfolio
    ADD CONSTRAINT imagenes_portfolio_portfolio_id_portfolio_publico_id_fk FOREIGN KEY (portfolio_id) REFERENCES public.portfolio_publico(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.instalaciones
    ADD CONSTRAINT instalaciones_adelantada_por_checks_produccion_id_fk FOREIGN KEY (adelantada_por) REFERENCES public.checks_produccion(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.instalaciones
    ADD CONSTRAINT instalaciones_proyecto_id_proyectos_id_fk FOREIGN KEY (proyecto_id) REFERENCES public.proyectos(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.items_orden_compra
    ADD CONSTRAINT items_orden_compra_orden_compra_id_ordenes_compra_id_fk FOREIGN KEY (orden_compra_id) REFERENCES public.ordenes_compra(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.items_orden_compra
    ADD CONSTRAINT items_orden_compra_producto_catalogo_id_fk FOREIGN KEY (producto_catalogo_id) REFERENCES public.productos_catalogo(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.items_variante
    ADD CONSTRAINT items_variante_catalogo_id_productos_catalogo_id_fk FOREIGN KEY (catalogo_id) REFERENCES public.productos_catalogo(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.items_variante
    ADD CONSTRAINT items_variante_grupo_item_id_grupos_item_id_fk FOREIGN KEY (grupo_item_id) REFERENCES public.grupos_item(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.items_variante
    ADD CONSTRAINT items_variante_variante_id_espacio_variantes_id_fk FOREIGN KEY (variante_id) REFERENCES public.espacio_variantes(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.leads
    ADD CONSTRAINT leads_cliente_id_clientes_id_fk FOREIGN KEY (cliente_id) REFERENCES public.clientes(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.leads
    ADD CONSTRAINT leads_proyecto_id_proyectos_id_fk FOREIGN KEY (proyecto_id) REFERENCES public.proyectos(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.llamadas_herramienta_asistente
    ADD CONSTRAINT llamadas_herramienta_asistente_proveedor_clave_id_proveedores_a FOREIGN KEY (proveedor_clave_id) REFERENCES public.proveedores_asistente(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.llamadas_herramienta_asistente
    ADD CONSTRAINT llamadas_herramienta_asistente_usuario_id_usuarios_id_fk FOREIGN KEY (usuario_id) REFERENCES public.usuarios(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.mensajes_asistente
    ADD CONSTRAINT mensajes_asistente_conversacion_id_conversaciones_asistente_id_ FOREIGN KEY (conversacion_id) REFERENCES public.conversaciones_asistente(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.modulos_artefactos
    ADD CONSTRAINT modulos_artefactos_modulo_id_modulos_id_fk FOREIGN KEY (modulo_id) REFERENCES public.modulos(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.modulos
    ADD CONSTRAINT modulos_espacio_variante_id_espacio_variantes_id_fk FOREIGN KEY (espacio_variante_id) REFERENCES public.espacio_variantes(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.modulos
    ADD CONSTRAINT modulos_padre_id_modulos_id_fk FOREIGN KEY (padre_id) REFERENCES public.modulos(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.modulos
    ADD CONSTRAINT modulos_proyecto_id_proyectos_id_fk FOREIGN KEY (proyecto_id) REFERENCES public.proyectos(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.movimientos_financieros
    ADD CONSTRAINT movimientos_financieros_contrato_id_contratos_id_fk FOREIGN KEY (contrato_id) REFERENCES public.contratos(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.movimientos_financieros
    ADD CONSTRAINT movimientos_financieros_cuenta_destino_id_cuentas_financieras_i FOREIGN KEY (cuenta_destino_id) REFERENCES public.cuentas_financieras(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.movimientos_financieros
    ADD CONSTRAINT movimientos_financieros_cuenta_origen_id_cuentas_financieras_id FOREIGN KEY (cuenta_origen_id) REFERENCES public.cuentas_financieras(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.movimientos_financieros
    ADD CONSTRAINT movimientos_financieros_obligacion_id_obligaciones_pendientes_i FOREIGN KEY (obligacion_id) REFERENCES public.obligaciones_pendientes(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.movimientos_financieros
    ADD CONSTRAINT movimientos_financieros_orden_compra_id_ordenes_compra_id_fk FOREIGN KEY (orden_compra_id) REFERENCES public.ordenes_compra(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.movimientos_financieros
    ADD CONSTRAINT movimientos_financieros_proveedor_id_fk FOREIGN KEY (proveedor_id) REFERENCES public.proveedores(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.movimientos_financieros
    ADD CONSTRAINT movimientos_financieros_proyecto_id_proyectos_id_fk FOREIGN KEY (proyecto_id) REFERENCES public.proyectos(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.notas_reunion
    ADD CONSTRAINT notas_reunion_espacio_variante_id_espacio_variantes_id_fk FOREIGN KEY (espacio_variante_id) REFERENCES public.espacio_variantes(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.notas_reunion
    ADD CONSTRAINT notas_reunion_proyecto_id_proyectos_id_fk FOREIGN KEY (proyecto_id) REFERENCES public.proyectos(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.novedades_criticas
    ADD CONSTRAINT novedades_criticas_escalado_a_personas_id_fk FOREIGN KEY (escalado_a) REFERENCES public.personas(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.novedades_criticas
    ADD CONSTRAINT novedades_criticas_proyecto_id_proyectos_id_fk FOREIGN KEY (proyecto_id) REFERENCES public.proyectos(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.obligaciones_pendientes
    ADD CONSTRAINT obligaciones_pendientes_cliente_id_clientes_id_fk FOREIGN KEY (cliente_id) REFERENCES public.clientes(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.obligaciones_pendientes
    ADD CONSTRAINT obligaciones_pendientes_contrato_id_contratos_id_fk FOREIGN KEY (contrato_id) REFERENCES public.contratos(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.obligaciones_pendientes
    ADD CONSTRAINT obligaciones_pendientes_hito_id_hitos_pago_id_fk FOREIGN KEY (hito_id) REFERENCES public.hitos_pago(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.obligaciones_pendientes
    ADD CONSTRAINT obligaciones_pendientes_orden_compra_id_ordenes_compra_id_fk FOREIGN KEY (orden_compra_id) REFERENCES public.ordenes_compra(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.obligaciones_pendientes
    ADD CONSTRAINT obligaciones_pendientes_persona_id_personas_id_fk FOREIGN KEY (persona_id) REFERENCES public.personas(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.obligaciones_pendientes
    ADD CONSTRAINT obligaciones_pendientes_proveedor_id_proveedores_id_fk FOREIGN KEY (proveedor_id) REFERENCES public.proveedores(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.obligaciones_pendientes
    ADD CONSTRAINT obligaciones_pendientes_proyecto_id_proyectos_id_fk FOREIGN KEY (proyecto_id) REFERENCES public.proyectos(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.ordenes_compra
    ADD CONSTRAINT ordenes_compra_proveedor_id_proveedores_id_fk FOREIGN KEY (proveedor_id) REFERENCES public.proveedores(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.ordenes_compra
    ADD CONSTRAINT ordenes_compra_proyecto_id_proyectos_id_fk FOREIGN KEY (proyecto_id) REFERENCES public.proyectos(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.ordenes_trabajo
    ADD CONSTRAINT ordenes_trabajo_pedido_web_id_pedidos_web_id_fk FOREIGN KEY (pedido_web_id) REFERENCES public.pedidos_web(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.ordenes_trabajo
    ADD CONSTRAINT ordenes_trabajo_proyecto_id_proyectos_id_fk FOREIGN KEY (proyecto_id) REFERENCES public.proyectos(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.parametros_historial
    ADD CONSTRAINT parametros_historial_actor_id_usuarios_id_fk FOREIGN KEY (actor_id) REFERENCES public.usuarios(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.parametros_historial
    ADD CONSTRAINT parametros_historial_parametro_id_parametros_id_fk FOREIGN KEY (parametro_id) REFERENCES public.parametros(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.pedidos_web
    ADD CONSTRAINT pedidos_web_cliente_id_clientes_id_fk FOREIGN KEY (cliente_id) REFERENCES public.clientes(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.pedidos_web
    ADD CONSTRAINT pedidos_web_proyecto_id_proyectos_id_fk FOREIGN KEY (proyecto_id) REFERENCES public.proyectos(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.personas_roles
    ADD CONSTRAINT personas_roles_persona_id_personas_id_fk FOREIGN KEY (persona_id) REFERENCES public.personas(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.plantilla_grupos
    ADD CONSTRAINT plantilla_grupos_padre_id_fkey FOREIGN KEY (padre_id) REFERENCES public.plantilla_grupos(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.plantilla_grupos
    ADD CONSTRAINT plantilla_grupos_plantilla_espacio_id_fkey FOREIGN KEY (plantilla_espacio_id) REFERENCES public.plantillas_espacio(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.plantilla_items
    ADD CONSTRAINT plantilla_items_plantilla_espacio_id_fkey FOREIGN KEY (plantilla_espacio_id) REFERENCES public.plantillas_espacio(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.plantilla_items
    ADD CONSTRAINT plantilla_items_plantilla_grupo_id_fkey FOREIGN KEY (plantilla_grupo_id) REFERENCES public.plantilla_grupos(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.portafolio
    ADD CONSTRAINT portafolio_espacio_variante_id_espacio_variantes_id_fk FOREIGN KEY (espacio_variante_id) REFERENCES public.espacio_variantes(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.portafolio
    ADD CONSTRAINT portafolio_proyecto_id_proyectos_id_fk FOREIGN KEY (proyecto_id) REFERENCES public.proyectos(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.portfolio_publico
    ADD CONSTRAINT portfolio_publico_proyecto_id_proyectos_id_fk FOREIGN KEY (proyecto_id) REFERENCES public.proyectos(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.productos_tienda_componentes
    ADD CONSTRAINT prod_tienda_componentes_catalogo_id_fk FOREIGN KEY (catalogo_id) REFERENCES public.productos_catalogo(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.productos_tienda_componentes
    ADD CONSTRAINT prod_tienda_componentes_producto_tienda_id_fk FOREIGN KEY (producto_tienda_id) REFERENCES public.productos_tienda(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.productos_catalogo
    ADD CONSTRAINT productos_catalogo_proveedor_id_proveedores_id_fk FOREIGN KEY (proveedor_id) REFERENCES public.proveedores(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.productos_catalogo
    ADD CONSTRAINT productos_catalogo_proyecto_origen_id_proyectos_id_fk FOREIGN KEY (proyecto_origen_id) REFERENCES public.proyectos(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.productos_tienda
    ADD CONSTRAINT productos_tienda_catalogo_id_productos_catalogo_id_fk FOREIGN KEY (catalogo_id) REFERENCES public.productos_catalogo(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.propuestas_asistente
    ADD CONSTRAINT propuestas_asistente_conversacion_id_conversaciones_asistente_i FOREIGN KEY (conversacion_id) REFERENCES public.conversaciones_asistente(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.propuestas_asistente
    ADD CONSTRAINT propuestas_asistente_usuario_id_usuarios_id_fk FOREIGN KEY (usuario_id) REFERENCES public.usuarios(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.propuestas_versiones
    ADD CONSTRAINT propuestas_versiones_proyecto_id_proyectos_id_fk FOREIGN KEY (proyecto_id) REFERENCES public.proyectos(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.propuestas_versiones
    ADD CONSTRAINT propuestas_versiones_publicada_por_id_usuarios_id_fk FOREIGN KEY (publicada_por_id) REFERENCES public.usuarios(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.proveedor_cuentas_bancarias
    ADD CONSTRAINT proveedor_cuentas_bancarias_banco_id_fkey FOREIGN KEY (banco_id) REFERENCES public.bancos(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.proveedor_cuentas_bancarias
    ADD CONSTRAINT proveedor_cuentas_bancarias_proveedor_id_fkey FOREIGN KEY (proveedor_id) REFERENCES public.proveedores(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.proyectos
    ADD CONSTRAINT proyectos_cliente_id_clientes_id_fk FOREIGN KEY (cliente_id) REFERENCES public.clientes(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.proyectos
    ADD CONSTRAINT proyectos_comercial_id_personas_id_fk FOREIGN KEY (comercial_id) REFERENCES public.personas(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.proyectos
    ADD CONSTRAINT proyectos_comercial_vendedor_id_personas_id_fk FOREIGN KEY (comercial_vendedor_id) REFERENCES public.personas(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.proyectos_estados_historial
    ADD CONSTRAINT proyectos_estados_historial_cambiado_por_fk FOREIGN KEY (cambiado_por) REFERENCES public.personas(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.proyectos_estados_historial
    ADD CONSTRAINT proyectos_estados_historial_cambiado_por_personas_id_fk FOREIGN KEY (cambiado_por) REFERENCES public.personas(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.proyectos_estados_historial
    ADD CONSTRAINT proyectos_estados_historial_proyecto_id_fk FOREIGN KEY (proyecto_id) REFERENCES public.proyectos(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.proyectos_estados_historial
    ADD CONSTRAINT proyectos_estados_historial_proyecto_id_proyectos_id_fk FOREIGN KEY (proyecto_id) REFERENCES public.proyectos(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.proyectos
    ADD CONSTRAINT proyectos_verificador_id_personas_id_fk FOREIGN KEY (verificador_id) REFERENCES public.personas(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.recepciones_material
    ADD CONSTRAINT recepciones_material_orden_compra_id_ordenes_compra_id_fk FOREIGN KEY (orden_compra_id) REFERENCES public.ordenes_compra(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.recepciones_material
    ADD CONSTRAINT recepciones_material_proyecto_id_proyectos_id_fk FOREIGN KEY (proyecto_id) REFERENCES public.proyectos(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.registros_gate_caja
    ADD CONSTRAINT registros_gate_caja_orden_compra_id_ordenes_compra_id_fk FOREIGN KEY (orden_compra_id) REFERENCES public.ordenes_compra(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.reprocesos
    ADD CONSTRAINT reprocesos_modulo_id_modulos_id_fk FOREIGN KEY (modulo_id) REFERENCES public.modulos(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.reprocesos
    ADD CONSTRAINT reprocesos_proyecto_id_proyectos_id_fk FOREIGN KEY (proyecto_id) REFERENCES public.proyectos(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.retomas
    ADD CONSTRAINT retomas_proyecto_id_proyectos_id_fk FOREIGN KEY (proyecto_id) REFERENCES public.proyectos(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.schemas_proyecto
    ADD CONSTRAINT schemas_proyecto_proyecto_id_proyectos_id_fk FOREIGN KEY (proyecto_id) REFERENCES public.proyectos(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.tareas_produccion
    ADD CONSTRAINT tareas_produccion_operario_id_usuarios_id_fk FOREIGN KEY (operario_id) REFERENCES public.usuarios(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.tareas_produccion
    ADD CONSTRAINT tareas_produccion_orden_id_ordenes_trabajo_id_fk FOREIGN KEY (orden_id) REFERENCES public.ordenes_trabajo(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.testimonios
    ADD CONSTRAINT testimonios_cliente_id_clientes_id_fk FOREIGN KEY (cliente_id) REFERENCES public.clientes(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.testimonios
    ADD CONSTRAINT testimonios_proyecto_id_proyectos_id_fk FOREIGN KEY (proyecto_id) REFERENCES public.proyectos(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.tokens_mcp
    ADD CONSTRAINT tokens_mcp_usuario_id_usuarios_id_fk FOREIGN KEY (usuario_id) REFERENCES public.usuarios(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.usuarios
    ADD CONSTRAINT usuarios_cliente_id_clientes_id_fk FOREIGN KEY (cliente_id) REFERENCES public.clientes(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.usuarios
    ADD CONSTRAINT usuarios_persona_id_personas_id_fk FOREIGN KEY (persona_id) REFERENCES public.personas(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.verificaciones
    ADD CONSTRAINT verificaciones_proyecto_id_proyectos_id_fk FOREIGN KEY (proyecto_id) REFERENCES public.proyectos(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;

DO $bl$
BEGIN
ALTER TABLE ONLY public.verificaciones
    ADD CONSTRAINT verificaciones_verificador_id_personas_id_fk FOREIGN KEY (verificador_id) REFERENCES public.personas(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL;
END $bl$;
