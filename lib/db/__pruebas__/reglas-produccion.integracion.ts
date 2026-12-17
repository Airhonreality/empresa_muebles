// Reglas de negocio de producción, instalación, entrega y garantía que cubría el mock-store antes del lote 5.8
// (ver tests/regresion/restauracion-reglas.md). Se ejercitan las Server Actions reales (lib/data/actions/f3.ts y f5.ts)
// contra una base efímera de Postgres. Las funciones puras (P18, P24, R9, transiciones de módulo...) ya tienen
// pruebas unitarias en lib/modules/*/gates.test.ts; aquí se prueba el efecto en base y el cableado de la acción.
// Correr: npm run test:integracion (lo orquesta scripts/test-integracion.ts).
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import postgres from 'postgres'
import { crearBaseEfimera, verificarUrlSegura } from './base-efimera'
import { SEMBRADO, sembrar } from './m2-datos'
import { prepararAcciones, type AccionesPrueba } from './acciones-prueba'

// Fecha de citación en formato día (YYYY-MM-DD). P24 compara ambas fechas como instante (ver gates.ts), así que el
// formato día sigue siendo válido aquí. Las pruebas unitarias cubren el caso de texto (ISO con "T" vs creado_en de Postgres).
const FECHA_CITACION = new Date().toISOString().slice(0, 10)

let pasadas = 0
async function caso(nombre: string, fn: () => Promise<void>): Promise<void> {
  await fn()
  pasadas++
  console.log(`ok   ${nombre}`)
}

