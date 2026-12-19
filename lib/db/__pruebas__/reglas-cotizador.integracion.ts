// Reglas de negocio del cotizador que cubría el mock-store antes del lote 5.8 (ver tests/regresion/restauracion-reglas.md).
// Se ejercitan las Server Actions reales (lib/data/actions/core.ts) contra una base efímera de Postgres.
// Correr: npm run test:integracion (lo orquesta scripts/test-integracion.ts).
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import postgres from 'postgres'
import { crearBaseEfimera, verificarUrlSegura } from './base-efimera'
import { SEMBRADO, sembrar } from './m2-datos'
import { prepararAcciones, type AccionesPrueba } from './acciones-prueba'

let pasadas = 0
async function caso(nombre: string, fn: () => Promise<void>): Promise<void> {
  await fn()
  pasadas++
  console.log(`ok   ${nombre}`)
}

async function main() {
  const base = await crearBaseEfimera('reglascot')
  const raw = postgres(verificarUrlSegura(base.url), { prepare: false, max: 1 })
  let acciones: AccionesPrueba | null = null
  try {
    await sembrar(raw)
    acciones = await prepararAcciones(base.url)
    const { core } = acciones

    const nuevoProyecto = (nombre: string) => core.crearProyectoAction({ nombreProyecto: nombre, clienteId: SEMBRADO.clienteGarcia })
    const nuevoEspacio = (proyectoId: string, nombreEspacio: string) => core.crearEspacioAction({ proyectoId, nombreEspacio })
    // Contrato completo según la validación de la pantalla (corrección 2). Cada prueba cambia solo lo que prueba.
    type EntradaCrearContrato = Parameters<typeof core.crearContratoAction>[0]
    type EntradaEdicionContrato = Parameters<typeof core.actualizarContratoAction>[1]
    type HitoEntrada = NonNullable<EntradaCrearContrato['hitos']>[number]
    const hitosValidos = (): HitoEntrada[] => [
      { tipo: 'percentage', monto: '50', razon: 'Anticipo' },
      { tipo: 'percentage', monto: '50', razon: 'Entrega' },
    ]
    const datosContratoValidos = (over: Partial<EntradaEdicionContrato> = {}): EntradaEdicionContrato => ({
      valorTotal: '1000000', plazoSemanas: 6, fechaEntregaMaxima: '2026-12-31',
      anexoPropuestaIdentificacion: 'Propuesta 1 — 4 páginas', hitos: hitosValidos(), ...over,
    })
    const crearContratoValido = (proyectoId: string, codigoContrato: string, over: Partial<EntradaCrearContrato> = {}) =>
      core.crearContratoAction({ ...datosContratoValidos(), proyectoId, codigoContrato, ...over })
    // La tabla de historial guarda estadoAnterior/estadoNuevo en camelCase (sin nombre explícito en el esquema).
    const historial = async (proyectoId: string) =>
      raw<{ estadoAnterior: string; estadoNuevo: string }[]>`SELECT "estadoAnterior", "estadoNuevo" FROM proyectos_estados_historial WHERE proyecto_id = ${proyectoId} ORDER BY created_at`
    const estadoDe = async (proyectoId: string) =>
      (await raw<{ estado: string }[]>`SELECT estado FROM proyectos WHERE id = ${proyectoId}`)[0]?.estado

    // ── Matriz de transiciones del proyecto (actualizarEstadoProyectoAction) ──
    await caso('transición válida activa -> enviada: cambia el estado y deja una fila de historial', async () => {
      const p = await nuevoProyecto('Transición válida')
      const r = await core.actualizarEstadoProyectoAction(p.id, 'enviada')
      assert.equal(r.ok ? r.proyecto.estado : r.motivo, 'enviada')
      assert.equal(await estadoDe(p.id), 'enviada')
      assert.deepEqual((await historial(p.id)).map((h) => [h.estadoAnterior, h.estadoNuevo]), [['activa', 'enviada']])
    })

    await caso('transición inválida activa -> entregado: devuelve ok false con motivo, no cambia estado ni historial', async () => {
      const p = await nuevoProyecto('Transición inválida')
      const r = await core.actualizarEstadoProyectoAction(p.id, 'entregado')
      assert.equal(r.ok, false)
      assert.ok(!r.ok && r.motivo.trim().length > 0, 'el rechazo trae un motivo no vacío')
      assert.equal(await estadoDe(p.id), 'activa')
      assert.equal((await historial(p.id)).length, 0)
    })

    await caso('retrocesos de columna del kanban son válidos (enviada->activa, en_contrato->negociacion, produccion->pre_produccion)', async () => {
      const a = await nuevoProyecto('Retroceso A')
      await core.actualizarEstadoProyectoAction(a.id, 'enviada')
      assert.equal(await core.actualizarEstadoProyectoAction(a.id, 'activa').then((r) => (r.ok ? r.proyecto.estado : r.motivo)), 'activa')

      const b = await nuevoProyecto('Retroceso B')
      await core.actualizarEstadoProyectoAction(b.id, 'enviada')
      await core.actualizarEstadoProyectoAction(b.id, 'en_contrato')
      assert.equal(await core.actualizarEstadoProyectoAction(b.id, 'negociacion').then((r) => (r.ok ? r.proyecto.estado : r.motivo)), 'negociacion')

      const c = await nuevoProyecto('Retroceso C')
      await core.actualizarEstadoProyectoAction(c.id, 'enviada')
      await core.actualizarEstadoProyectoAction(c.id, 'en_contrato')
      await core.actualizarEstadoProyectoAction(c.id, 'pre_produccion')
      await core.actualizarEstadoProyectoAction(c.id, 'produccion')
      assert.equal(await core.actualizarEstadoProyectoAction(c.id, 'pre_produccion').then((r) => (r.ok ? r.proyecto.estado : r.motivo)), 'pre_produccion')
    })

    await caso('parámetro transiciones_proyecto roto: cae a la matriz por defecto y el proyecto no queda congelado', async () => {
      await raw`INSERT INTO parametros (clave, tipo, valor_texto) VALUES ('transiciones_proyecto', 'texto', 'no-es-json')`
      const p = await nuevoProyecto('Parámetro roto')
      assert.equal(await core.actualizarEstadoProyectoAction(p.id, 'enviada').then((r) => (r.ok ? r.proyecto.estado : r.motivo)), 'enviada')
      await raw`DELETE FROM parametros WHERE clave = 'transiciones_proyecto'`
    })

    // ── Eliminación de cotizaciones (eliminarProyectoAction) ──
    await caso('eliminar un lead (activa) sin compromisos: borra proyecto, espacios, ítems e historial', async () => {
      const p = await nuevoProyecto('A eliminar')
      const esp = await nuevoEspacio(p.id, 'Cocina')
      await core.crearItemAction({ varianteId: esp.id, catalogoId: null, cantidad: '1', precioUnitario: '1000', nombrePersonalizado: 'Mueble X' })
      await core.actualizarEstadoProyectoAction(p.id, 'enviada')
      await core.actualizarEstadoProyectoAction(p.id, 'activa')

      assert.equal(await core.eliminarProyectoAction(p.id), true)
      const [{ n: proyectos }] = await raw<{ n: number }[]>`SELECT count(*)::int AS n FROM proyectos WHERE id = ${p.id}`
      const [{ n: espacios }] = await raw<{ n: number }[]>`SELECT count(*)::int AS n FROM espacio_variantes WHERE proyecto_id = ${p.id}`
      const [{ n: items }] = await raw<{ n: number }[]>`SELECT count(*)::int AS n FROM items_variante WHERE variante_id = ${esp.id}`
      assert.deepEqual([proyectos, espacios, items], [0, 0, 0], 'no quedan filas huérfanas')
      assert.equal((await historial(p.id)).length, 0)
    })

    await caso('eliminar un proyecto que ya no es activa: se rechaza sin tocar nada', async () => {
      const p = await nuevoProyecto('No eliminar')
      await core.actualizarEstadoProyectoAction(p.id, 'enviada')
      assert.equal(await core.eliminarProyectoAction(p.id), false)
      assert.equal(await estadoDe(p.id), 'enviada')
    })

    await caso('eliminar un proyecto activa con contrato: se rechaza', async () => {
      const p = await nuevoProyecto('Con contrato')
      await crearContratoValido(p.id, 'CTR-ELIM-1', { valorTotal: '1000000' })
      assert.equal(await core.eliminarProyectoAction(p.id), false)
      assert.equal(await estadoDe(p.id), 'activa')
    })

    await caso('eliminar un proyecto inexistente devuelve false', async () => {
      assert.equal(await core.eliminarProyectoAction(randomUUID()), false)
    })

    // ── Parámetros financieros y edición de datos maestros ──
    await caso('parámetros financieros: IVA persiste y el porcentaje se acota a [0, 100]', async () => {
      const p = await nuevoProyecto('IVA')
      const r = await core.actualizarParametrosFinancierosAction(p.id, { aplicaIva: true, porcentajeIva: '19' })
      assert.equal(r?.aplicaIva, true)
      // porcentaje_iva es numeric(5,2): Postgres devuelve el texto con dos decimales ('19.00').
      assert.equal(Number(r?.porcentajeIva), 19)
      const tope = await core.actualizarParametrosFinancierosAction(p.id, { porcentajeIva: '150' })
      assert.equal(Number(tope?.porcentajeIva), 100, 'un IVA fuera de rango se acota en el servidor (overflow numeric en producción)')
    })

    await caso('cambio de un monto del proyecto deja auditoría antes/después; repetir el mismo valor no audita', async () => {
      const p = await nuevoProyecto('Auditoría de montos')
      await core.actualizarParametrosFinancierosAction(p.id, { costosOperativos: '500000' })
      const filas = () => raw<{ accion: string; cambios_json: Record<string, { antes: string | null; despues: string }> }[]>`
        SELECT accion, cambios_json FROM audit_logs WHERE entidad_id = ${p.id} AND accion = 'actualizar_montos_proyecto'`
      let audit = await filas()
      assert.equal(audit.length, 1)
      assert.equal(audit[0].cambios_json.costosOperativos.despues, '500000')
      await core.actualizarParametrosFinancierosAction(p.id, { costosOperativos: '500000' })
      audit = await filas()
      assert.equal(audit.length, 1, 'sin cambio real de monto no hay fila de auditoría nueva')
    })

    await caso('editar datos maestros (actualizarProyectoAction) no toca el estado', async () => {
      const p = await nuevoProyecto('Nombre Viejo')
      const r = await core.actualizarProyectoAction(p.id, { nombreProyecto: 'Nombre Nuevo', diasEntregaEstimados: 45 })
      assert.equal(r?.nombreProyecto, 'Nombre Nuevo')
      assert.equal(r?.diasEntregaEstimados, 45)
      assert.equal(r?.estado, 'activa', 'el estado solo cambia por la matriz de transiciones')
    })

    // ── Lista blanca de edición (corrección 1): actualizarProyectoAction solo escribe lo que la pantalla edita ──
    // Helpers de tipo: la entrada "sucia" llega así desde un cliente desactualizado o malicioso. El compilador
    // la rechaza en los llamadores reales; aquí se fuerza a propósito para probar que el servidor también.
    type EntradaEdicion = Parameters<typeof core.actualizarProyectoAction>[1]
    type EntradaCrear = Parameters<typeof core.crearProyectoAction>[0]
    const comoEdicion = (x: object) => x as unknown as EntradaEdicion
    const comoCrear = (x: object) => x as unknown as EntradaCrear
    const fila = async (proyectoId: string) =>
      (await raw<{ estado: string; descuento_comercial: string; aplica_iva: boolean; nombre_proyecto: string }[]>`
        SELECT estado, descuento_comercial, aplica_iva, nombre_proyecto FROM proyectos WHERE id = ${proyectoId}`)[0]

    await caso('edición: estado se rechaza y el estado solo cambia por actualizarEstadoProyectoAction', async () => {
      const p = await nuevoProyecto('Edición sin estado')
      await assert.rejects(() => core.actualizarProyectoAction(p.id, comoEdicion({ estado: 'enviada' })), /actualizarEstadoProyectoAction/)
      assert.equal(await estadoDe(p.id), 'activa')
      assert.equal((await historial(p.id)).length, 0, 'un rechazo no deja historial')
      const r = await core.actualizarEstadoProyectoAction(p.id, 'enviada')
      assert.equal(r.ok ? r.proyecto.estado : r.motivo, 'enviada')
      assert.equal(await estadoDe(p.id), 'enviada')
      assert.equal((await historial(p.id)).length, 1, 'el cambio por la matriz sí deja historial')
    })

    await caso('edición: descuento e IVA se rechazan y no cambian la fila', async () => {
      const p = await nuevoProyecto('Edición sin montos')
      await assert.rejects(() => core.actualizarProyectoAction(p.id, comoEdicion({ descuentoComercial: '500000' })), /actualizarParametrosFinancierosAction/)
      await assert.rejects(() => core.actualizarProyectoAction(p.id, comoEdicion({ aplicaIva: true })), /actualizarParametrosFinancierosAction/)
      const antes = await fila(p.id)
      assert.equal(Number(antes.descuento_comercial), 0)
      assert.equal(antes.aplica_iva, false)
      // Por su vía propia (la que audita montos) el descuento sí se cambia: la regla no se rompe, solo no se salta.
      await core.actualizarParametrosFinancierosAction(p.id, { descuentoComercial: '15' })
      assert.equal(Number((await fila(p.id)).descuento_comercial), 15)
    })

    // Regla del descuento comercial (2026-12-19): monto en pesos enteros, no negativo, sin tope por
    // materiales. Validado en el servidor en todos los escritores (crearProyectoAction,
    // actualizarParametrosFinancierosAction). Con conceptos, el descuento no supera el subtotal.
    const totalProyectos = async () => (await raw<{ n: number }[]>`SELECT count(*)::int AS n FROM proyectos`)[0].n

    await caso('descuento: crear proyecto con 15000 guarda 15000', async () => {
      const p = await core.crearProyectoAction({ nombreProyecto: 'Descuento 15000', clienteId: SEMBRADO.clienteGarcia, descuentoComercial: '15000' })
      assert.equal(Number((await fila(p.id)).descuento_comercial), 15000)
    })

    await caso('descuento: crear proyecto con -5 o 1.5 o texto se rechaza y no crea ninguna fila', async () => {
      const antes = await totalProyectos()
      for (const malo of ['-5', '1.5', 'diez mil']) {
        await assert.rejects(
          () => core.crearProyectoAction({ nombreProyecto: `Descuento ${malo}`, clienteId: SEMBRADO.clienteGarcia, descuentoComercial: malo }),
          /descuentoComercial/,
        )
      }
      assert.equal(await totalProyectos(), antes, 'una entrada inválida no deja fila')
    })

    await caso('descuento: actualizarParametrosFinancierosAction guarda 15000 sin conceptos y rechaza -5 sin cambiar la fila', async () => {
      const p = await nuevoProyecto('Descuento límites')
      await core.actualizarParametrosFinancierosAction(p.id, { descuentoComercial: '15000' })
      assert.equal(Number((await fila(p.id)).descuento_comercial), 15000)
      await assert.rejects(() => core.actualizarParametrosFinancierosAction(p.id, { descuentoComercial: '-5' }), /descuentoComercial/)
      await assert.rejects(() => core.actualizarParametrosFinancierosAction(p.id, { descuentoComercial: '1.5' }), /descuentoComercial/)
      assert.equal(Number((await fila(p.id)).descuento_comercial), 15000, 'un rechazo no cambia el descuento')
    })

    await caso('descuento: con conceptos, un descuento mayor que el subtotal se rechaza y igual o menor se guarda', async () => {
      const p = await nuevoProyecto('Descuento con subtotal')
      const esp = await nuevoEspacio(p.id, 'Cocina')
      await core.crearItemAction({ varianteId: esp.id, catalogoId: null, cantidad: '1', precioUnitario: '20000', nombrePersonalizado: 'Mueble 20000' })
      await assert.rejects(
        () => core.actualizarParametrosFinancierosAction(p.id, { descuentoComercial: '30000' }),
        /no puede superar el subtotal de conceptos/,
      )
      assert.equal(Number((await fila(p.id)).descuento_comercial), 0, 'un descuento mayor que el subtotal no cambia la fila')
      await core.actualizarParametrosFinancierosAction(p.id, { descuentoComercial: '20000' })
      assert.equal(Number((await fila(p.id)).descuento_comercial), 20000, 'igual al subtotal sí se guarda (total 0)')
      await core.actualizarParametrosFinancierosAction(p.id, { descuentoComercial: '15000' })
      assert.equal(Number((await fila(p.id)).descuento_comercial), 15000)
    })

    await caso('descuento: el subtotal usa los montos que llegan en la misma llamada (costos operativos)', async () => {
      const p = await nuevoProyecto('Descuento con costos')
      const esp = await nuevoEspacio(p.id, 'Closet')
      await core.crearItemAction({ varianteId: esp.id, catalogoId: null, cantidad: '1', precioUnitario: '20000', nombrePersonalizado: 'Closet 20000' })
      // Subtotal = 20000 de ítems + 5000 de costos operativos que llegan en esta misma llamada.
      await assert.rejects(
        () => core.actualizarParametrosFinancierosAction(p.id, { costosOperativos: '5000', descuentoComercial: '25001' }),
        /no puede superar el subtotal de conceptos/,
      )
      await core.actualizarParametrosFinancierosAction(p.id, { costosOperativos: '5000', descuentoComercial: '25000' })
      assert.equal(Number((await fila(p.id)).descuento_comercial), 25000)
    })

    await caso('descuento: un ítem anulado no cuenta en el subtotal', async () => {
      const p = await nuevoProyecto('Descuento ítem anulado')
      const esp = await nuevoEspacio(p.id, 'Biblioteca')
      await core.crearItemAction({ varianteId: esp.id, catalogoId: null, cantidad: '1', precioUnitario: '20000', nombrePersonalizado: 'Biblioteca' })
      const anulado = await core.crearItemAction({ varianteId: esp.id, catalogoId: null, cantidad: '1', precioUnitario: '10000', nombrePersonalizado: 'Anulado' })
      await core.actualizarItemAction(anulado.id, { anulado: true })
      // Subtotal = 20000 (el anulado de 10000 no cuenta): 25000 se rechaza, 20000 se guarda.
      await assert.rejects(() => core.actualizarParametrosFinancierosAction(p.id, { descuentoComercial: '25000' }), /no puede superar/)
      await core.actualizarParametrosFinancierosAction(p.id, { descuentoComercial: '20000' })
      assert.equal(Number((await fila(p.id)).descuento_comercial), 20000)
    })

    await caso('edición: una clave no editable se rechaza aunque venga junto a campos válidos (sin escritura parcial)', async () => {
      const p = await nuevoProyecto('Edición mixta')
      await assert.rejects(
        () => core.actualizarProyectoAction(p.id, comoEdicion({ nombreProyecto: 'No debe quedar', ajusteArbitrario: '1' })),
        /ajusteArbitrario/,
      )
      assert.equal((await fila(p.id)).nombre_proyecto, 'Edición mixta', 'el nombre no se escribió')
    })

    await caso('edición: los seis campos que edita la pantalla se escriben y el estado no cambia', async () => {
      const p = await nuevoProyecto('Edición pantalla')
      const r = await core.actualizarProyectoAction(p.id, {
        nombreProyecto: 'Nombre pantalla',
        clienteId: SEMBRADO.clienteGarcia,
        tipoProyecto: 'producto_fijo',
        direccionObra: 'Calle 1',
        descripcionSemantica: 'Cocina',
        diasEntregaEstimados: 30,
      })
      assert.equal(r?.nombreProyecto, 'Nombre pantalla')
      assert.equal(r?.clienteId, SEMBRADO.clienteGarcia)
      assert.equal(r?.tipoProyecto, 'producto_fijo')
      assert.equal(r?.direccionObra, 'Calle 1')
      assert.equal(r?.descripcionSemantica, 'Cocina')
      assert.equal(r?.diasEntregaEstimados, 30)
      assert.equal(r?.estado, 'activa')
    })

    // ── Alta de cotización (corrección 1): el estado inicial lo fija el servidor ──
    await caso('crear: sin estado nace en activa; un estado distinto de activa se rechaza', async () => {
      const p = await core.crearProyectoAction({ nombreProyecto: 'Alta sin estado', clienteId: SEMBRADO.clienteGarcia })
      assert.equal(p.estado, 'activa')
      await assert.rejects(
        () => core.crearProyectoAction(comoCrear({ nombreProyecto: 'Alta enviada', clienteId: SEMBRADO.clienteGarcia, estado: 'enviada' })),
        /siempre "activa"/,
      )
      // Payload encolado sin conexión antes del cambio: 'activa' explícita se tolera.
      const q = await core.crearProyectoAction(comoCrear({ nombreProyecto: 'Alta activa', clienteId: SEMBRADO.clienteGarcia, estado: 'activa' }))
      assert.equal(q.estado, 'activa')
    })

    // ── Espacios: variantes y grupos (duplicar, marcar activa, idempotencia DEC-7) ──
    await caso('duplicar en blanco dentro del mismo espacio: la variante nueva no nace activa y la original sigue activa', async () => {
      const p = await nuevoProyecto('Duplicar blanco')
      const orig = await nuevoEspacio(p.id, 'Cocina')
      const copia = await core.duplicarEspacioAction(orig.id, { vacio: true })
      assert.equal(copia?.activa, false)
      const [origenFila] = await raw<{ activa: boolean }[]>`SELECT activa FROM espacio_variantes WHERE id = ${orig.id}`
      assert.equal(origenFila.activa, true)
    })

    await caso('duplicar como grupo nuevo (nuevoNombreEspacio) crea un espacio independiente y activo', async () => {
      const p = await nuevoProyecto('Grupo nuevo')
      const orig = await nuevoEspacio(p.id, 'Cocina')
      const grupo = await core.duplicarEspacioAction(orig.id, { vacio: true, nuevoNombreEspacio: 'Cocina (copia)' })
      assert.equal(grupo?.nombreEspacio, 'Cocina (copia)')
      assert.equal(grupo?.activa, true)
    })

    await caso('duplicar clonado copia los ítems de la variante con ids independientes', async () => {
      const p = await nuevoProyecto('Duplicar clonado')
      const orig = await nuevoEspacio(p.id, 'Cocina')
      await core.crearItemAction({ varianteId: orig.id, catalogoId: null, cantidad: '2', precioUnitario: '1000' })
      await core.crearItemAction({ varianteId: orig.id, catalogoId: null, cantidad: '1', precioUnitario: '500' })
      const copia = await core.duplicarEspacioAction(orig.id, { vacio: false })
      assert.ok(copia)
      const clonados = await raw<{ id: string }[]>`SELECT id FROM items_variante WHERE variante_id = ${copia!.id}`
      const originales = await raw<{ id: string }[]>`SELECT id FROM items_variante WHERE variante_id = ${orig.id}`
      assert.equal(clonados.length, 2, 'se clonan los ítems de la variante origen')
      assert.equal(clonados.filter((c) => originales.some((o) => o.id === c.id)).length, 0, 'los clones no comparten id con el origen')
    })

    await caso('marcarActiva: activa la variante objetivo y desactiva a las demás del mismo espacio', async () => {
      const p = await nuevoProyecto('Marcar activa')
      const a = await nuevoEspacio(p.id, 'Baño')
      const b = (await core.duplicarEspacioAction(a.id, { vacio: true }))!
      assert.equal(b.activa, false)
      await core.marcarActivaEspacioAction(b.id)
      const filas = await raw<{ id: string; activa: boolean }[]>`SELECT id, activa FROM espacio_variantes WHERE proyecto_id = ${p.id} AND nombre_espacio = 'Baño'`
      assert.equal(filas.find((f) => f.id === a.id)?.activa, false)
      assert.equal(filas.find((f) => f.id === b.id)?.activa, true)
    })

    await caso('crear espacio con el mismo id dos veces (DEC-7) deja una sola fila', async () => {
      const p = await nuevoProyecto('Idempotencia espacio')
      const id = randomUUID()
      const a = await core.crearEspacioAction({ id, proyectoId: p.id, nombreEspacio: 'Cocina' })
      const b = await core.crearEspacioAction({ id, proyectoId: p.id, nombreEspacio: 'Cocina' })
      assert.equal(a.id, id)
      assert.equal(b.id, id)
      const [{ n }] = await raw<{ n: number }[]>`SELECT count(*)::int AS n FROM espacio_variantes WHERE id = ${id}`
      assert.equal(n, 1)
    })

    // ── Ítems: total de línea, idempotencia (DEC-1), borrado con y sin contrato ──
    await caso('totalLinea = cantidad x precio al crear y se re-deriva al cambiar la cantidad', async () => {
      const p = await nuevoProyecto('Total de línea')
      const esp = await nuevoEspacio(p.id, 'Cocina')
      const item = await core.crearItemAction({ varianteId: esp.id, catalogoId: null, cantidad: '3', precioUnitario: '450000' })
      assert.equal(Number(item.totalLinea), 1350000)
      const actualizado = await core.actualizarItemAction(item.id, { cantidad: '5' })
      assert.equal(Number(actualizado?.totalLinea), 2250000)
    })

    await caso('crear ítem con el mismo id dos veces (DEC-1) no sobrescribe ni duplica la línea', async () => {
      const p = await nuevoProyecto('Idempotencia ítem')
      const esp = await nuevoEspacio(p.id, 'Cocina')
      const id = randomUUID()
      const a = await core.crearItemAction({ id, varianteId: esp.id, catalogoId: null, cantidad: '1', precioUnitario: '1000' })
      const b = await core.crearItemAction({ id, varianteId: esp.id, catalogoId: null, cantidad: '2', precioUnitario: '1000' })
      assert.equal(a.id, id)
      assert.equal(Number(b.cantidad), 1, 'el reintento devuelve la fila existente')
      const [{ n }] = await raw<{ n: number }[]>`SELECT count(*)::int AS n FROM items_variante WHERE variante_id = ${esp.id}`
      assert.equal(n, 1)
    })

    await caso('eliminar ítem en borrador lo borra; con contrato emitido queda anulado (trazabilidad)', async () => {
      const p = await nuevoProyecto('Borrado de ítems')
      const esp = await nuevoEspacio(p.id, 'Cocina')
      const enBorrador = await core.crearItemAction({ varianteId: esp.id, catalogoId: null, cantidad: '1', precioUnitario: '1000' })
      assert.equal(await core.eliminarItemAction(enBorrador.id), true)
      const [{ n: borrados }] = await raw<{ n: number }[]>`SELECT count(*)::int AS n FROM items_variante WHERE id = ${enBorrador.id}`
      assert.equal(borrados, 0)

      const conContrato = await nuevoProyecto('Con contrato con ítems')
      const espC = await nuevoEspacio(conContrato.id, 'Cocina')
      const item = await core.crearItemAction({ varianteId: espC.id, catalogoId: null, cantidad: '1', precioUnitario: '1000' })
      await crearContratoValido(conContrato.id, 'CTR-ITEM-1', { valorTotal: '1000' })
      assert.equal(await core.eliminarItemAction(item.id), true)
      const [fila] = await raw<{ anulado: boolean }[]>`SELECT anulado FROM items_variante WHERE id = ${item.id}`
      assert.equal(fila?.anulado, true)
    })

    // ── Acabados por espacio (reemplazo completo, no acumulado) ──
    await caso('reemplazarAcabadosEspacio: crea los acabados en orden y una segunda llamada reemplaza por completo', async () => {
      const [a, b] = await raw<{ id: string }[]>`INSERT INTO catalogo_acabados (nombre) VALUES ('Blanco ártico'), ('Roble') RETURNING id`
      const p = await nuevoProyecto('Acabados')
      const esp = await nuevoEspacio(p.id, 'Cocina')
      const primera = await core.reemplazarAcabadosEspacioAction(esp.id, [
        { acabadoId: a.id, descripcionUso: 'Fachadas módulo superior' },
        { acabadoId: b.id, descripcionUso: 'Mesón de isla' },
      ])
      assert.equal(primera.length, 2)
      const leidos = await raw<{ acabado_id: string; descripcion_uso: string; orden: number }[]>`
        SELECT acabado_id, descripcion_uso, orden FROM espacio_variante_acabados WHERE espacio_variante_id = ${esp.id} ORDER BY orden`
      assert.deepEqual(leidos.map((l) => [l.acabado_id, l.descripcion_uso, l.orden]), [[a.id, 'Fachadas módulo superior', 0], [b.id, 'Mesón de isla', 1]])

      await core.reemplazarAcabadosEspacioAction(esp.id, [{ acabadoId: a.id, descripcionUso: 'Solo fachadas ahora' }])
      const tras = await raw<{ descripcion_uso: string }[]>`SELECT descripcion_uso FROM espacio_variante_acabados WHERE espacio_variante_id = ${esp.id}`
      assert.deepEqual(tras.map((t) => t.descripcion_uso), ['Solo fachadas ahora'], 'no acumula')
    })

    // ── Contratos y plan de pagos (crear/actualizarContratoAction) ──
    await caso('actualizar contrato: edita el encabezado y reemplaza el plan de pagos en la misma fila', async () => {
      const p = await nuevoProyecto('Contrato editable')
      const c = await crearContratoValido(p.id, 'CTR-EDIT-1', { valorTotal: '1000', plazoEjecucionTexto: '4 a 5' })
      const act = await core.actualizarContratoAction(c.id, datosContratoValidos({
        valorTotal: '1500', plazoEjecucionTexto: '6 a 7',
        hitos: [{ tipo: 'percentage', monto: '30', razon: 'Anticipo nuevo' }, { tipo: 'percentage', monto: '70', razon: 'Entrega nueva' }],
      }))
      assert.equal(act?.id, c.id, 'misma fila: no se crea otro contrato')
      assert.equal(Number(act?.valorTotal), 1500)
      assert.equal(act?.plazoEjecucionTexto, '6 a 7')
      const hitos = await raw<{ orden: number; razon: string }[]>`SELECT orden, razon FROM hitos_pago WHERE contrato_id = ${c.id} ORDER BY orden`
      assert.deepEqual(hitos.map((h) => [h.orden, h.razon]), [[1, 'Anticipo nuevo'], [2, 'Entrega nueva']])
    })

    await caso('quitar un hito del medio del plan de pagos renumera los siguientes sin huecos', async () => {
      const p = await nuevoProyecto('Renumeración')
      const c = await crearContratoValido(p.id, 'CTR-RENUM-1', {
        valorTotal: '1000',
        hitos: [{ tipo: 'percentage', monto: '30', razon: 'A' }, { tipo: 'percentage', monto: '30', razon: 'B' }, { tipo: 'percentage', monto: '40', razon: 'C' }],
      })
      await core.actualizarContratoAction(c.id, datosContratoValidos({
        valorTotal: '1000',
        hitos: [{ tipo: 'percentage', monto: '60', razon: 'A' }, { tipo: 'percentage', monto: '40', razon: 'C' }],
      }))
      const hitos = await raw<{ orden: number; razon: string }[]>`SELECT orden, razon FROM hitos_pago WHERE contrato_id = ${c.id} ORDER BY orden`
      assert.deepEqual(hitos.map((h) => [h.orden, h.razon]), [[1, 'A'], [2, 'C']])
    })

    await caso('actualizar contrato sin `hitos` no toca el plan de pagos; id inexistente devuelve null', async () => {
      const p = await nuevoProyecto('Sin hitos en edición')
      const c = await crearContratoValido(p.id, 'CTR-NOH-1', { valorTotal: '1000' })
      const act = await core.actualizarContratoAction(c.id, datosContratoValidos({ valorTotal: '2000', hitos: undefined }))
      assert.equal(Number(act?.valorTotal), 2000)
      const [{ n }] = await raw<{ n: number }[]>`SELECT count(*)::int AS n FROM hitos_pago WHERE contrato_id = ${c.id}`
      assert.equal(n, 2, 'los hitos sobreviven a la edición sin plan de pagos')
      assert.equal(await core.actualizarContratoAction(randomUUID(), { valorTotal: '1' }), null)
    })

    // ── Validación del contrato en el servidor (corrección 2): la misma regla que la pantalla ──
    const contratosDe = async (proyectoId: string) =>
      (await raw<{ n: number }[]>`SELECT count(*)::int AS n FROM contratos WHERE proyecto_id = ${proyectoId}`)[0].n
    const hitosDe = (contratoId: string) =>
      raw<{ monto_o_porcentaje: string }[]>`SELECT monto_o_porcentaje FROM hitos_pago WHERE contrato_id = ${contratoId} ORDER BY orden`

    await caso('crear contrato con 0 hitos se rechaza y no deja fila', async () => {
      const p = await nuevoProyecto('Contrato sin hitos')
      await assert.rejects(() => crearContratoValido(p.id, 'CTR-V-0', { hitos: [] }), /al menos 2 hitos/)
      assert.equal(await contratosDe(p.id), 0)
    })

    await caso('crear contrato con hitos por porcentaje que suman 90 se rechaza', async () => {
      const p = await nuevoProyecto('Contrato suma 90')
      await assert.rejects(
        () => crearContratoValido(p.id, 'CTR-V-90', { hitos: [{ tipo: 'percentage', monto: '50', razon: 'A' }, { tipo: 'percentage', monto: '40', razon: 'B' }] }),
        /suma de los hitos por porcentaje es 90\.00% y tiene que ser 100%/,
      )
      assert.equal(await contratosDe(p.id), 0)
    })

    await caso('crear contrato sin fecha de entrega, sin anexo o sin plazo se rechaza nombrando el requisito', async () => {
      const p = await nuevoProyecto('Contrato incompleto')
      await assert.rejects(() => crearContratoValido(p.id, 'CTR-V-F', { fechaEntregaMaxima: null }), /Falta la fecha de entrega/)
      await assert.rejects(() => crearContratoValido(p.id, 'CTR-V-A', { anexoPropuestaIdentificacion: '  ' }), /Falta identificar el Anexo 1/)
      await assert.rejects(() => crearContratoValido(p.id, 'CTR-V-P', { plazoSemanas: null }), /plazo tiene que ser/)
      assert.equal(await contratosDe(p.id), 0)
    })

    await caso('crear contrato sobre un proyecto sin cliente vinculado ni nombre se rechaza', async () => {
      const sinCliente = await core.crearProyectoAction({ nombreProyecto: 'Contrato sin cliente' })
      await assert.rejects(() => crearContratoValido(sinCliente.id, 'CTR-V-C'), /Elegí un cliente/)
      assert.equal(await contratosDe(sinCliente.id), 0)
    })

    await caso('crear contrato completo pasa y deja sus dos hitos', async () => {
      const p = await nuevoProyecto('Contrato válido')
      const c = await crearContratoValido(p.id, 'CTR-V-OK')
      assert.equal(c.proyectoId, p.id)
      assert.equal(await contratosDe(p.id), 1)
      assert.deepEqual((await hitosDe(c.id)).map((h) => Number(h.monto_o_porcentaje)), [50, 50])
    })

    await caso('editar a 0 hitos se rechaza y el contrato conserva su encabezado y su plan (sin escritura parcial)', async () => {
      const p = await nuevoProyecto('Edición rechazada')
      const c = await crearContratoValido(p.id, 'CTR-V-ED', { valorTotal: '1000' })
      await assert.rejects(() => core.actualizarContratoAction(c.id, datosContratoValidos({ valorTotal: '9999999', hitos: [] })), /al menos 2 hitos/)
      const [fila] = await raw<{ valor_total: string }[]>`SELECT valor_total FROM contratos WHERE id = ${c.id}`
      assert.equal(Number(fila.valor_total), 1000, 'el encabezado no cambió')
      assert.equal((await hitosDe(c.id)).length, 2, 'el plan de pagos no se borró')
    })

    await caso('editar sin hitos valida contra el plan que ya existe: pasa si está completo, se rechaza si falta la fecha', async () => {
      const p = await nuevoProyecto('Edición contra plan')
      const c = await crearContratoValido(p.id, 'CTR-V-EP', { valorTotal: '1000' })
      const ok = await core.actualizarContratoAction(c.id, datosContratoValidos({ valorTotal: '1200000', hitos: undefined }))
      assert.equal(Number(ok?.valorTotal), 1200000)
      await assert.rejects(
        () => core.actualizarContratoAction(c.id, datosContratoValidos({ hitos: undefined, fechaEntregaMaxima: null })),
        /Falta la fecha de entrega/,
      )
    })

    console.log(`\n${pasadas} reglas del cotizador OK.`)
  } finally {
    await acciones?.cerrar()
    await raw.end()
    await base.destruir()
  }
}

main().catch((e) => {
  console.error('FAIL reglas-cotizador\n', e instanceof Error ? e.message : e)
  process.exit(1)
})
