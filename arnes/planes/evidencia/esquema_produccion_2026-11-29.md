# Esquema real de producción — captura 2026-11-29 (solo lectura)

Fuente: `information_schema` del schema `public`, dentro de una transacción `READ ONLY`. Host de la base: `ep-muddy-cherry-at5j2mz7-pooler.c-9.us-east-1.aws.neon.tech` (variable `DATABASE_URL_V3_PREVIEW` = producción). Script de captura: fuera del repo (`/tmp/f0/capturar_esquema.cjs`).

Tablas base en schema public: 89
Total columnas: 898

| tabla | nº columnas |
|---|---|
| __drizzle_migrations | 3 |
| acabados_muestras | 4 |
| actas_entrega | 9 |
| adjuntos_asistente | 7 |
| agnostic_records | 6 |
| atributos_tecnicos | 9 |
| audit_logs | 12 |
| bancos | 5 |
| bitacora_articulos | 13 |
| bom_material | 8 |
| cambios_contrato | 6 |
| casos_garantia | 13 |
| catalogo_acabados | 9 |
| catalogo_espacios_arquitectonicos | 10 |
| catalogo_producto_acabados | 4 |
| categorias | 5 |
| checks_produccion | 12 |
| citaciones_calidad | 6 |
| citas_garantia | 7 |
| clientes | 9 |
| comunicaciones_progreso | 6 |
| configuracion_asistente | 5 |
| contenedores_artefactos | 13 |
| contenedores_descriptivos | 9 |
| contratos | 26 |
| conversaciones_asistente | 4 |
| cronograma_etapas | 7 |
| cronogramas | 8 |
| cuentas_cobro_proveedor | 12 |
| cuentas_financieras | 6 |
| desfases_cronograma | 11 |
| documentos_proyecto | 7 |
| espacio_variante_acabados | 6 |
| espacio_variantes | 18 |
| espacios_artefactos | 15 |
| estimaciones | 7 |
| eventos | 16 |
| eventos_conversion_offline | 12 |
| grupos_item | 12 |
| herramientas | 8 |
| hitos_pago | 7 |
| imagenes_portfolio | 5 |
| instalaciones | 8 |
| items_orden_compra | 7 |
| items_variante | 26 |
| leads | 22 |
| llamadas_herramienta_asistente | 14 |
| mensajes_asistente | 5 |
| modulos | 11 |
| modulos_artefactos | 6 |
| movimientos_financieros | 18 |
| notas_reunion | 7 |
| novedades_criticas | 9 |
| obligaciones_pendientes | 22 |
| ordenes_compra | 12 |
| ordenes_trabajo | 9 |
| parametros | 11 |
| parametros_historial | 14 |
| pedidos_web | 6 |
| personas | 14 |
| personas_roles | 5 |
| plantilla_grupos | 10 |
| plantilla_items | 12 |
| plantillas_espacio | 12 |
| portafolio | 18 |
| portfolio_publico | 8 |
| procedencia | 8 |
| productos_catalogo | 20 |
| productos_tienda | 11 |
| productos_tienda_componentes | 6 |
| propuestas_asistente | 10 |
| propuestas_versiones | 7 |
| proveedor_cuentas_bancarias | 16 |
| proveedores | 18 |
| proveedores_asistente | 10 |
| proyectos | 23 |
| proyectos_estados_historial | 7 |
| recepciones_material | 9 |
| registros_gate_caja | 9 |
| renders_conceptuales | 7 |
| reprocesos | 9 |
| retomas | 7 |
| roles | 4 |
| schemas_proyecto | 6 |
| tareas_produccion | 6 |
| testimonios | 16 |
| tokens_mcp | 7 |
| usuarios | 13 |
| verificaciones | 6 |

## Columnas (nombre · tipo · nulable)

### __drizzle_migrations (3)
- id · integer · NOT NULL
- hash · text · NOT NULL
- created_at · bigint · NULL

### acabados_muestras (4)
- id · uuid · NOT NULL
- acabado_id · uuid · NOT NULL
- imagen_muestra_url · text · NULL
- disponible_web · boolean · NOT NULL

### actas_entrega (9)
- id · uuid · NOT NULL
- proyecto_id · uuid · NOT NULL
- pdf_url · text · NULL
- estado · estado_acta_entrega · NOT NULL
- holgura_operativa_dias · integer · NOT NULL
- fotos · jsonb · NULL
- observaciones · text · NULL
- created_at · timestamp without time zone · NOT NULL
- updated_at · timestamp without time zone · NOT NULL

### adjuntos_asistente (7)
- id · uuid · NOT NULL
- mensaje_id · uuid · NOT NULL
- r2_clave · text · NOT NULL
- nombre · text · NOT NULL
- tipo_mime · text · NOT NULL
- tamano_bytes · integer · NOT NULL
- creado_en · timestamp without time zone · NOT NULL

### agnostic_records (6)
- id · text · NOT NULL
- namespace · text · NOT NULL
- context · text · NULL
- data · jsonb · NOT NULL
- created_at · timestamp with time zone · NULL
- updated_at · timestamp with time zone · NULL

### atributos_tecnicos (9)
- id · uuid · NOT NULL
- tipo_espacio · text · NOT NULL
- titulo · text · NOT NULL
- cuerpo · text · NOT NULL
- badge · text · NULL
- imagen_url · text · NULL
- visible · boolean · NOT NULL
- orden · integer · NOT NULL
- created_at · timestamp without time zone · NOT NULL

