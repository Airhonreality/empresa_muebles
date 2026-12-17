// Flujo completo de M2 (plan M2, pruebas obligatorias) contra base efímera, SOLO con las operaciones nuevas:
// crear cliente -> buscarlo -> buscar producto de catálogo -> cotización completa -> proponer -> confirmar ->
// verificar filas por id en base -> el total del servidor coincide con el del cotizador -> confirmar de nuevo no escribe.
// Correr: npm run test:integracion (lo orquesta scripts/test-integracion.ts).
import assert from 'node:assert/strict'
import postgres from 'postgres'
import { drizzle } from 'drizzle-orm/postgres-js'
import { eq, inArray } from 'drizzle-orm'
import * as schema from '../schema'
import * as s from '../schema'
import { crearBaseEfimera, verificarUrlSegura } from './base-efimera'
import { SEMBRADO, sembrar } from './m2-datos'
import type { SesionEmpleado } from '../../auth/session'
import { ejecutar, type DepsOps } from '../../ops/ejecutar'
import { OPERACIONES } from '../../ops/registro'
import { repositorioPropuestasDrizzle, repositorioProcedenciaDrizzle } from '../../ops/repositorio'
import { calcularTotalesCotizacion, calcularTotalLinea } from '../../ops/dinero'

const AHORA = new Date('2026-11-29T15:00:00.000Z')
const SESION: SesionEmpleado = { usuarioId: SEMBRADO.usuario, personaId: null, nombre: 'Prueba M2', email: 'm2-admin@prueba.test', rol: 'admin' }

