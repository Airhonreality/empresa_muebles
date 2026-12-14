// Maestros declarativos (plan M4) contra base efímera: proveedores (flujo completo), catalogo.producto_crear
// (solo admin en chat y mcp; propuesta; precio obligatorio) y entrada inválida / permiso denegado sin escrituras.
// Correr: npm run test:integracion (lo orquesta scripts/test-integracion.ts).
import assert from 'node:assert/strict'
import postgres from 'postgres'
import { drizzle } from 'drizzle-orm/postgres-js'
import { eq } from 'drizzle-orm'
import * as schema from '../schema'
import * as s from '../schema'
import { crearBaseEfimera, verificarUrlSegura } from './base-efimera'
import { SEMBRADO, sembrar } from './m2-datos'
import type { SesionEmpleado } from '../../auth/session'
import { conPermisosRestringidos } from '../../asistente/__pruebas__/prueba-permisos'
import { ejecutar, type DepsOps } from '../../ops/ejecutar'
import { OPERACIONES } from '../../ops/registro'
import { repositorioPropuestasDrizzle, repositorioProcedenciaDrizzle } from '../../ops/repositorio'
import { EntradaInvalida, NoAutorizado, NoEncontrado } from '../../ops/errores'
import { esSkuAutogenerado } from '../../data/skus'

const AHORA = new Date('2026-11-29T15:00:00.000Z')
const ADMIN: SesionEmpleado = { usuarioId: SEMBRADO.usuario, personaId: null, nombre: 'Prueba M4', email: 'm2-admin@prueba.test', rol: 'admin' }
const COMERCIAL: SesionEmpleado = { ...ADMIN, rol: 'comercial' }