### audit_logs (12)
- id · uuid · NOT NULL
- timestamp · timestamp without time zone · NOT NULL
- actor_id · uuid · NULL
- actor_rol · text · NULL
- accion · text · NOT NULL
- entidad_tipo · text · NULL
- entidad_id · uuid · NULL
- cambios_json · jsonb · NULL
- gate_evaluado · text · NULL
- decision · text · NULL
- ip_origen · text · NULL
- razon_texto · text · NULL

### bancos (5)
- id · uuid · NOT NULL
- nombre · text · NOT NULL
- codigo · text · NULL
- activo · boolean · NOT NULL
- created_at · timestamp without time zone · NOT NULL

### bitacora_articulos (13)
- id · uuid · NOT NULL
- slug · text · NOT NULL
- titulo · text · NOT NULL
- extracto · text · NOT NULL
- contenido_largo · text · NOT NULL
- categoria · bitacora_categoria · NOT NULL
- imagen_portada · text · NULL
- fecha_publicacion · text · NOT NULL
- autor_id · uuid · NULL
- proyecto_relacionado_id · uuid · NULL
- publicado · boolean · NOT NULL
- created_at · timestamp without time zone · NOT NULL
- updated_at · timestamp without time zone · NOT NULL

### bom_material (8)
- id · uuid · NOT NULL
- schema_id · uuid · NOT NULL
- producto_id · uuid · NULL
- cantidad · numeric · NOT NULL
- unidad · text · NOT NULL
- origen · origen_bom · NOT NULL
- homologable · boolean · NOT NULL
- item_variante_id · uuid · NULL

### cambios_contrato (6)
- id · uuid · NOT NULL
- proyecto_id · uuid · NOT NULL
- tipo_cambio · tipo_cambio_contrato · NOT NULL
- descripcion · text · NOT NULL
- dispara_desfase · boolean · NOT NULL
- created_at · timestamp without time zone · NOT NULL

### casos_garantia (13)
- id · uuid · NOT NULL
- proyecto_id · uuid · NOT NULL
- modulo_id · uuid · NULL
- cliente_id · uuid · NULL
- descripcion · text · NOT NULL
- fotos · jsonb · NULL
- estado · estado_caso_garantia · NOT NULL
- dentro_garantia_contractual · boolean · NOT NULL
- fecha_reporte · text · NOT NULL
- diagnostico · text · NULL
- solucion_aplicada · text · NULL
- created_at · timestamp without time zone · NOT NULL
- updated_at · timestamp without time zone · NOT NULL

### catalogo_acabados (9)
- id · uuid · NOT NULL
- nombre · text · NOT NULL
- familia · text · NULL
- color · text · NULL
- color_hex · text · NULL
- textura · text · NULL
- precio_diferencial · numeric · NULL
- imagen_textura_url · text · NULL
- marca · text · NULL

### catalogo_espacios_arquitectonicos (10)
- id · uuid · NOT NULL
- codigo · text · NOT NULL
- nombre · text · NOT NULL
- descripcion · text · NULL
- unidad_base · text · NULL
- rango_minimo · numeric · NULL
- rango_maximo · numeric · NULL
- ejemplo_tamanio · text · NULL
- modulos_tipicos_json · jsonb · NULL
- created_at · timestamp without time zone · NOT NULL

### catalogo_producto_acabados (4)
- id · uuid · NOT NULL
- producto_catalogo_id · uuid · NOT NULL
- acabado_id · uuid · NOT NULL
- es_default · boolean · NOT NULL

### categorias (5)
- id · uuid · NOT NULL
- nombre · text · NOT NULL
- tipo · text · NOT NULL
- padre_id · uuid · NULL
- activo · boolean · NOT NULL

### checks_produccion (12)
- id · uuid · NOT NULL
- proyecto_id · uuid · NOT NULL
- fecha_check · text · NOT NULL
- ratio_insumos · numeric · NOT NULL
- ratio_pagos · numeric · NOT NULL
- ratio_produccion · numeric · NOT NULL
- desenlace_sugerido · desenlace_check · NOT NULL
- desenlace_final · desenlace_check · NULL
- override_justificacion · text · NULL
- comisiones_reducidas_pct · numeric · NULL
- verificador_id · uuid · NULL
- created_at · timestamp without time zone · NOT NULL

### citaciones_calidad (6)
- id · uuid · NOT NULL
- proyecto_id · uuid · NOT NULL
- modulos_ids · jsonb · NOT NULL
- estado · text · NOT NULL
- fecha · text · NOT NULL
- created_at · timestamp without time zone · NOT NULL

### citas_garantia (7)
- id · uuid · NOT NULL
- caso_id · uuid · NOT NULL
- proyecto_id · uuid · NOT NULL
- fecha · text · NOT NULL
- diagnosticado_por · uuid · NULL
- resultado · text · NULL
- created_at · timestamp without time zone · NOT NULL

### clientes (9)
- id · uuid · NOT NULL
- nombre · text · NOT NULL
- documento · text · NULL
- telefono · text · NULL
- email · text · NULL
- domicilio · text · NULL
- origen · text · NULL
- created_at · timestamp without time zone · NOT NULL
- updated_at · timestamp without time zone · NOT NULL

### comunicaciones_progreso (6)
- id · uuid · NOT NULL
- proyecto_id · uuid · NOT NULL
- tipo · text · NOT NULL
- contenido · text · NOT NULL
- visible_al_cliente · boolean · NOT NULL
- created_at · timestamp without time zone · NOT NULL