async function main() {
  const base = await crearBaseEfimera('reglasprod')
  const raw = postgres(verificarUrlSegura(base.url), { prepare: false, max: 1 })
  let acciones: AccionesPrueba | null = null
  try {
    await sembrar(raw)
    acciones = await prepararAcciones(base.url)
    const { core, f3, f5 } = acciones

    // Dos empleados con rol comercial (verificador válido). Solo `verificadorA` es verificador de los proyectos
    // de la prueba; `verificadorB` sirve para comprobar que otro verificador válido no sustituye al del proyecto.
    const crearVerificador = async (nombre: string, email: string): Promise<string> => {
      const [p] = await raw<{ id: string }[]>`INSERT INTO personas (nombre) VALUES (${nombre}) RETURNING id`
      await raw`INSERT INTO usuarios (email, tipo, nombre, rol_empleado, persona_id) VALUES (${email}, 'empleado', ${nombre}, 'comercial', ${p.id})`
      return p.id
    }
    const verificadorA = await crearVerificador('Verificador A', 'verif-a@prueba.test')
    const verificadorB = await crearVerificador('Verificador B', 'verif-b@prueba.test')

    // Proyecto creado por la acción real y llevado al estado de la prueba (fijar estado directo: no es el objeto de la prueba).
    const proyectoEn = async (estado: string, verificadorId: string | null = verificadorA): Promise<string> => {
      const p = await core.crearProyectoAction({ nombreProyecto: `Proyecto ${estado}`, clienteId: SEMBRADO.clienteGarcia })
      await raw`UPDATE proyectos SET estado = ${estado}::estado_proyecto, verificador_id = ${verificadorId}, fecha_entrada_desarrollo = '2020-01-01' WHERE id = ${p.id}`
      return p.id
    }
    const estadoDe = async (proyectoId: string) => (await raw<{ estado: string }[]>`SELECT estado FROM proyectos WHERE id = ${proyectoId}`)[0]?.estado
    const contar = async (consulta: PromiseLike<{ n: number }[]>) => Number((await consulta)[0]?.n ?? 0)
    const checkTodoBien = async (proyectoId: string) => {
      const check = await f3.crearCheckAction(proyectoId, { ratioInsumos: 0.97, ratioPagos: 0.98, ratioProduccion: 0.98 })
      const confirmado = await f3.confirmarCheckAction(check.id, { desenlaceFinal: 'todo_bien' })
      assert.ok(confirmado, 'el check de ratios altos se confirma como todo_bien')
      return confirmado
    }

    // ── Desfases de cronograma (aplicarDesfaseAction) ──
    await caso('desfase sin motivo (P33) no se crea', async () => {
      const p = await proyectoEn('desarrollo')
      const r = await f3.aplicarDesfaseAction(p, { causa: 'externa', composicionCausal: [{ origen: 'P', aporteDias: 1 }], motivo: '', diasDesfase: 3 })
      assert.equal(r, null)
      assert.equal(await contar(raw<{ n: number }[]>`SELECT count(*)::int AS n FROM desfases_cronograma WHERE proyecto_id = ${p}`), 0)
    })

    await caso('desfase válido recalcula SOLO la línea interna; la contractual queda inmutable (I-034)', async () => {
      const p = await proyectoEn('desarrollo')
      const [crog] = await raw<{ id: string }[]>`INSERT INTO cronogramas (proyecto_id, base_semanas, holgura_maxima_dias, promesa_semanas, fecha_fijacion)
        VALUES (${p}, 10, 5, 12, '2026-08-01') RETURNING id`
      await raw`INSERT INTO cronograma_etapas (cronograma_id, linea, etapa, fecha_ideal, fecha_real, estado) VALUES
        (${crog.id}, 'contractual', 'compras', '2026-08-15', '2026-08-15', 'pendiente'),
        (${crog.id}, 'interna', 'compras', '2026-08-15', '2026-08-15', 'pendiente')`
      const d = await f3.aplicarDesfaseAction(p, { causa: 'externa', composicionCausal: [{ origen: 'Proveedor', aporteDias: 3 }], motivo: 'Demora de despacho', diasDesfase: 5 })
      assert.ok(d)
      const etapas = await raw<{ linea: string; fecha_real: string }[]>`SELECT linea, fecha_real FROM cronograma_etapas WHERE cronograma_id = ${crog.id}`
      assert.equal(etapas.find((e) => e.linea === 'contractual')?.fecha_real, '2026-08-15', 'contractual inmutable')
      assert.equal(etapas.find((e) => e.linea === 'interna')?.fecha_real, '2026-08-20', 'interna recalculada con el desfase')
    })

    // ── Checks de producción: desenlace derivado y justificación (R9 / R10) ──
    await caso('check deriva el desenlace sugerido del mínimo de ratios con los umbrales por defecto (R9)', async () => {
      const p = await proyectoEn('desarrollo')
      const novedad = await f3.crearCheckAction(p, { ratioInsumos: 0.80, ratioPagos: 0.98, ratioProduccion: 0.98 })
      assert.equal(novedad.desenlaceSugerido, 'novedad')
      const extremo = await f3.crearCheckAction(p, { ratioInsumos: 0.60, ratioPagos: 0.98, ratioProduccion: 0.98 })
      assert.equal(extremo.desenlaceSugerido, 'extremo')
    })

    await caso('confirmar un desenlace distinto al sugerido exige justificación (R10) y calcula la reducción de comisión', async () => {
      const p = await proyectoEn('desarrollo')
      const check = await f3.crearCheckAction(p, { ratioInsumos: 0.60, ratioPagos: 0.98, ratioProduccion: 0.98 })
      assert.equal(await f3.confirmarCheckAction(check.id, { desenlaceFinal: 'novedad' }), null, 'sin justificación no se confirma')
      const ok = await f3.confirmarCheckAction(check.id, { desenlaceFinal: 'novedad', overrideJustificacion: 'Proveedor local ya despachó' })
      assert.equal(ok?.desenlaceFinal, 'novedad')
      assert.equal(ok?.comisionesReducidasPct, 0.5)
    })

    // ── Comunicaciones de progreso (R4) ──
    await caso('comunicación de adelanto solo se permite con un check todo_bien del proyecto (R4)', async () => {
      const p = await proyectoEn('armado')
      assert.equal(await f3.crearComunicacionAction(p, { contenido: 'Adelanto' }), null, 'sin check todo_bien no se comunica')
      await checkTodoBien(p)
      const com = await f3.crearComunicacionAction(p, { contenido: 'Posible adelanto en 15 días', visibleAlCliente: false })
      assert.equal(com?.tipo, 'adelanto')
      assert.equal(com?.visibleAlCliente, false, 'la bandera de visibilidad al cliente se conserva')
    })

    // ── Esquema de proyecto y veredicto de schema (E-18, R6) ──
    await caso('cada esquema nuevo versiona +1 por proyecto', async () => {
      const p = await proyectoEn('desarrollo')
      assert.equal((await f3.crearSchemaAction(p)).version, 1)
      assert.equal((await f3.crearSchemaAction(p)).version, 2)
    })

    await caso('veredicto de schema aprobado del verificador único mueve el proyecto a aprobado_compras', async () => {
      const p = await proyectoEn('desarrollo', verificadorA)
      const v = await f3.emitirVeredictoAction({ proyectoId: p, tipoGate: 'schema', veredicto: 'aprobado', verificadorId: verificadorA })
      assert.ok(v)
      assert.equal(await estadoDe(p), 'aprobado_compras')
    })

    await caso('veredicto de schema de otro verificador válido no sustituye al del proyecto (R6): no avanza', async () => {
      const p = await proyectoEn('desarrollo', verificadorA)
      const v = await f3.emitirVeredictoAction({ proyectoId: p, tipoGate: 'schema', veredicto: 'aprobado', verificadorId: verificadorB })
      assert.equal(v, null)
      assert.equal(await estadoDe(p), 'desarrollo')
    })

    await caso('veredicto firmado por alguien que no es verificador válido se rechaza con error', async () => {
      const p = await proyectoEn('desarrollo', verificadorA)
      await assert.rejects(
        () => f3.emitirVeredictoAction({ proyectoId: p, tipoGate: 'schema', veredicto: 'aprobado', verificadorId: randomUUID() }),
        /no es un empleado activo con rol de verificador/,
      )
    })

    // ── Estado de módulos del taller (transicionModuloValida) ──
    await caso('estado de módulo avanza un paso a la vez: rechaza saltos y acepta el paso siguiente', async () => {
      const p = await proyectoEn('armado')
      const [mod] = await raw<{ id: string }[]>`INSERT INTO modulos (proyecto_id, nombre, estado) VALUES (${p}, 'Bajo cocina', 'por_armar') RETURNING id`
      assert.equal(await f3.actualizarEstadoModuloAction(mod.id, 'armado'), null, 'no se puede saltar estados')
      assert.equal((await f3.actualizarEstadoModuloAction(mod.id, 'en_armado'))?.estado, 'en_armado')
      assert.equal((await f3.actualizarEstadoModuloAction(mod.id, 'armado'))?.estado, 'armado')
    })

    // ── Calidad (P-17 / R4 / E-54) ──
    await caso('veredicto de calidad sin citación previa no se emite; con citación sí, y el proyecto NO cambia de estado (R4)', async () => {
      const p = await proyectoEn('armado')
      assert.equal(await f3.emitirVeredictoAction({ proyectoId: p, tipoGate: 'calidad', veredicto: 'aprobado', verificadorId: verificadorA }), null)
      await f5.crearCitacionCalidadAction({ proyectoId: p, modulosIds: [], fecha: FECHA_CITACION })
      assert.ok(await f3.emitirVeredictoAction({ proyectoId: p, tipoGate: 'calidad', veredicto: 'aprobado', verificadorId: verificadorA }))
      assert.equal(await estadoDe(p), 'armado')
    })

    await caso('veredicto de calidad rechazado abre un reproceso con origen calidad (E-54)', async () => {
      const p = await proyectoEn('armado')
      await f5.crearCitacionCalidadAction({ proyectoId: p, modulosIds: [], fecha: FECHA_CITACION })
      const antes = await contar(raw<{ n: number }[]>`SELECT count(*)::int AS n FROM reprocesos WHERE proyecto_id = ${p}`)
      await f3.emitirVeredictoAction({ proyectoId: p, tipoGate: 'calidad', veredicto: 'rechazado', verificadorId: verificadorA })
      const reprocesos = await raw<{ origen: string }[]>`SELECT origen FROM reprocesos WHERE proyecto_id = ${p}`
      assert.equal(reprocesos.length, antes + 1)
      assert.equal(reprocesos.at(-1)?.origen, 'calidad')
    })

    // ── Instalaciones (R40, P24, R4) ──
    // Camino real hasta "instalada": programada → (calidad aprobada) → en_curso con proyecto en en_instalacion → instalada.
    // La matriz de estados de proyecto no admite armado → instalado directo (la UI tampoco lo permite), así que las
    // pruebas que necesitan una instalación ya marcada pasan por esta secuencia.
    const llevarAInstalacionEnCurso = async (proyectoId: string, rangoFin: string) => {
      const inst = (await f5.programarInstalacionAction({ proyectoId, rangoFechaInicio: '2026-08-10', rangoFechaFin: rangoFin }))!
      await f5.crearCitacionCalidadAction({ proyectoId, modulosIds: [], fecha: FECHA_CITACION })
      await f3.emitirVeredictoAction({ proyectoId, tipoGate: 'calidad', veredicto: 'aprobado', verificadorId: verificadorA })
      const enCurso = (await f5.iniciarInstalacionAction(inst.id))!
      assert.equal(await estadoDe(proyectoId), 'en_instalacion', 'la instalación en curso deja el proyecto en en_instalacion')
      return enCurso
    }

    await caso('programar instalación rechaza rangos de más de 5 días (R40); un rango válido queda programada', async () => {
      const p = await proyectoEn('armado')
      assert.equal(await f5.programarInstalacionAction({ proyectoId: p, rangoFechaInicio: '2026-08-10', rangoFechaFin: '2026-08-16' }), null)
      const ok = await f5.programarInstalacionAction({ proyectoId: p, rangoFechaInicio: '2026-08-10', rangoFechaFin: '2026-08-14' })
      assert.equal(ok?.estado, 'programada')
    })

    await caso('iniciar instalación exige gate de calidad aprobado tras la citación (P24); al cumplirlo pasa a en_instalacion', async () => {
      const p = await proyectoEn('armado')
      const inst = (await f5.programarInstalacionAction({ proyectoId: p, rangoFechaInicio: '2026-08-10', rangoFechaFin: '2026-08-12' }))!
      assert.equal(await f5.iniciarInstalacionAction(inst.id), null, 'sin calidad aprobada no inicia')
      await f5.crearCitacionCalidadAction({ proyectoId: p, modulosIds: [], fecha: FECHA_CITACION })
      await f3.emitirVeredictoAction({ proyectoId: p, tipoGate: 'calidad', veredicto: 'aprobado', verificadorId: verificadorA })
      const iniciada = await f5.iniciarInstalacionAction(inst.id)
      assert.equal(iniciada?.estado, 'en_curso')
      assert.equal(iniciada?.adelantadaPor, null, 'sin check todo_bien no es adelantada')
      assert.equal(await estadoDe(p), 'en_instalacion')
    })

    await caso('instalación iniciada con check todo_bien previo queda marcada como adelantada por ese check (R4)', async () => {
      const p = await proyectoEn('armado')
      const check = await checkTodoBien(p)
      const inst = (await f5.programarInstalacionAction({ proyectoId: p, rangoFechaInicio: '2026-08-10', rangoFechaFin: '2026-08-12' }))!
      await f5.crearCitacionCalidadAction({ proyectoId: p, modulosIds: [], fecha: FECHA_CITACION })
      await f3.emitirVeredictoAction({ proyectoId: p, tipoGate: 'calidad', veredicto: 'aprobado', verificadorId: verificadorA })
      const iniciada = await f5.iniciarInstalacionAction(inst.id)
      assert.equal(iniciada?.adelantadaPor, check.id)
    })

    await caso('marcar instalada pasa el proyecto a instalado; marcar fallida abre un reproceso de instalación', async () => {
      const p = await proyectoEn('armado')
      const inst = await llevarAInstalacionEnCurso(p, '2026-08-11')
      assert.equal((await f5.marcarInstaladaAction(inst.id))?.estado, 'instalada')
      assert.equal(await estadoDe(p), 'instalado')

      const p2 = await proyectoEn('armado')
      const inst2 = (await f5.programarInstalacionAction({ proyectoId: p2, rangoFechaInicio: '2026-08-10', rangoFechaFin: '2026-08-11' }))!
      await f5.marcarFallidaInstalacionAction(inst2.id, 'Medidas de obra no coinciden')
      const repro = await raw<{ origen: string }[]>`SELECT origen FROM reprocesos WHERE proyecto_id = ${p2}`
      assert.deepEqual(repro.map((r) => r.origen), ['instalacion'])
    })

    // ── Acta de entrega (E-26) ──
    await caso('acta de entrega solo se genera con instalación instalada; firmarla mueve el proyecto a entregado (E-26)', async () => {
      const p = await proyectoEn('armado')
      assert.equal(await f5.generarActaEntregaAction(p), null, 'sin instalación instalada no se genera')
      const inst = await llevarAInstalacionEnCurso(p, '2026-08-11')
      await f5.marcarInstaladaAction(inst.id)
      const acta = await f5.generarActaEntregaAction(p)
      assert.equal(acta?.estado, 'generada')
      assert.equal((await f5.enviarActaEntregaAction(acta!.id))?.estado, 'enviada')
      assert.equal((await f5.firmarActaEntregaAction(acta!.id))?.estado, 'firmada')
      assert.equal(await estadoDe(p), 'entregado')
    })

    // ── Garantía ──
    const proyectoEntregado = async (): Promise<string> => {
      const p = await proyectoEn('armado')
      await raw`UPDATE proyectos SET estado = 'entregado'::estado_proyecto WHERE id = ${p}`
      return p
    }

    await caso('reportar garantía exige proyecto entregado', async () => {
      const p = await proyectoEn('armado')
      assert.equal(await f5.reportarCasoGarantiaAction({ proyectoId: p, descripcion: 'Falla' }), null)
    })

    await caso('reportar garantía en proyecto entregado dentro de la ventana contractual lo marca dentro de garantía (R1/R2)', async () => {
      const p = await proyectoEntregado()
      const caso1 = await f5.reportarCasoGarantiaAction({ proyectoId: p, descripcion: 'Cajón no cierra' })
      assert.equal(caso1?.estado, 'reportado')
      assert.equal(caso1?.dentroGarantiaContractual, true)
    })

    await caso('reportar garantía con más de 5 fotos se rechaza (R4)', async () => {
      const p = await proyectoEntregado()
      const seis = ['a', 'b', 'c', 'd', 'e', 'f'].map((k) => ({ url: `https://r2.prueba/${k}.jpg`, alt: k }))
      assert.equal(await f5.reportarCasoGarantiaAction({ proyectoId: p, descripcion: 'Falla', fotos: seis }), null)
    })

    await caso('flujo de garantía: diagnóstico, orden de reparación (OT tipo garantía), resolución y cierre', async () => {
      const p = await proyectoEntregado()
      const c = (await f5.reportarCasoGarantiaAction({ proyectoId: p, descripcion: 'Bisagra suelta' }))!
      assert.equal(await f5.diagnosticarCasoGarantiaAction(c.id, '  '), null, 'un diagnóstico vacío no se acepta')
      assert.equal((await f5.diagnosticarCasoGarantiaAction(c.id, 'Bisagra requiere ajuste'))?.estado, 'diagnosticado')
      assert.equal((await f5.crearOrdenReparacionAction(c.id))?.estado, 'en_reparacion')
      assert.equal(await contar(raw<{ n: number }[]>`SELECT count(*)::int AS n FROM ordenes_trabajo WHERE proyecto_id = ${p} AND tipo = 'garantia'`), 1)
      assert.equal(await f5.resolverCasoGarantiaAction(c.id, ''), null, 'una resolución vacía no se acepta')
      assert.equal((await f5.resolverCasoGarantiaAction(c.id, 'Bisagra reemplazada'))?.estado, 'resuelto')
      assert.equal((await f5.cerrarCasoGarantiaAction(c.id))?.estado, 'cerrado')
    })

    // ── Retoma de medidas: una anomalía abre un cambio de contrato que dispara desfase (E-16) ──
    // La deduplicación de guardarRetomaAction compara la descripción con DESCRIPCION_ANOMALIA_RETOMA (ver la prueba siguiente).
    await caso('guardar una retoma con anomalía abre un cambio de contrato que dispara desfase (E-16)', async () => {
      const p = await proyectoEn('en_contrato')
      const r1 = await f3.guardarRetomaAction(p, { medidas: { m1: { alto: 100 } }, anomaliaDetectada: true })
      assert.equal(r1.anomaliaDetectada, true)
      const cambios = await raw<{ dispara_desfase: boolean }[]>`SELECT dispara_desfase FROM cambios_contrato WHERE proyecto_id = ${p}`
      assert.ok(cambios.length >= 1, 'la anomalía abre un cambio de contrato')
      assert.ok(cambios.every((c) => c.dispara_desfase === true), 'el cambio de contrato dispara desfase')
    })

    await caso('guardar dos veces la misma retoma con anomalía deja un solo cambio de contrato (E-16)', async () => {
      const p = await proyectoEn('en_contrato')
      await f3.guardarRetomaAction(p, { medidas: { m1: { alto: 100 } }, anomaliaDetectada: true })
      await f3.guardarRetomaAction(p, { medidas: { m1: { alto: 101 } }, anomaliaDetectada: true })
      const cambios = await raw<{ descripcion: string }[]>`SELECT descripcion FROM cambios_contrato WHERE proyecto_id = ${p}`
      assert.equal(cambios.length, 1, 'el segundo guardado no duplica el cambio de contrato')
    })

    // ── Pedidos web: enganche a producción sin duplicar (E-44) ──
    await caso('enganchar un pedido web crea una OT de producción y no duplica al reintentar (E-44)', async () => {
      const pedido = (await f5.crearPedidoWebAction({ clienteId: SEMBRADO.clienteGarcia, totalPedido: '500000' }))!
      const p = await proyectoEn('armado')
      const enganchado = await f5.engancharPedidoWebAction(pedido.id, p)
      assert.equal(enganchado?.estado, 'enganchado')
      assert.equal(enganchado?.proyectoId, p)
      const ot = () => contar(raw<{ n: number }[]>`SELECT count(*)::int AS n FROM ordenes_trabajo WHERE proyecto_id = ${p} AND tipo = 'produccion' AND pedido_web_id = ${pedido.id}`)
      assert.equal(await ot(), 1)
      await f5.engancharPedidoWebAction(pedido.id, p)
      assert.equal(await ot(), 1, 'el reintento no crea otra orden')
    })

    console.log(`\n${pasadas} reglas de producción, instalación y garantía OK.`)
  } finally {
    await acciones?.cerrar()
    await raw.end()
    await base.destruir()
  }
}

main().catch((e) => {
  console.error('FAIL reglas-produccion\n', e instanceof Error ? e.message : e)
  process.exit(1)
})
