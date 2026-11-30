// Integración del núcleo lib/ops y de la migración 0041 (plan M1, F2) contra base efímera.
// Correr: npm run test:integracion   (o PRUEBA_INT_DATABASE_URL=... npx tsx lib/db/__pruebas__/ops.integracion.ts)
// Usa la línea base real y las migraciones de drizzle/v3/nuevas (incluida la 0041). Nunca producción.

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import postgres from 'postgres'
import { drizzle } from 'drizzle-orm/postgres-js'
import { crearBaseEfimera, DIR_NUEVAS, verificarUrlSegura } from './base-efimera'
import * as schema from '../schema'
import type { SesionEmpleado } from '../../auth/session'
import { ejecutar, type DepsOps } from '../../ops/ejecutar'
import { cancelar, confirmar, type DepsEscrituras } from '../../ops/escrituras'
import { repositorioPropuestasDrizzle, repositorioProcedenciaDrizzle } from '../../ops/repositorio'
import { ConflictoEstado, ProcedenciaInvalida } from '../../ops/errores'
import { configurarPrueba } from '../../ops/__pruebas__/configurar'
import { CONTADORES_PRUEBA, ID_CLIENTE_PRUEBA } from '../../ops/__pruebas__/operaciones-prueba'
import { crearRepositorioLimiteMcp } from '../../mcp/repositorio-limite'

const SUITE = 'ops'
const MARCA = `PRUEBA-INT-${SUITE}-`
const ops = configurarPrueba()