### configuracion_asistente (5)
- id · uuid · NOT NULL
- clave · text · NOT NULL
- valor · jsonb · NOT NULL
- actualizada_por · uuid · NULL
- actualizada_en · timestamp without time zone · NOT NULL

### contenedores_artefactos (13)
- id · uuid · NOT NULL
- contenedor_descriptivo_id · uuid · NOT NULL
- categoria · text · NOT NULL
- dimensiones_mm · text · NULL
- tipo_specifique · text · NULL
- ubicacion · text · NULL
- foto_urls · ARRAY · NOT NULL
- archivos_urls · ARRAY · NOT NULL
- requiere_verificacion · boolean · NOT NULL
- validado_por · uuid · NULL
- validado_en · timestamp without time zone · NULL
- created_at · timestamp without time zone · NOT NULL
- updated_at · timestamp without time zone · NOT NULL

### contenedores_descriptivos (9)
- id · uuid · NOT NULL
- espacio_variante_id · uuid · NULL
- grupo_item_id · uuid · NULL
- descripcion · text · NULL
- fotosEspacio · jsonb · NOT NULL
- fotosDisenio · jsonb · NOT NULL
- fotosReferencia · jsonb · NOT NULL
- created_at · timestamp without time zone · NOT NULL
- updated_at · timestamp without time zone · NOT NULL

### contratos (26)
- id · uuid · NOT NULL
- proyecto_id · uuid · NOT NULL
- codigo_contrato · text · NOT NULL
- fecha_contrato · text · NULL
- contratante_domicilio · text · NULL
- plazo_ejecucion_texto · text · NULL
- holgura_dias · integer · NULL
- garantia_anios · integer · NULL
- objeto_items · text · NULL
- especificaciones_estructura · text · NULL
- especificaciones_herrajes · text · NULL
- especificaciones_mesones · text · NULL
- especificaciones_desmonte · text · NULL
- valor_total · numeric · NOT NULL
- estado · estado_contrato · NOT NULL
- email_asunto · text · NULL
- email_cuerpo · text · NULL
- created_at · timestamp without time zone · NOT NULL
- updated_at · timestamp without time zone · NOT NULL
- plazo_semanas · integer · NULL
- alcance_suministros · text · NULL
- anexo_propuesta_identificacion · text · NULL
- aplica_clausula_penalidad · boolean · NOT NULL
- fecha_entrega_maxima · text · NULL
- aplica_penalidad_definitiva · boolean · NOT NULL
- incluye_iva · boolean · NOT NULL

### conversaciones_asistente (4)
- id · uuid · NOT NULL
- usuario_id · uuid · NOT NULL
- creada_en · timestamp without time zone · NOT NULL
- actualizada_en · timestamp without time zone · NOT NULL

### cronograma_etapas (7)
- id · uuid · NOT NULL
- cronograma_id · uuid · NOT NULL
- linea · linea_cronograma · NOT NULL
- etapa · etapa_cronograma · NOT NULL
- fecha_ideal · text · NOT NULL
- fecha_real · text · NOT NULL
- estado · text · NOT NULL

### cronogramas (8)
- id · uuid · NOT NULL
- proyecto_id · uuid · NOT NULL
- base_semanas · integer · NOT NULL
- holgura_maxima_dias · integer · NOT NULL
- promesa_semanas · integer · NOT NULL
- fecha_fijacion · text · NOT NULL
- created_at · timestamp without time zone · NOT NULL
- updated_at · timestamp without time zone · NOT NULL

### cuentas_cobro_proveedor (12)
- id · uuid · NOT NULL
- proveedor_id · uuid · NOT NULL
- orden_compra_id · uuid · NULL
- obligacion_id · uuid · NULL
- concepto · text · NOT NULL
- valor · numeric · NOT NULL
- estado · estado_cuenta_cobro · NOT NULL
- firma_digital · text · NOT NULL
- url_documento · text · NULL
- fecha_emision · text · NOT NULL
- fecha_vencimiento · text · NULL
- created_at · timestamp without time zone · NOT NULL

### cuentas_financieras (6)
- id · uuid · NOT NULL
- nombre · text · NOT NULL
- tipo · text · NULL
- saldo_inicial · numeric · NOT NULL
- saldo_actual · numeric · NOT NULL
- created_at · timestamp without time zone · NOT NULL

### desfases_cronograma (11)
- id · uuid · NOT NULL
- proyecto_id · uuid · NOT NULL
- dias_desfase · integer · NOT NULL
- causa · causa_desfase · NOT NULL
- composicion_causal · jsonb · NOT NULL
- motivo · text · NOT NULL
- aplicado · boolean · NOT NULL
- decision_manual · text · NULL
- autorizado_por · uuid · NULL
- resultado_recalculo · text · NULL
- created_at · timestamp without time zone · NOT NULL

### documentos_proyecto (7)
- id · uuid · NOT NULL
- proyecto_id · uuid · NOT NULL
- etapa · macro_fase_proyecto · NOT NULL
- alojador · alojador_documento · NOT NULL
- url · text · NOT NULL
- nombre · text · NOT NULL
- created_at · timestamp without time zone · NOT NULL

### espacio_variante_acabados (6)
- id · uuid · NOT NULL
- espacio_variante_id · uuid · NOT NULL
- acabado_id · uuid · NOT NULL
- descripcion_uso · text · NOT NULL
- orden · integer · NOT NULL
- created_at · timestamp without time zone · NOT NULL