async function main() {
  const base = await crearBaseEfimera('m2flujo')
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
    const correr = (nombre: string, entrada: unknown, superficie: 'chat' | 'mcp' = 'chat') =>
      ejecutar(nombre, entrada, { sesion: SESION, superficie, conversacionId: SEMBRADO.conversacion }, deps)
    const lectura = async (nombre: string, entrada: unknown, superficie: 'chat' | 'mcp' = 'chat') => {
      const r = await correr(nombre, entrada, superficie)
      assert.equal(r.tipo, 'lectura', `${nombre} debe ser lectura`)
      return (r as { salida: Record<string, unknown> }).salida
    }
    const proponer = async (nombre: string, entrada: unknown) => {
      const r = await correr(nombre, entrada)
      assert.equal(r.tipo, 'escritura', `${nombre} debe proponer`)
      return r as { propuestaId: string; resumen: string }
    }
    // propuestas.confirmar es una acción (decisión D1), no una lectura.
    const confirmar = async (id: string) => {
      const r = await correr('propuestas.confirmar', { id }, 'mcp')
      assert.equal(r.tipo, 'accion', 'propuestas.confirmar debe ser accion')
      return (r as { salida: { estado: string; sinCambios: boolean; resultado?: unknown } }).salida
    }

    // 1) Crear cliente: propuesta, confirmación, fila por id.
    const propCliente = await proponer('clientes.crear', { nombre: 'Flujo Prueba', documento: '9090', telefono: '3001234567' })
    const confCliente = await confirmar(propCliente.propuestaId)
    assert.equal(confCliente.estado, 'ejecutada')
    assert.equal(confCliente.sinCambios, false)
    const clienteId = (confCliente.resultado as { clienteId: string }).clienteId
    const [filaCliente] = await raw<{ nombre: string; documento: string }[]>`SELECT nombre, documento FROM clientes WHERE id = ${clienteId}`
    assert.deepEqual(filaCliente, { nombre: 'Flujo Prueba', documento: '9090' }, 'el cliente existe por id con sus datos')
    console.log('ok   cliente creado por propuesta y confirmación; fila por id')

    // 2) Buscar el cliente recién creado: debe aparecer con el mismo id.
    const busqueda = await lectura('clientes.buscar', { texto: 'flujo prueba' })
    const encontrado = (busqueda.resultados as Array<{ id: string }>).find((c) => c.id === clienteId)
    assert.ok(encontrado, 'la búsqueda devuelve el cliente creado')
    console.log('ok   clientes.buscar encuentra el cliente creado')

    // 3) Buscar producto de catálogo (el precio es el de la base, no el que llegue en la entrada).
    const productos = await lectura('catalogo.productos_buscar', { texto: 'tablero' })
    const tablero = (productos.resultados as Array<{ id: string; precioPublico: string }>).find((p) => p.id === SEMBRADO.productoTablero)
    assert.ok(tablero, 'el producto de catálogo aparece en la búsqueda')
    // Cada producto de la cotización debe venir de una búsqueda reciente (procedencia por producto).
    const bisagras = await lectura('catalogo.productos_buscar', { texto: 'bisagra' })
    assert.ok((bisagras.resultados as Array<{ id: string }>).some((p) => p.id === SEMBRADO.productoBisagra), 'la bisagra aparece en la búsqueda')
    console.log('ok   catalogo.productos_buscar encuentra los productos')

    // 4) Cotización completa: el modelo manda un precio inventado en el ítem; el servidor lo ignora.
    const espacios = [
      {
        tipoEspacio: 'cocina',
        nombre: 'Cocina flujo',
        items: [
          { productoId: SEMBRADO.productoTablero, cantidad: '2', precioUnitario: '1' },
          { productoId: SEMBRADO.productoBisagra, cantidad: '4' },
        ],
      },
    ]
    const propCotizacion = await proponer('cotizacion.crear_completa', { clienteId, nombreProyecto: 'Cocina flujo', espacios })
    const confCotizacion = await confirmar(propCotizacion.propuestaId)
    assert.equal(confCotizacion.estado, 'ejecutada')
    const creada = confCotizacion.resultado as { proyectoId: string; codigo: string; espacioIds: string[]; totalItems: number; totales: { total: number; subtotal: number } }
    assert.equal(creada.totalItems, 2)

    // 5) Filas por id en base: proyecto, espacio e ítems con precios del catálogo.
    const [proyecto] = await ex.select().from(s.proyectos).where(eq(s.proyectos.id, creada.proyectoId))
    assert.ok(proyecto, 'el proyecto existe por id')
    assert.equal(proyecto.clienteId, clienteId)
    assert.equal(proyecto.codigo, creada.codigo)
    assert.equal(proyecto.estado, 'activa')
    const espaciosBd = await ex.select().from(s.espacioVariantes).where(inArray(s.espacioVariantes.id, creada.espacioIds))
    assert.equal(espaciosBd.length, 1)
    assert.equal(espaciosBd[0].proyectoId, creada.proyectoId)
    const itemsBd = await ex.select().from(s.itemsVariante).where(eq(s.itemsVariante.varianteId, creada.espacioIds[0]))
    const precios = Object.fromEntries(itemsBd.map((i) => [i.catalogoId, { precio: i.precioUnitario, total: i.totalLinea, cantidad: i.cantidad }]))
    assert.deepEqual(precios[SEMBRADO.productoTablero], { precio: '45000.00', total: '90000.00', cantidad: '2.00' }, 'precio del catálogo, no el del modelo')
    assert.deepEqual(precios[SEMBRADO.productoBisagra], { precio: '3500.00', total: '14000.00', cantidad: '4.00' })
    console.log('ok   proyecto, espacio e ítems existen por id con precios del catálogo')

    // 6) El total del servidor coincide con el del cotizador (misma función, mismas líneas).
    const lineas = [calcularTotalLinea('2', '45000'), calcularTotalLinea('4', '3500')]
    const cotizador = calcularTotalesCotizacion({
      materiales: lineas.reduce((a, b) => a + b, 0),
      manoObra: 0,
      costosOperativos: 0,
      imprevistos: 0,
      descuento: 0,
      ajuste: 0,
      aplicaIva: false,
      porcentajeIva: 19,
    })
    assert.equal(creada.totales.total, cotizador.total, 'total del servidor igual al del cotizador')
    assert.equal(cotizador.total, 104000)
    const consulta = await lectura('cotizacion.consultar', { id: creada.proyectoId })
    const etiqueta = Object.entries(consulta).find(([k]) => k.startsWith('Subtotal'))
    assert.ok(etiqueta, 'la consulta muestra el subtotal de materiales')
    assert.equal(etiqueta[1], String(cotizador.subtotal), 'la consulta muestra el mismo subtotal que el cotizador')
    console.log('ok   total del servidor = total del cotizador = 104000; consulta muestra el mismo subtotal')

    // 7) Confirmar otra vez no escribe otra cotización.
    const antes = await raw<{ n: number }[]>`SELECT count(*)::int AS n FROM proyectos`
    const repetida = await confirmar(propCotizacion.propuestaId)
    assert.equal(repetida.sinCambios, true, 'segunda confirmación sin cambios')
    const despues = await raw<{ n: number }[]>`SELECT count(*)::int AS n FROM proyectos`
    assert.equal(despues[0].n, antes[0].n, 'la segunda confirmación no crea otro proyecto')
    console.log('ok   segunda confirmación no escribe')

    // 8) Sin búsqueda previa del cliente, la propuesta no se crea (procedencia del mismo usuario).
    await assert.rejects(
      correr('cotizacion.crear_completa', { clienteId: SEMBRADO.clienteLopez, nombreProyecto: 'Sin procedencia', espacios }),
    )
    console.log('ok   sin procedencia no hay propuesta')
  } finally {
    await raw.end()
    await base.destruir()
  }
  console.log('\nflujo M2: completo')
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