async function main() {
  verificarUrlSegura(process.env.PRUEBA_INT_DATABASE_URL)
  const base = await crearBaseEfimera(SUITE)
  const cliente = postgres(base.url, { prepare: false, max: 1 })
  const db = drizzle(cliente, { schema })
  try {
    // 1) La migración 0041 dejó las tablas y columnas de control.
    const columnas = await cliente<{ tabla: string; columna: string }[]>`
      SELECT table_name AS tabla, column_name AS columna FROM information_schema.columns
      WHERE table_schema = 'public' AND (
        (table_name = 'tokens_mcp' AND column_name IN ('expira_en', 'dominios'))
        OR table_name IN ('procedencia_asistente', 'limite_uso_mcp'))`
    const existe = (tabla: string, columna: string) => columnas.some((c) => c.tabla === tabla && c.columna === columna)
    assert.ok(existe('tokens_mcp', 'expira_en'), 'tokens_mcp.expira_en existe')
    assert.ok(existe('tokens_mcp', 'dominios'), 'tokens_mcp.dominios existe')
    assert.ok(columnas.some((c) => c.tabla === 'procedencia_asistente' && c.columna === 'vence_en'), 'procedencia_asistente existe')
    assert.ok(columnas.some((c) => c.tabla === 'limite_uso_mcp' && c.columna === 'cuenta'), 'limite_uso_mcp existe')
    console.log('ok   0041: tablas y columnas de control existen')

    // 2) Idempotencia: reaplicar la 0041 completa no falla y no cambia el esquema.
    const archivo = readFileSync(join(DIR_NUEVAS, '0041_control_mcp.sql'), 'utf8')
    await cliente.unsafe(archivo)
    await cliente.unsafe(archivo)
    console.log('ok   0041: reaplicar dos veces no falla')

    // 3) Un token nuevo recibe vencimiento de 90 días por defecto de la base.
    const [usuario] = await cliente<{ id: string }[]>`
      INSERT INTO usuarios (email, tipo, rol_empleado, nombre)
      VALUES (${MARCA + 'u@prueba.test'}, 'empleado', 'comercial', ${MARCA + 'Usuario'}) RETURNING id`
    const [token] = await cliente<{ id: string; dias: number }[]>`
      INSERT INTO tokens_mcp (usuario_id, etiqueta, hash)
      VALUES (${usuario.id}, ${MARCA + 'token'}, ${MARCA + 'hash'}) RETURNING id,
        EXTRACT(EPOCH FROM (expira_en - creado_en)) / 86400 AS dias`
    assert.ok(Math.abs(Number(token.dias) - 90) < 0.01, `vence a 90 días, no a ${token.dias}`)
    console.log('ok   0041: token nuevo vence a 90 días')

    // 4) Límite por minuto: la petición 61 de la misma ventana cuenta 61; otra ventana empieza en 1.
    const limite = crearRepositorioLimiteMcp(db)
    const ventana = new Date('2026-11-29T12:00:00.000Z')
    let conteo = 0
    for (let i = 0; i < 61; i++) conteo = await limite.incrementar(token.id, ventana)
    assert.equal(conteo, 61)
    assert.equal(await limite.incrementar(token.id, new Date('2026-11-29T12:01:00.000Z')), 1)
    console.log('ok   límite: 61 peticiones en la ventana; la siguiente ventana empieza en 1')

    // 5) Ciclo de escritura contra base real.
    const [conv] = await cliente<{ id: string }[]>`INSERT INTO conversaciones_asistente (usuario_id) VALUES (${usuario.id}) RETURNING id`
    const sesion: SesionEmpleado = { usuarioId: usuario.id, personaId: null, nombre: 'Prueba', email: MARCA + 'u@prueba.test', rol: 'comercial' }
    const deps: DepsOps = {
      operaciones: ops,
      ex: db,
      transaccion: (fn) => db.transaction(fn),
      ahora: () => new Date(),
      propuestas: repositorioPropuestasDrizzle,
      procedencia: repositorioProcedenciaDrizzle,
    }
    const escritura: DepsEscrituras = {
      repo: repositorioPropuestasDrizzle,
      procedencia: repositorioProcedenciaDrizzle,
      ex: db,
      transaccion: (fn) => db.transaction(fn),
      ahora: () => new Date(),
      operaciones: ops,
    }

    // 5a) Búsqueda: deja procedencia en la tabla propia.
    const busqueda = await ejecutar('prueba.buscar', { texto: 'PRUEBA' }, { sesion, superficie: 'chat' }, deps)
    assert.equal(busqueda.tipo, 'lectura')
    const [proc] = await cliente<{ n: number }[]>`
      SELECT count(*)::int AS n FROM procedencia_asistente
      WHERE usuario_id = ${usuario.id} AND tipo = 'clientes' AND valor = ${ID_CLIENTE_PRUEBA}`
    assert.equal(proc.n, 1, 'la búsqueda escribe una fila de procedencia')
    console.log('ok   lectura: procedencia escrita en procedencia_asistente')

    // 5b) Proponer: propuesta pendiente en propuestas_asistente, vence a las 48 h.
    const propuesta = await ejecutar('prueba.nota', { clienteId: ID_CLIENTE_PRUEBA, texto: 'llamar mañana' }, { sesion, superficie: 'chat', conversacionId: conv.id }, deps)
    if (propuesta.tipo !== 'escritura') throw new Error('se esperaba escritura')
    const [fila] = await cliente<{ estado: string; horas: number }[]>`
      SELECT estado::text AS estado, EXTRACT(EPOCH FROM (vence_en - creada_en)) / 3600 AS horas
      FROM propuestas_asistente WHERE id = ${propuesta.propuestaId}`
    assert.equal(fila.estado, 'pendiente')
    assert.ok(Math.abs(Number(fila.horas) - 48) < 0.01, `vence a 48 h, no a ${fila.horas}`)
    console.log('ok   proponer: pendiente y vence a las 48 h')

    // 5c) Confirmar aplica una vez; la segunda no hace nada.
    const aplicarAntes = CONTADORES_PRUEBA.aplicar
    const primera = await confirmar(propuesta.propuestaId, sesion, 'chat', escritura)
    const segunda = await confirmar(propuesta.propuestaId, sesion, 'chat', escritura)
    assert.equal(primera.sinCambios, false)
    assert.equal(segunda.sinCambios, true)
    assert.equal(CONTADORES_PRUEBA.aplicar - aplicarAntes, 1, 'aplicar corre una sola vez')
    const [ejecutada] = await cliente<{ estado: string }[]>`SELECT estado::text AS estado FROM propuestas_asistente WHERE id = ${propuesta.propuestaId}`
    assert.equal(ejecutada.estado, 'ejecutada')
    console.log('ok   confirmar: aplica una vez, segunda confirmación idempotente')

    // 5d) Una ejecutada no se cancela.
    await assert.rejects(cancelar(propuesta.propuestaId, sesion, escritura), ConflictoEstado)
    console.log('ok   cancelar: una propuesta ejecutada da conflicto')

    // 5e) Cancelar una pendiente la deja cancelada en la base.
    const otra = await ejecutar('prueba.nota', { clienteId: ID_CLIENTE_PRUEBA, texto: 'otra' }, { sesion, superficie: 'chat', conversacionId: conv.id }, deps)
    if (otra.tipo !== 'escritura') throw new Error('se esperaba escritura')
    await cancelar(otra.propuestaId, sesion, escritura)
    const [cancelada] = await cliente<{ estado: string }[]>`SELECT estado::text AS estado FROM propuestas_asistente WHERE id = ${otra.propuestaId}`
    assert.equal(cancelada.estado, 'cancelada')
    console.log('ok   cancelar: pendiente pasa a cancelada en la base')

    // 5f) Si aplicar falla, la transacción revierte y la propuesta queda fallida.
    const mala = await ejecutar('prueba.nota', { clienteId: ID_CLIENTE_PRUEBA, texto: 'FALLA' }, { sesion, superficie: 'chat', conversacionId: conv.id }, deps)
    if (mala.tipo !== 'escritura') throw new Error('se esperaba escritura')
    await assert.rejects(confirmar(mala.propuestaId, sesion, 'chat', escritura), /falla de prueba/)
    const [fallida] = await cliente<{ estado: string }[]>`SELECT estado::text AS estado FROM propuestas_asistente WHERE id = ${mala.propuestaId}`
    assert.equal(fallida.estado, 'fallida')
    console.log('ok   confirmar: si aplicar falla, la propuesta queda fallida')

    // 5g) Procedencia vencida: el id existe en la tabla pero ya no está vigente → no se propone.
    const vencido = '0a0a0a0a-0000-4000-8000-00000000c999'
    await cliente`
      INSERT INTO procedencia_asistente (usuario_id, tipo, valor, creado_en, vence_en)
      VALUES (${usuario.id}, 'clientes', ${vencido}, now() - interval '2 hours', now() - interval '1 hour')`
    await assert.rejects(
      ejecutar('prueba.nota', { clienteId: vencido, texto: 'tarde' }, { sesion, superficie: 'chat', conversacionId: conv.id }, deps),
      ProcedenciaInvalida,
    )
    const [sinNueva] = await cliente<{ n: number }[]>`SELECT count(*)::int AS n FROM propuestas_asistente WHERE conversacion_id = ${conv.id} AND entrada->>'texto' = 'tarde'`
    assert.equal(sinNueva.n, 0, 'con procedencia vencida no se crea propuesta')
    console.log('ok   procedencia vencida: la escritura no se propone')

    console.log(`base ${base.nombre} lista; cierre tras las pruebas`)
  } finally {
    await cliente.end()
    await base.destruir()
    console.log(`base ${base.nombre} destruida`)
  }
}

main().catch((e) => {
  console.error('FAIL ops\n', e instanceof Error ? e.message : e)
  process.exit(1)
})