### espacio_variantes (18)
- id · uuid · NOT NULL
- proyecto_id · uuid · NOT NULL
- nombre_espacio · text · NOT NULL
- nombre_variante · text · NULL
- descripcion · text · NULL
- activa · boolean · NOT NULL
- visible_en_propuesta_publica · boolean · NOT NULL
- orden · integer · NULL
- jornadas_desarrollo_tecnico · numeric · NULL
- jornadas_ensamblaje_taller · numeric · NULL
- jornadas_instalacion_obra · numeric · NULL
- fotosEspacio · jsonb · NULL
- fotosDisenio · jsonb · NULL
- fotosReferencia · jsonb · NULL
- created_at · timestamp without time zone · NOT NULL
- updated_at · timestamp without time zone · NOT NULL
- tipo_espacio · text · NULL
- plantilla_espacio_id · uuid · NULL

### espacios_artefactos (15)
- id · uuid · NOT NULL
- espacio_variante_id · uuid · NOT NULL
- categoria · text · NOT NULL
- dimensiones_mm · text · NULL
- tipo_specifique · text · NULL
- ubicacion · text · NULL
- foto_url · text · NULL
- requiere_verificacion · boolean · NOT NULL
- validado_por · uuid · NULL
- validado_en · timestamp without time zone · NULL
- created_at · timestamp without time zone · NOT NULL
- updated_at · timestamp without time zone · NOT NULL
- descripcion · text · NULL
- foto_urls · ARRAY · NOT NULL
- archivos_urls · ARRAY · NOT NULL

### estimaciones (7)
- id · uuid · NOT NULL
- proyecto_id · uuid · NOT NULL
- valor · numeric · NOT NULL
- cantidad_modulos · integer · NOT NULL
- duracion_estimada · text · NOT NULL
- factor_crecimiento · numeric · NOT NULL
- created_at · timestamp without time zone · NOT NULL

### eventos (16)
- id · uuid · NOT NULL
- ocurrencia_id · text · NULL
- tipo_evento · text · NOT NULL
- entidad · text · NOT NULL
- entidad_id · uuid · NOT NULL
- estado_antes · text · NULL
- estado_despues · text · NULL
- actor_id · uuid · NULL
- actor_rol · text · NULL
- evento_referencia_id · uuid · NULL
- lead_id · uuid · NULL
- cliente_id · uuid · NULL
- proyecto_id · uuid · NULL
- contrato_id · uuid · NULL
- payload · jsonb · NULL
- created_at · timestamp without time zone · NOT NULL

### eventos_conversion_offline (12)
- id · uuid · NOT NULL
- lead_id · uuid · NOT NULL
- contrato_id · uuid · NULL
- nombre_evento_google · text · NOT NULL
- valor_conversion · numeric · NOT NULL
- gclid_usado · text · NULL
- hashed_phone_usado · text · NULL
- estado_envio · estado_envio_google · NOT NULL
- respuesta_google_api · jsonb · NULL
- reintentos · integer · NULL
- created_at · timestamp without time zone · NOT NULL
- enviado_en · timestamp without time zone · NULL

### grupos_item (12)
- id · uuid · NOT NULL
- espacio_variante_id · uuid · NOT NULL
- nombre · text · NOT NULL
- padre_id · uuid · NULL
- orden · integer · NOT NULL
- created_at · timestamp without time zone · NOT NULL
- jornadas_desarrollo_tecnico · numeric · NOT NULL
- jornadas_ensamblaje_taller · numeric · NOT NULL
- jornadas_instalacion_obra · numeric · NOT NULL
- estado · text · NOT NULL
- producto_catalogo_id · uuid · NULL
- updated_at · timestamp without time zone · NOT NULL

### herramientas (8)
- id · uuid · NOT NULL
- nombre · text · NOT NULL
- estado_operativo · estado_operativo_herramienta · NOT NULL
- valor · numeric · NOT NULL
- foto_url · text · NULL
- proveedor_id · uuid · NULL
- orden_compra_reposicion_id · uuid · NULL
- created_at · timestamp without time zone · NOT NULL

### hitos_pago (7)
- id · uuid · NOT NULL
- contrato_id · uuid · NOT NULL
- orden · integer · NOT NULL
- tipo · tipo_hito_pago · NOT NULL
- monto_o_porcentaje · numeric · NOT NULL
- razon · text · NULL
- fecha_limite · text · NULL

### imagenes_portfolio (5)
- id · uuid · NOT NULL
- portfolio_id · uuid · NOT NULL
- imagen_url · text · NOT NULL
- descripcion · text · NULL
- orden · integer · NULL

### instalaciones (8)
- id · uuid · NOT NULL
- proyecto_id · uuid · NOT NULL
- rango_fecha_inicio · text · NOT NULL
- rango_fecha_fin · text · NOT NULL
- estado · estado_instalacion · NOT NULL
- adelantada_por · uuid · NULL
- created_at · timestamp without time zone · NOT NULL
- updated_at · timestamp without time zone · NOT NULL

### items_orden_compra (7)
- id · uuid · NOT NULL
- orden_compra_id · uuid · NOT NULL
- producto_catalogo_id · uuid · NULL
- especificacion · text · NULL
- cantidad_esperada · integer · NOT NULL
- recibido_cantidad · integer · NOT NULL
- sin_defectos · boolean · NOT NULL

