// Ficha técnica, campos personalizados, jornadas y fuente referencial de un ítem por MCP (ficha.item_actualizar).
// Son los campos que el modal del ERP guarda con actualizarItemAction (components/negocio/item-editor-modal.tsx).
// El precio y el producto se cambian con ficha.item_actualizar (decisión del dueño, 2026-12-29); su prueba está en ficha.integracion.ts.
// Aquí solo se comprueba que un precio negativo se rechaza.
// Cada escena se comprueba dos veces: contra la tabla leída directo de Postgres y contra ficha.consultar.
// Recorrido: alta de un ítem de prueba, ediciones (poner, omitir, vaciar), rechazos con la tabla sin cambios, y la
// capacidad de la lectura con 150 ítems sin detalle.
// Correr: /tmp/run_totales.sh <archivo>.
import assert from 'node:assert/strict'
import postgres from 'postgres'
import { crearBaseEfimera, verificarUrlSegura } from '../../db/__pruebas__/base-efimera'
import { SEMBRADO, sembrar } from '../../db/__pruebas__/m2-datos'
import { abrirArnesMcp } from './arnes-mcp'
import { PRESUPUESTO_SALIDA } from '../limites'

type CampoPersonalizado = { clave: string; valor: string }

/** Lo que este recorrido verifica de un ítem. Las jornadas se comparan como número. */
type Estado = {
  marca: string | null
  referencia: string | null
  color: string | null
  dimensiones: string | null
  acabado: string | null
  espesor: string | null
  camposPersonalizados: CampoPersonalizado[]
  jornadasDesarrolloTecnico: number
  jornadasEnsamblajeTaller: number
  jornadasInstalacionObra: number
  esReferencial: boolean
  fuenteReferencial: string | null
  grupoReferencial: string | null
}

/** La columna jsonb llega parseada o como texto según el driver: se normaliza. */
const aLista = (v: unknown): CampoPersonalizado[] => (typeof v === 'string' ? JSON.parse(v) : v) as CampoPersonalizado[]

const ESTADO_INICIAL: Estado = {
  marca: null,
  referencia: null,
  color: null,
  dimensiones: null,
  acabado: null,
  espesor: null,
  camposPersonalizados: [],
  jornadasDesarrolloTecnico: 0,
  jornadasEnsamblajeTaller: 0,
  jornadasInstalacionObra: 0,
  esReferencial: false,
  fuenteReferencial: null,
  grupoReferencial: null,
}

const MOTIVO_JORNADA = 'número con hasta 2 decimales'

/** Campos que ficha.consultar no envía mientras el ítem no los tenga (solo se envía lo que tiene valor). */
const CAMPOS_SIN_VALOR = [
  'fotoUrl',
  'marca',
  'referencia',
  'color',
  'dimensiones',
  'acabado',
  'espesor',
  'camposPersonalizados',
  'jornadasDesarrolloTecnico',
  'jornadasEnsamblajeTaller',
  'jornadasInstalacionObra',
  'fuenteReferencial',
  'grupoReferencial',
] as const