async function main() {
  const base = await crearBaseEfimera('m4maestros')
  const raw = postgres(verificarUrlSegura(base.url), { prepare: false, max: 1 })
  try {
    await sembrar(raw)
    const ex = drizzle(raw, { schema })
    const deps: DepsOps = {
      ex,
      transaccion: (fn) => ex.transaction(fn),
      ahora: () => AHORA,
      propuestas: repositorioPropuestasDrizzle,
      procedencia: repositorioProcedenciaDrizzle,
      operaciones: OPERACIONES,
    }
    const contar = async (tabla: 'propuestas_asistente' | 'proveedores' | 'productos_catalogo') => {
      const [f] = await raw.unsafe<{ n: number }[]>(`SELECT count(*)::int AS n FROM ${tabla}`)
      return f.n
    }
    const proponer = (nombre: string, entrada: unknown, sesion = ADMIN, superficie: 'chat' | 'mcp' = 'chat') =>
      ejecutar(nombre, entrada, { sesion, superficie, conversacionId: SEMBRADO.conversacion }, deps)
    const confirmar = (propuestaId: string) =>
      ejecutar('propuestas.confirmar', { id: propuestaId }, { sesion: ADMIN, superficie: 'mcp' }, deps)

    // ---- Proveedores: proponer -> confirmar -> fila por id -> buscar sin acentos ----
    const pv = await proponer('proveedores.crear', { nombre: 'Herrajes Peñalosa', nit: '900123456-1', ciudad: 'Bogotá', email: 'ventas@prueba.test' })
    assert.equal(pv.tipo, 'escritura')
    assert.equal(await contar('proveedores'), 0, 'proponer no escribe proveedores')
    const confPv = await confirmar((pv as { propuestaId: string }).propuestaId)
    const proveedorId = (confPv as { salida: { resultado: { proveedorId: string } } }).salida.resultado.proveedorId
    assert.ok(proveedorId, 'la confirmación devuelve el proveedorId')
    const [fila] = await ex.select().from(s.proveedores).where(eq(s.proveedores.id, proveedorId))
    assert.equal(fila?.nombre, 'Herrajes Peñalosa', 'fila por id: nombre')
    assert.equal(fila?.nit, '900123456-1', 'fila por id: NIT')
    console.log('ok   proveedores.crear: proponer no escribe; confirmar inserta la fila por id')

    const encontrado = await ejecutar('proveedores.buscar', { texto: 'herrajes penalosa' }, { sesion: ADMIN, superficie: 'chat' }, deps)
    const ids = (encontrado as { salida: { resultados: Array<{ id: string }> } }).salida.resultados.map((r) => r.id)
    assert.ok(ids.includes(proveedorId), 'buscar "herrajes penalosa" (sin acentos) encuentra el proveedor')
    const porId = await ejecutar('proveedores.consultar', { id: proveedorId }, { sesion: ADMIN, superficie: 'chat' }, deps)
    assert.equal((porId as { salida: { etiqueta: string } }).salida.etiqueta, 'Herrajes Peñalosa (900123456-1)')
    console.log('ok   proveedores.buscar encuentra por nombre sin acentos; consultar devuelve la fila por id')

    // Confirmar dos veces no duplica.
    const otraVez = await confirmar((pv as { propuestaId: string }).propuestaId)
    assert.equal((otraVez as { salida: { sinCambios: boolean } }).salida.sinCambios, true)
    assert.equal(await contar('proveedores'), 1, 'confirmar dos veces: una sola fila')
    console.log('ok   proveedores.crear: confirmar dos veces no duplica')

    // Entrada inválida no escribe ni propone.
    const propAntes = await contar('propuestas_asistente')
    await assert.rejects(proponer('proveedores.crear', { nombre: '   ' }), EntradaInvalida)
    assert.equal(await contar('proveedores'), 1)
    assert.equal(await contar('propuestas_asistente'), propAntes, 'entrada inválida: ninguna propuesta')
    console.log('ok   proveedores.crear: entrada inválida no escribe ni propone')

    // Permiso denegado: no se propone nada.
    await conPermisosRestringidos(ADMIN.rol, [], async () => {
      await assert.rejects(proponer('proveedores.crear', { nombre: 'Sin permiso' }), NoAutorizado)
    })
    assert.equal(await contar('propuestas_asistente'), propAntes, 'permiso denegado: ninguna propuesta')
    console.log('ok   proveedores.crear: permiso denegado no propone')

    // ---- catalogo.producto_crear: solo admin, en chat y mcp ----
    const datosProducto = { descripcion: 'Tablero melamina roble 18mm', unidadMedida: 'm2', categoriaComercial: 'Tableros', precioPublico: '52000', precioDirecto: '40000' }

    const adminChat = await proponer('catalogo.producto_crear', datosProducto)
    assert.equal(adminChat.tipo, 'escritura')
    assert.equal(await contar('productos_catalogo'), 3, 'proponer no escribe productos (3 sembrados)')
    const confProd = await confirmar((adminChat as { propuestaId: string }).propuestaId)
    const productoId = (confProd as { salida: { resultado: { productoId: string } } }).salida.resultado.productoId
    const [prod] = await ex.select().from(s.productosCatalogo).where(eq(s.productosCatalogo.id, productoId))
    assert.equal(prod?.descripcion, 'Tablero melamina roble 18mm')
    assert.equal(Number(prod?.precioPublico), 52000)
    assert.equal(Number(prod?.precioDirecto), 40000)
    assert.equal(prod?.publicadoWeb, false)
    assert.ok(esSkuAutogenerado(prod!.sku), `sku autogenerado: ${prod?.sku}`)
    console.log(`ok   catalogo.producto_crear (chat): proponer no escribe; confirmar inserta por id (sku ${prod?.sku})`)

    const reconfirma = await confirmar((adminChat as { propuestaId: string }).propuestaId)
    assert.equal((reconfirma as { salida: { sinCambios: boolean } }).salida.sinCambios, true)
    assert.equal(await contar('productos_catalogo'), 4, 'confirmar dos veces: un solo producto nuevo')

    const adminMcp = await proponer('catalogo.producto_crear', { descripcion: 'Bisagra de cierre lento', precioPublico: '4200' }, ADMIN, 'mcp')
    assert.equal(adminMcp.tipo, 'escritura', 'admin en mcp: propuesta')

    // Comercial: denegado en chat y mcp (la operación se trata como inexistente para él).
    const propAntesProd = await contar('propuestas_asistente')
    // Desde la matriz real (807ffb9f) el comercial no tiene catalogo:escribir: la respuesta es NoAutorizado.
    await assert.rejects(proponer('catalogo.producto_crear', datosProducto, COMERCIAL, 'chat'), NoAutorizado)
    await assert.rejects(proponer('catalogo.producto_crear', datosProducto, COMERCIAL, 'mcp'), NoAutorizado)
    // Admin desde la interfaz: superficie no declarada, no se expone.
    await assert.rejects(ejecutar('catalogo.producto_crear', datosProducto, { sesion: ADMIN, superficie: 'ui' }, deps), NoEncontrado)
    assert.equal(await contar('propuestas_asistente'), propAntesProd, 'comercial y ui: ninguna propuesta')
    console.log('ok   catalogo.producto_crear: solo admin en chat y mcp; comercial y ui reciben denegación sin propuesta')

    // Precio obligatorio y reglas de precio: no escriben ni proponen.
    await assert.rejects(proponer('catalogo.producto_crear', { descripcion: 'Sin precio' }), EntradaInvalida)
    await assert.rejects(proponer('catalogo.producto_crear', { ...datosProducto, precioPublico: '0' }), EntradaInvalida)
    await assert.rejects(proponer('catalogo.producto_crear', { ...datosProducto, precioDirecto: '60000' }), EntradaInvalida)
    assert.equal(await contar('productos_catalogo'), 4, 'precio inválido: ningún producto nuevo')
    assert.equal(await contar('propuestas_asistente'), propAntesProd, 'precio inválido: ninguna propuesta')
    console.log('ok   catalogo.producto_crear: precio obligatorio y mayor que cero; precio directo no mayor que el público')

    await conPermisosRestringidos(ADMIN.rol, [], async () => {
      await assert.rejects(proponer('catalogo.producto_crear', datosProducto), NoAutorizado)
    })
    console.log('ok   catalogo.producto_crear: permiso denegado no propone')

    console.log('m4-maestros: completo')
  } finally {
    await raw.end({ timeout: 5 })
    await base.destruir()
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