### items_variante (26)
- id · uuid · NOT NULL
- variante_id · uuid · NOT NULL
- catalogo_id · uuid · NULL
- nombre_personalizado · text · NULL
- cantidad · numeric · NOT NULL
- precio_unitario · numeric · NOT NULL
- total_linea · numeric · NULL
- anulado · boolean · NOT NULL
- created_at · timestamp without time zone · NOT NULL
- es_referencial · boolean · NOT NULL
- fuente_referencial · fuente_referencial · NULL
- grupo_referencial · text · NULL
- updated_at · timestamp without time zone · NOT NULL
- comentario · text · NULL
- grupo_item_id · uuid · NULL
- foto_url · text · NULL
- referencia · text · NULL
- color · text · NULL
- dimensiones · text · NULL
- acabado · text · NULL
- espesor · text · NULL
- campos_personalizados · jsonb · NOT NULL
- marca · text · NULL
- jornadas_desarrollo_tecnico · numeric · NOT NULL
- jornadas_ensamblaje_taller · numeric · NOT NULL
- jornadas_instalacion_obra · numeric · NOT NULL

### leads (22)
- id · uuid · NOT NULL
- nombre · text · NOT NULL
- telefono_whatsapp · text · NULL
- email · text · NULL
- utm_source · text · NULL
- utm_medium · text · NULL
- utm_campaign · text · NULL
- score_conversion · integer · NULL
- created_at · timestamp without time zone · NOT NULL
- gclid · text · NULL
- wbraid · text · NULL
- gbraid · text · NULL
- utm_term · text · NULL
- utm_content · text · NULL
- hashed_phone · text · NULL
- hashed_email · text · NULL
- tipo_proyecto · text · NULL
- ubicacion · text · NULL
- etapa · estado_lead · NOT NULL
- proyecto_id · uuid · NULL
- cliente_id · uuid · NULL
- updated_at · timestamp without time zone · NOT NULL

### llamadas_herramienta_asistente (14)
- id · uuid · NOT NULL
- usuario_id · uuid · NOT NULL
- tipo · tipo_llamada_asistente · NOT NULL
- herramienta · text · NULL
- proveedor_clave_id · uuid · NULL
- modelo · text · NULL
- entrada_resumen · text · NULL
- resultado_resumen · text · NULL
- tokens_entrada · integer · NULL
- tokens_salida · integer · NULL
- costo_estimado · numeric · NULL
- duracion_ms · integer · NULL
- detalle · text · NULL
- creada_en · timestamp without time zone · NOT NULL

### mensajes_asistente (5)
- id · uuid · NOT NULL
- conversacion_id · uuid · NOT NULL
- rol · rol_mensaje_asistente · NOT NULL
- contenido · jsonb · NOT NULL
- creado_en · timestamp without time zone · NOT NULL

### modulos (11)
- id · uuid · NOT NULL
- proyecto_id · uuid · NOT NULL
- espacio_variante_id · uuid · NULL
- nombre · text · NOT NULL
- estado · text · NOT NULL
- padre_id · uuid · NULL
- padre_linaje · jsonb · NOT NULL
- tipo_modulo · text · NULL
- cantidad · integer · NOT NULL
- horas_estimadas · numeric · NOT NULL
- created_at · timestamp without time zone · NOT NULL

### modulos_artefactos (6)
- id · uuid · NOT NULL
- modulo_id · uuid · NOT NULL
- tipo · tipo_modulo_artefacto · NOT NULL
- fuente · fuente_modulo_artefacto · NOT NULL
- url · text · NOT NULL
- created_at · timestamp without time zone · NOT NULL

### movimientos_financieros (18)
- id · uuid · NOT NULL
- fecha · text · NOT NULL
- descripcion · text · NULL
- tipo · text · NOT NULL
- monto · numeric · NOT NULL
- estado · text · NOT NULL
- cuenta_origen_id · uuid · NULL
- cuenta_destino_id · uuid · NULL
- obligacion_id · uuid · NULL
- proyecto_id · uuid · NULL
- contrato_id · uuid · NULL
- orden_compra_id · uuid · NULL
- socio_id · uuid · NULL
- medio_pago · text · NULL
- comprobante_url · text · NULL
- prioridad_pago · integer · NULL
- created_at · timestamp without time zone · NOT NULL
- proveedor_id · uuid · NULL

### notas_reunion (7)
- id · uuid · NOT NULL
- proyecto_id · uuid · NOT NULL
- espacio_variante_id · uuid · NULL
- categoria · categoria_nota_reunion · NOT NULL
- contenido · text · NOT NULL
- creado_por · uuid · NULL
- created_at · timestamp without time zone · NOT NULL

### novedades_criticas (9)
- id · uuid · NOT NULL
- proyecto_id · uuid · NOT NULL
- descripcion · text · NOT NULL
- fase · text · NOT NULL
- ventana_sla_horas · integer · NOT NULL
- estado · estado_novedad_critica · NOT NULL
- escalado_a · uuid · NULL
- created_at · timestamp without time zone · NOT NULL
- updated_at · timestamp without time zone · NOT NULL

### obligaciones_pendientes (22)
- id · uuid · NOT NULL
- descripcion · text · NOT NULL
- origen · origen_obligacion · NOT NULL
- monto_total · numeric · NOT NULL
- monto_pagado · numeric · NOT NULL
- fecha_vencimiento · text · NOT NULL
- estado · text · NOT NULL
- cliente_id · uuid · NULL
- proveedor_id · uuid · NULL
- proyecto_id · uuid · NULL
- contrato_id · uuid · NULL
- persona_id · uuid · NULL
- hito_id · uuid · NULL
- orden_compra_id · uuid · NULL
- base_calculo · text · NULL
- porcentaje · numeric · NULL
- tipo_comision · text · NULL
- cantidad_modulos · integer · NULL
- desfase_id · uuid · NULL
- periodicidad · text · NULL
- deduccion_diseno_3d · boolean · NOT NULL
- created_at · timestamp without time zone · NOT NULL