async function main() {
  const base = await crearBaseEfimera('itemficha')
  process.env.DATABASE_URL = verificarUrlSegura(base.url)
  const raw = postgres(base.url, { prepare: false, max: 2 })
  let arnes: Awaited<ReturnType<typeof abrirArnesMcp>> | null = null
  let pruebas = 0
  try {
    await sembrar(raw)
    arnes = await abrirArnesMcp('item-ficha')
    const { llamar, escribir } = arnes

    /** Lectura de la ficha de la cotización sembrada. Deja vigentes espacios, productos e ítems para las escrituras. */
    async function leerFicha(): Promise<{ items: Array<Record<string, unknown>> }> {
      const r = await llamar('ficha', 'consultar', { cotizacionId: SEMBRADO.proyecto })
      assert.equal(r.ok, true, `ficha.consultar: ${r.texto}`)
      return r.json as { items: Array<Record<string, unknown>> }
    }

    /** El ítem tal como sale de ficha.consultar, con sus claves: un campo sin valor no aparece. */
    async function itemCrudo(id: string): Promise<Record<string, unknown>> {
      const { items } = await leerFicha()
      const it = items.find((x) => x.id === id)
      assert.ok(it, `la ficha devuelve el ítem ${id}`)
      return it
    }

    /** El estado del ítem tal como lo ve la IA en ficha.consultar. */
    async function estadoFicha(id: string): Promise<Estado> {
      const { items } = await leerFicha()
      const it = items.find((x) => x.id === id)
      assert.ok(it, `la ficha devuelve el ítem ${id}`)
      // Un campo sin valor no viene en la lectura: aquí cuenta como vacío (null, lista vacía o cero).
      const enLectura = (v: unknown): string | null => (typeof v === 'string' ? v : null)
      return {
        marca: enLectura(it.marca),
        referencia: enLectura(it.referencia),
        color: enLectura(it.color),
        dimensiones: enLectura(it.dimensiones),
        acabado: enLectura(it.acabado),
        espesor: enLectura(it.espesor),
        camposPersonalizados: aLista(it.camposPersonalizados ?? []),
        jornadasDesarrolloTecnico: Number(it.jornadasDesarrolloTecnico ?? 0),
        jornadasEnsamblajeTaller: Number(it.jornadasEnsamblajeTaller ?? 0),
        jornadasInstalacionObra: Number(it.jornadasInstalacionObra ?? 0),
        esReferencial: it.esReferencial as boolean,
        fuenteReferencial: enLectura(it.fuenteReferencial),
        grupoReferencial: enLectura(it.grupoReferencial),
      }
    }

    /** El estado del ítem tal como está en la tabla. */
    async function estadoDb(id: string): Promise<Estado> {
      const [f] = await raw`SELECT marca, referencia, color, dimensiones, acabado, espesor, campos_personalizados,
        jornadas_desarrollo_tecnico, jornadas_ensamblaje_taller, jornadas_instalacion_obra,
        es_referencial, fuente_referencial, grupo_referencial FROM items_variante WHERE id = ${id}`
      assert.ok(f, `el ítem ${id} existe en la tabla`)
      return {
        marca: f.marca,
        referencia: f.referencia,
        color: f.color,
        dimensiones: f.dimensiones,
        acabado: f.acabado,
        espesor: f.espesor,
        camposPersonalizados: aLista(f.campos_personalizados),
        jornadasDesarrolloTecnico: Number(f.jornadas_desarrollo_tecnico),
        jornadasEnsamblajeTaller: Number(f.jornadas_ensamblaje_taller),
        jornadasInstalacionObra: Number(f.jornadas_instalacion_obra),
        esReferencial: f.es_referencial,
        fuenteReferencial: f.fuente_referencial,
        grupoReferencial: f.grupo_referencial,
      }
    }

    /** Comprueba los campos dados en la tabla y en ficha.consultar. Los demás no se miran. */
    async function comprobar(id: string, esperado: Partial<Estado>, etiqueta: string): Promise<void> {
      const enTabla = await estadoDb(id)
      const enFicha = await estadoFicha(id)
      for (const k of Object.keys(esperado) as Array<keyof Estado>) {
        assert.deepEqual(enTabla[k], esperado[k], `${etiqueta}: ${k} en la tabla`)
        assert.deepEqual(enFicha[k], esperado[k], `${etiqueta}: ${k} en ficha.consultar`)
      }
    }

    /** Todas las filas de ítems tal cual están: un rechazo no escribe nada. */
    async function instantanea(): Promise<string[]> {
      const filas = await raw`SELECT row_to_json(i)::text AS j FROM items_variante i ORDER BY id`
      return filas.map((f) => f.j as string)
    }

    /** Edición que tiene que aplicarse. Antes lee la ficha, que deja vigente el id del ítem. */
    async function editar(args: Record<string, unknown>): Promise<void> {
      await estadoFicha(args.itemId as string)
      const r = await escribir('item_actualizar', args, 'ficha')
      assert.equal(r.ok, true, `item_actualizar ${JSON.stringify(args).slice(0, 120)}: ${r.texto}`)
    }

    /** Edición que tiene que rechazarse: la tabla queda igual y, si se indica, el motivo aparece en el texto. */
    async function rechazado(args: Record<string, unknown>, motivo?: string): Promise<void> {
      await estadoFicha(args.itemId as string)
      const antes = await instantanea()
      const r = await escribir('item_actualizar', args, 'ficha')
      assert.equal(r.ok, false, `debía rechazarse: ${JSON.stringify(args).slice(0, 160)}`)
      if (motivo) assert.ok(r.texto.includes(motivo), `el motivo debe contener "${motivo}", llegó: ${r.texto}`)
      assert.deepEqual(await instantanea(), antes, 'un rechazo no escribió nada')
    }

    // Alta de un ítem de prueba: sin ficha técnica, sin jornadas y no referencial.
    await leerFicha()
    const alta = await escribir('item_agregar', { espacioId: SEMBRADO.espacio, productoId: SEMBRADO.productoTablero, cantidad: '1' }, 'ficha')
    assert.equal(alta.ok, true, alta.texto)
    const id = alta.salida.itemId as string
    await comprobar(id, ESTADO_INICIAL, 'alta')
    const altaCruda = await itemCrudo(id)
    for (const k of CAMPOS_SIN_VALOR) assert.equal(k in altaCruda, false, `sin valor, ${k} no aparece en la lectura`)

    // 1) Ficha técnica.
    await editar({ itemId: id, marca: 'Hafele', referencia: 'HF-123', color: 'Roble', dimensiones: '60 x 40 x 2 cm', acabado: 'Laca mate', espesor: '18 mm' })
    await comprobar(id, { marca: 'Hafele', referencia: 'HF-123', color: 'Roble', dimensiones: '60 x 40 x 2 cm', acabado: 'Laca mate', espesor: '18 mm' }, 'ficha técnica')
    assert.equal('marca' in (await itemCrudo(id)), true, 'con valor, el campo aparece en la lectura')
    pruebas += 1
    console.log('ok   1) ficha técnica: marca, referencia, color, dimensiones, acabado y espesor llegan a la tabla y a la ficha')

    // 2) Omitir no cambia; null vacía un campo y deja los demás.
    await editar({ itemId: id, cantidad: '3' })
    await comprobar(id, { marca: 'Hafele', color: 'Roble' }, 'omitir ficha técnica')
    await editar({ itemId: id, color: null })
    await comprobar(id, { color: null, marca: 'Hafele' }, 'null vacía solo ese campo')
    assert.equal('color' in (await itemCrudo(id)), false, 'un campo vaciado deja de aparecer en la lectura')
    pruebas += 1
    console.log('ok   2) omitir no cambia la ficha técnica; null vacía solo el campo indicado')

    // 3) Campos personalizados: la lista reemplaza; omitirla no cambia nada; [] la vacía.
    const campos: CampoPersonalizado[] = [{ clave: 'Cerradura', valor: 'Sí' }, { clave: 'Patas', valor: '4' }]
    await editar({ itemId: id, camposPersonalizados: campos })
    await comprobar(id, { camposPersonalizados: campos }, 'campos personalizados')
    await editar({ itemId: id, comentario: 'Solo comentario' })
    await comprobar(id, { camposPersonalizados: campos }, 'omitir campos personalizados')
    await editar({ itemId: id, camposPersonalizados: [] })
    await comprobar(id, { camposPersonalizados: [] }, 'lista vacía')
    pruebas += 1
    console.log('ok   3) campos personalizados: la lista reemplaza, omitirla no cambia nada y [] la vacía')

    // 4) Jornadas: se guardan como horas y se leen igual; omitirlas no las cambia.
    await editar({ itemId: id, jornadasDesarrolloTecnico: '2.5', jornadasEnsamblajeTaller: '1', jornadasInstalacionObra: '0.75' })
    await comprobar(id, { jornadasDesarrolloTecnico: 2.5, jornadasEnsamblajeTaller: 1, jornadasInstalacionObra: 0.75 }, 'jornadas')
    await editar({ itemId: id, cantidad: '2' })
    await comprobar(id, { jornadasDesarrolloTecnico: 2.5, jornadasEnsamblajeTaller: 1, jornadasInstalacionObra: 0.75 }, 'omitir jornadas')
    pruebas += 1
    console.log('ok   4) jornadas: se guardan y se leen igual; omitirlas no las cambia')

    // 5) Fuente y grupo referencial. Si llega esReferencial, lo que no llega queda vacío (como en el ERP).
    await editar({ itemId: id, esReferencial: true, fuenteReferencial: 'obra_civil', grupoReferencial: 'Herrajes' })
    await comprobar(id, { esReferencial: true, fuenteReferencial: 'obra_civil', grupoReferencial: 'Herrajes' }, 'referencial')
    await editar({ itemId: id, camposPersonalizados: [{ clave: 'Nota', valor: 'Revisar' }] })
    await comprobar(id, { esReferencial: true, fuenteReferencial: 'obra_civil', grupoReferencial: 'Herrajes' }, 'editar sin esReferencial no borra la fuente')
    await editar({ itemId: id, esReferencial: false })
    await comprobar(id, { esReferencial: false, fuenteReferencial: null, grupoReferencial: null }, 'dejar de ser referencial')
    await editar({ itemId: id, esReferencial: true })
    await comprobar(id, { esReferencial: true, fuenteReferencial: null, grupoReferencial: null }, 'esReferencial sin fuente')
    pruebas += 1
    console.log('ok   5) referencial: la fuente y el grupo se guardan; dejar de ser referencial los vacía')

    // 6) Rechazos: la tabla no cambia en ninguno. Un precio negativo no entra.
    await rechazado({ itemId: id, jornadasDesarrolloTecnico: '-1' }, MOTIVO_JORNADA)
    await rechazado({ itemId: id, jornadasEnsamblajeTaller: 'abc' }, MOTIVO_JORNADA)
    await rechazado({ itemId: id, jornadasInstalacionObra: '2.555' }, MOTIVO_JORNADA)
    await rechazado({ itemId: id, fuenteReferencial: 'otra_cosa' })
    await rechazado({ itemId: id, marca: 'x'.repeat(121) })
    await rechazado({ itemId: id, camposPersonalizados: [{ clave: '', valor: 'x' }] }, 'Cada campo personalizado necesita una clave')
    await rechazado({ itemId: id, precioUnitario: '-5' })
    pruebas += 1
    console.log('ok   6) rechazos: jornadas negativas, texto y con más de 2 decimales; fuente inválida; marca larga; campo sin clave; precio negativo. La tabla no cambia')

    // 7) Capacidad: 150 ítems sin detalle caben en una lectura de ficha, sin recorte. Sin el criterio de «solo con valor»,
    // cada ítem pesaba casi el doble y la lectura recortaba la lista (lib/ops/limites.ts). Siembra directa de la base
    // efímera, como `sembrar`: mide la lectura, no la escritura.
    await raw`INSERT INTO items_variante (variante_id, catalogo_id, cantidad, precio_unitario, total_linea)
      SELECT ${SEMBRADO.espacio}, ${SEMBRADO.productoTablero}, 1, 45000, 45000 FROM generate_series(1, 150)`
    const [{ total }] = await raw`SELECT count(*)::int AS total FROM items_variante WHERE variante_id = ${SEMBRADO.espacio}`
    const lectura = await llamar('ficha', 'consultar', { cotizacionId: SEMBRADO.proyecto })
    assert.equal(lectura.ok, true, lectura.texto)
    assert.ok(lectura.texto.length <= PRESUPUESTO_SALIDA.mcp.caracteres, `la lectura pesa ${lectura.texto.length} caracteres`)
    assert.equal(lectura.texto.includes('_recortes'), false, 'con 150 ítems sin detalle la lectura no recorta')
    assert.equal((lectura.json as { items: unknown[] }).items.length, total, 'la lectura trae todos los ítems')
    pruebas += 1
    console.log(`ok   7) capacidad: ${total} ítems sin detalle caben en una lectura de ${lectura.texto.length} caracteres, sin recorte`)

    console.log(`item-ficha: ${pruebas} pruebas pasaron`)
  } finally {
    if (arnes) await arnes.cerrar()
    await raw.end({ timeout: 5 })
    await base.destruir()
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