### ordenes_compra (12)
- id · uuid · NOT NULL
- codigo_orden · text · NOT NULL
- proyecto_id · uuid · NULL
- proveedor_id · uuid · NOT NULL
- monto_total · numeric · NOT NULL
- anticipo_monto · numeric · NULL
- estado · estado_orden_compra_v2 · NOT NULL
- mecanica_pago · mecanica_pago_oc · NOT NULL
- fecha_recepcion_esperada · text · NULL
- tiempo_entrega_dias · integer · NULL
- created_at · timestamp without time zone · NOT NULL
- updated_at · timestamp without time zone · NOT NULL

### ordenes_trabajo (9)
- id · uuid · NOT NULL
- proyecto_id · uuid · NOT NULL
- codigo_orden · text · NOT NULL
- pedido_web_id · uuid · NULL
- tipo · tipo_orden_trabajo · NOT NULL
- estado · text · NOT NULL
- fecha_entrega · text · NULL
- notas · text · NULL
- created_at · timestamp without time zone · NOT NULL

### parametros (11)
- id · uuid · NOT NULL
- clave · text · NOT NULL
- grupo · text · NULL
- tipo · text · NOT NULL
- valor_numeric · numeric · NULL
- valor_texto · text · NULL
- valor_booleano · boolean · NULL
- unidad · text · NULL
- descripcion · text · NULL
- vigente_desde · timestamp without time zone · NOT NULL
- updated_at · timestamp without time zone · NOT NULL

### parametros_historial (14)
- id · uuid · NOT NULL
- parametro_id · uuid · NULL
- clave_snapshot · text · NOT NULL
- valor_numeric_anterior · numeric · NULL
- valor_numeric_nuevo · numeric · NULL
- valor_texto_anterior · text · NULL
- valor_texto_nuevo · text · NULL
- valor_booleano_anterior · boolean · NULL
- valor_booleano_nuevo · boolean · NULL
- actor_id · uuid · NULL
- actor_rol · text · NULL
- motivo · text · NULL
- vigente_desde · timestamp without time zone · NOT NULL
- created_at · timestamp without time zone · NOT NULL

### pedidos_web (6)
- id · uuid · NOT NULL
- cliente_id · uuid · NOT NULL
- proyecto_id · uuid · NULL
- total_pedido · numeric · NOT NULL
- estado · text · NOT NULL
- created_at · timestamp without time zone · NOT NULL

### personas (14)
- id · uuid · NOT NULL
- nombre · text · NOT NULL
- documento · text · NULL
- telefono · text · NULL
- foto_url · text · NULL
- email · text · NULL
- activo · boolean · NOT NULL
- direccion · text · NULL
- referencia_1_nombre · text · NULL
- referencia_1_relacion · text · NULL
- referencia_1_telefono · text · NULL
- referencia_2_nombre · text · NULL
- referencia_2_relacion · text · NULL
- referencia_2_telefono · text · NULL

### personas_roles (5)
- id · uuid · NOT NULL
- persona_id · uuid · NULL
- activo · boolean · NOT NULL
- desde · timestamp without time zone · NOT NULL
- rol_id · rol_canonico · NOT NULL

### plantilla_grupos (10)
- id · uuid · NOT NULL
- plantilla_espacio_id · uuid · NOT NULL
- nombre · text · NOT NULL
- padre_id · uuid · NULL
- orden · integer · NOT NULL
- jornadas_desarrollo_tecnico · numeric · NOT NULL
- jornadas_ensamblaje_taller · numeric · NOT NULL
- jornadas_instalacion_obra · numeric · NOT NULL
- created_at · timestamp with time zone · NOT NULL
- updated_at · timestamp with time zone · NOT NULL

### plantilla_items (12)
- id · uuid · NOT NULL
- plantilla_espacio_id · uuid · NOT NULL
- plantilla_grupo_id · uuid · NULL
- nombre_personalizado · text · NOT NULL
- cantidad · numeric · NOT NULL
- precio_unitario · numeric · NOT NULL
- es_referencial · boolean · NOT NULL
- fuente_referencial · text · NULL
- grupo_referencial · text · NULL
- orden · integer · NOT NULL
- created_at · timestamp with time zone · NOT NULL
- updated_at · timestamp with time zone · NOT NULL

### plantillas_espacio (12)
- id · uuid · NOT NULL
- nombre · text · NOT NULL
- tipo_espacio · text · NOT NULL
- descripcion · text · NULL
- icono · text · NULL
- orden · integer · NOT NULL
- activa · boolean · NOT NULL
- jornadas_desarrollo_tecnico · numeric · NOT NULL
- jornadas_ensamblaje_taller · numeric · NOT NULL
- jornadas_instalacion_obra · numeric · NOT NULL
- created_at · timestamp with time zone · NOT NULL
- updated_at · timestamp with time zone · NOT NULL

### portafolio (18)
- id · uuid · NOT NULL
- proyecto_id · uuid · NULL
- titulo · text · NOT NULL
- descripcion_comercial · text · NULL
- categoria_espacio · text · NOT NULL
- materiales_destacados · jsonb · NOT NULL
- precio_referencial · text · NULL
- imagen_portafolio_url · text · NULL
- galeria_portafolio_url · jsonb · NOT NULL
- barrio · text · NULL
- tipo_proyecto · text · NULL
- publicado · boolean · NOT NULL
- destacado · boolean · NOT NULL
- orden · integer · NOT NULL
- slug · text · NOT NULL
- created_at · timestamp without time zone · NOT NULL
- updated_at · timestamp without time zone · NOT NULL
- espacio_variante_id · uuid · NULL

### portfolio_publico (8)
- id · uuid · NOT NULL
- proyecto_id · uuid · NULL
- titulo · text · NOT NULL
- slug · text · NOT NULL
- categoria_espacio · text · NULL
- barrio · text · NULL
- publicado · boolean · NOT NULL
- created_at · timestamp without time zone · NOT NULL

### procedencia (8)
- id · uuid · NOT NULL
- hijo_entidad · text · NOT NULL
- hijo_id · uuid · NOT NULL
- padre_entidad · text · NOT NULL
- padre_id · uuid · NOT NULL
- tipo_evento · text · NULL
- tipo_relacion · text · NULL
- created_at · timestamp without time zone · NOT NULL

### productos_catalogo (20)
- id · uuid · NOT NULL
- sku · text · NOT NULL
- descripcion · text · NOT NULL
- tipo · text · NULL
- unidad_medida · text · NULL
- precio_directo · numeric · NULL
- precio_publico · numeric · NULL
- stock_actual · integer · NULL
- proveedor_id · uuid · NULL
- imagen_url · text · NULL
- modelo_3d_url · text · NULL
- categoria_comercial · text · NULL
- publicado_web · boolean · NOT NULL
- anulado · boolean · NOT NULL
- created_at · timestamp without time zone · NOT NULL
- updated_at · timestamp without time zone · NOT NULL
- proyecto_origen_id · uuid · NULL
- galeria_imagenes_url · jsonb · NOT NULL
- campos_personalizados · jsonb · NOT NULL
- ficha_tecnica_urls · jsonb · NOT NULL

### productos_tienda (11)
- id · uuid · NOT NULL
- catalogo_id · uuid · NOT NULL
- descripcion_diseno · text · NULL
- imagen_principal_url · text · NULL
- categoria · shop_categoria · NOT NULL
- visible_en_tienda · boolean · NOT NULL
- valor_tienda · numeric · NOT NULL
- inventario_disponible · integer · NOT NULL
- calificacion_promedio · numeric · NULL
- created_at · timestamp without time zone · NOT NULL
- updated_at · timestamp without time zone · NOT NULL

### productos_tienda_componentes (6)
- id · uuid · NOT NULL
- producto_tienda_id · uuid · NOT NULL
- catalogo_id · uuid · NOT NULL
- cantidad · numeric · NOT NULL
- created_at · timestamp without time zone · NOT NULL
- updated_at · timestamp without time zone · NOT NULL

### propuestas_asistente (10)
- id · uuid · NOT NULL
- conversacion_id · uuid · NOT NULL
- usuario_id · uuid · NOT NULL
- herramienta · text · NOT NULL
- entrada · jsonb · NOT NULL
- resumen · text · NOT NULL
- estado · estado_propuesta_asistente · NOT NULL
- creada_en · timestamp without time zone · NOT NULL
- vence_en · timestamp without time zone · NOT NULL
- resuelta_en · timestamp without time zone · NULL

### propuestas_versiones (7)
- id · uuid · NOT NULL
- proyecto_id · uuid · NOT NULL
- version · integer · NOT NULL
- snapshot_json · jsonb · NOT NULL
- publicada_en · timestamp without time zone · NOT NULL
- publicada_por_id · uuid · NULL
- nombre · text · NULL

### proveedor_cuentas_bancarias (16)
- id · uuid · NOT NULL
- proveedor_id · uuid · NOT NULL
- tipo · text · NOT NULL
- alias · text · NULL
- banco_id · uuid · NULL
- tipo_cuenta · text · NULL
- numero_cuenta · text · NULL
- titular · text · NULL
- documento_titular · text · NULL
- tipo_llave · text · NULL
- llave · text · NULL
- es_principal · boolean · NOT NULL
- activa · boolean · NOT NULL
- notas · text · NULL
- created_at · timestamp without time zone · NOT NULL
- updated_at · timestamp without time zone · NOT NULL

### proveedores (18)
- id · uuid · NOT NULL
- nombre · text · NOT NULL
- nit · text · NULL
- categoria · text · NULL
- telefono_comercial · text · NULL
- direccion_despacho · text · NULL
- ciudad · text · NULL
- medio_pago · text · NULL
- dias_entrega_default · integer · NULL
- transportadora · text · NULL
- tarifa_flete · numeric · NULL
- created_at · timestamp without time zone · NOT NULL
- descripcion · text · NULL
- contacto_nombre · text · NULL
- contacto_cargo · text · NULL
- email · text · NULL
- whatsapp · text · NULL
- telefono_alterno · text · NULL

### proveedores_asistente (10)
- id · uuid · NOT NULL
- proveedor · proveedor_asistente · NOT NULL
- etiqueta · text · NOT NULL
- clave_cifrada · text · NOT NULL
- clave_ultimos4 · text · NOT NULL
- orden · integer · NOT NULL
- estado · estado_clave_asistente · NOT NULL
- enfriada_hasta · timestamp without time zone · NULL
- creada_en · timestamp without time zone · NOT NULL
- actualizada_en · timestamp without time zone · NOT NULL

### proyectos (23)
- id · uuid · NOT NULL
- cliente_id · uuid · NULL
- comercial_id · uuid · NULL
- nombre_proyecto · text · NOT NULL
- direccion_obra · text · NULL
- estado · estado_proyecto · NOT NULL
- costos_operativos · numeric · NULL
- imprevistos_instalacion · numeric · NULL
- descuento_comercial · numeric · NULL
- ajuste_arbitrario · numeric · NULL
- garantia_anios · integer · NULL
- dias_entrega_estimados · integer · NULL
- aplica_iva · boolean · NULL
- porcentaje_iva · numeric · NULL
- descripcion_semantica · text · NULL
- verificador_id · uuid · NULL
- fecha_entrada_desarrollo · text · NULL
- comercial_vendedor_id · uuid · NULL
- created_at · timestamp without time zone · NOT NULL
- updated_at · timestamp without time zone · NOT NULL
- tipo_proyecto · tipo_proyecto · NOT NULL
- codigo · text · NOT NULL
- costos_logisticos · numeric · NULL

### proyectos_estados_historial (7)
- id · uuid · NOT NULL
- proyecto_id · uuid · NOT NULL
- estadoAnterior · estado_proyecto · NOT NULL
- estadoNuevo · estado_proyecto · NOT NULL
- cambiado_por · uuid · NULL
- razon · text · NULL
- created_at · timestamp without time zone · NOT NULL

### recepciones_material (9)
- id · uuid · NOT NULL
- orden_compra_id · uuid · NOT NULL
- proyecto_id · uuid · NULL
- check_pedido_bien · boolean · NOT NULL
- check_despacho_bien · boolean · NOT NULL
- check_material · boolean · NOT NULL
- estado · estado_recepcion_material · NOT NULL
- descripcion_defecto · text · NULL
- created_at · timestamp without time zone · NOT NULL

### registros_gate_caja (9)
- id · uuid · NOT NULL
- orden_compra_id · uuid · NOT NULL
- fecha · text · NOT NULL
- monto_solicitado · numeric · NOT NULL
- saldo_disponible · numeric · NOT NULL
- bloqueado · boolean · NOT NULL
- decision · text · NULL
- resolucion · text · NULL
- created_at · timestamp without time zone · NOT NULL

### renders_conceptuales (7)
- id · uuid · NOT NULL
- tipo_espacio · text · NOT NULL
- imagen_url · text · NOT NULL
- titulo · text · NULL
- visible · boolean · NOT NULL
- orden · integer · NOT NULL
- created_at · timestamp without time zone · NOT NULL

### reprocesos (9)
- id · uuid · NOT NULL
- proyecto_id · uuid · NOT NULL
- origen · origen_reproceso · NOT NULL
- modulo_id · uuid · NULL
- culpable · text · NULL
- granularidad · text · NULL
- descripcion · text · NULL
- estado · text · NOT NULL
- created_at · timestamp without time zone · NOT NULL

### retomas (7)
- id · uuid · NOT NULL
- proyecto_id · uuid · NOT NULL
- medidas · jsonb · NULL
- fotos · jsonb · NULL
- anomalia_detectada · boolean · NOT NULL
- created_at · timestamp without time zone · NOT NULL
- updated_at · timestamp without time zone · NOT NULL

### roles (4)
- id · uuid · NOT NULL
- codigo · text · NOT NULL
- nombre · text · NOT NULL
- descripcion · text · NULL

### schemas_proyecto (6)
- id · uuid · NOT NULL
- proyecto_id · uuid · NOT NULL
- version · integer · NOT NULL
- estado · estado_schema_proyecto · NOT NULL
- created_at · timestamp without time zone · NOT NULL
- aprobado_en · timestamp without time zone · NULL

### tareas_produccion (6)
- id · uuid · NOT NULL
- orden_id · uuid · NOT NULL
- nombre_tarea · text · NOT NULL
- estado · text · NOT NULL
- operario_id · uuid · NULL
- created_at · timestamp without time zone · NOT NULL

### testimonios (16)
- id · uuid · NOT NULL
- contenido · text · NOT NULL
- rating · integer · NULL
- curado · boolean · NOT NULL
- aprobado · boolean · NOT NULL
- publicado · boolean · NOT NULL
- fuente · fuente_testimonio · NOT NULL
- barrio · text · NULL
- tipo_proyecto · text · NULL
- url_fuente · text · NULL
- fecha_publicacion · text · NULL
- cliente_id · uuid · NULL
- proyecto_id · uuid · NULL
- created_at · timestamp without time zone · NOT NULL
- updated_at · timestamp without time zone · NOT NULL
- nombre_autor · text · NULL

### tokens_mcp (7)
- id · uuid · NOT NULL
- usuario_id · uuid · NOT NULL
- etiqueta · text · NOT NULL
- hash · text · NOT NULL
- creado_en · timestamp without time zone · NOT NULL
- ultimo_uso_en · timestamp without time zone · NULL
- revocado_en · timestamp without time zone · NULL

### usuarios (13)
- id · uuid · NOT NULL
- email · text · NOT NULL
- password_hash · text · NULL
- tipo · tipo_usuario · NOT NULL
- rol_empleado · rol_empleado · NULL
- cliente_id · uuid · NULL
- nombre · text · NOT NULL
- activo · boolean · NOT NULL
- created_at · timestamp without time zone · NOT NULL
- updated_at · timestamp without time zone · NOT NULL
- persona_id · uuid · NULL
- invite_token · text · NULL
- invite_token_expira_en · timestamp without time zone · NULL

### verificaciones (6)
- id · uuid · NOT NULL
- proyecto_id · uuid · NOT NULL
- tipo_gate · tipo_gate · NOT NULL
- veredicto · veredicto_gate · NOT NULL
- verificador_id · uuid · NOT NULL
- creado_en · timestamp without time zone · NOT NULL
