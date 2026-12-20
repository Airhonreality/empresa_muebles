// Prueba de la operación archivos.subir por el camino real del núcleo (ejecutar): permisos por destino, formato por
// contenido, base64 estricto, límite de tamaño y configuración. Usa repositorios en memoria y un almacén falso: no sube
// nada a R2. Correr:
//   DATABASE_URL='postgres://test:test@localhost:5432/no_connect_placeholder' SESSION_SECRET='solo-para-prueba-de-importacion-no-es-secreto-0123456789' npx tsx lib/ops/__pruebas__/archivos.test.ts
import assert from 'node:assert/strict'
import { ejecutar } from '../ejecutar'
import { depsMemoria } from './memoria'
import { DESTINOS_ARCHIVO, archivosBorrar, archivosSubir } from '../entidades/archivos'
import { OPERACIONES, buscarOperacion } from '../registro'
import { ConfiguracionInvalida, EntradaInvalida, NoAutenticado, NoAutorizado, NoEncontrado } from '../errores'
import { PERMISOS } from '../../auth/permisos'
import type { SesionEmpleado } from '../../auth/session'
import { LIMITE_BASE64_CARACTERES } from '../../archivos/subida'
import { TODOS_LOS_PREFIJOS_R2, PREFIJO_CATALOGO_PRODUCTO_IMAGEN, PREFIJO_COTIZADOR_ARTEFACTO_ARCHIVOS, PREFIJO_PORTAFOLIO_FICHA, PREFIJO_PORTAFOLIO_RENDERS } from '../../r2/prefijos'
import { almacenR2 } from '../../r2/persistir'
import { origenPublicoR2 } from '../../r2/bucket'

const BUCKET = origenPublicoR2()
import { depsOpsProduccion } from '../composicion'

let pasadas = 0
async function test(nombre: string, fn: () => Promise<void>): Promise<void> {
  await fn()
  pasadas++
  console.log(`ok - ${nombre}`)
}

const admin: SesionEmpleado = { usuarioId: '11111111-1111-4111-8111-111111111111', personaId: null, nombre: 'Prueba', email: 'p@prueba.test', rol: 'admin' }
const comercial: SesionEmpleado = { ...admin, usuarioId: '22222222-2222-4222-8222-222222222222', rol: 'comercial' }

const PNG_B64 = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('datos-de-prueba')]).toString('base64')
const PDF_B64 = Buffer.from('%PDF-1.7\nprueba\n').toString('base64')

type Llamada = { rawBuffer: Buffer; mime: string; prefix: string; fileName: string }

function preparar(opciones: { sesion?: SesionEmpleado | null; sinAlmacen?: boolean } = {}) {
  const llamadas: Llamada[] = []
  const borrados: { clave: string }[] = []
  const almacen = {
    persistir: async (archivo: Llamada) => {
      llamadas.push(archivo)
      return `https://pub.prueba.test/${archivo.prefix}/0-${archivo.fileName}`
    },
    borrar: async (archivo: { clave: string }) => {
      borrados.push(archivo)
    },
  }
  const base = depsMemoria({ operaciones: [archivosSubir, archivosBorrar] })
  const deps = { ...base.deps, archivos: opciones.sinAlmacen ? undefined : almacen }
  const sesion = 'sesion' in opciones ? opciones.sesion ?? null : admin
  const llamar = (entrada: unknown, superficie: 'mcp' | 'ui' = 'mcp') => ejecutar('archivos.subir', entrada, { sesion, superficie }, deps)
  const borrar = (entrada: unknown, superficie: 'mcp' | 'ui' = 'mcp') => ejecutar('archivos.borrar', entrada, { sesion, superficie }, deps)
  return { llamadas, llamar, borrados, borrar }
}

async function main(): Promise<void> {
  await test('PNG al portafolio: devuelve la URL, usa la carpeta del ERP y el nombre con la extensión del contenido', async () => {
    const { llamadas, llamar } = preparar()
    const r = await llamar({ destino: 'portafolio_imagen', nombre: 'Sala final (2).png', contenidoBase64: PNG_B64 })
    assert.ok(r.tipo === 'accion')
    assert.deepEqual(r.salida, { url: 'https://pub.prueba.test/portafolio/0-Sala_final_2.png', tipo: 'png', bytes: 8 + 'datos-de-prueba'.length })
    assert.equal(llamadas.length, 1)
    assert.equal(llamadas[0].prefix, PREFIJO_PORTAFOLIO_FICHA)
    assert.equal(llamadas[0].mime, 'image/png')
    assert.equal(llamadas[0].fileName, 'Sala_final_2.png')
  })

  await test('PDF a la ficha de un artefacto: se acepta por su contenido y el nombre declarado .jpg no cambia el formato', async () => {
    const { llamadas, llamar } = preparar()
    const r = await llamar({ destino: 'artefacto_archivo', nombre: 'plano.jpg', contenidoBase64: PDF_B64 })
    assert.ok(r.tipo === 'accion')
    assert.equal((r.salida as { tipo: string }).tipo, 'pdf')
    assert.equal(llamadas[0].mime, 'application/pdf')
    assert.equal(llamadas[0].fileName, 'plano.pdf')
  })

  await test('HTML con nombre .jpg: se rechaza y no se guarda nada', async () => {
    const { llamadas, llamar } = preparar()
    const html = Buffer.from('<html><script>alert(1)</script></html>').toString('base64')
    await assert.rejects(llamar({ destino: 'espacio_foto', nombre: 'foto.jpg', contenidoBase64: html }), EntradaInvalida)
    assert.equal(llamadas.length, 0)
  })

  await test('ejecutable con nombre .pdf: se rechaza y no se guarda nada', async () => {
    const { llamadas, llamar } = preparar()
    await assert.rejects(llamar({ destino: 'producto_ficha_tecnica', nombre: 'ficha.pdf', contenidoBase64: Buffer.from('MZ\x90\x00').toString('base64') }), EntradaInvalida)
    assert.equal(llamadas.length, 0)
  })

  await test('base64 no canónico, con prefijo data: o vacío: se rechaza con EntradaInvalida y no se guarda', async () => {
    const { llamadas, llamar } = preparar()
    for (const contenidoBase64 of ['QR==', `data:image/png;base64,${PNG_B64}`, '']) {
      await assert.rejects(llamar({ destino: 'render_imagen', nombre: 'x.png', contenidoBase64 }), EntradaInvalida)
    }
    assert.equal(llamadas.length, 0)
  })

  await test('destino fuera de la lista y claves no declaradas: se rechazan (no hay carpeta libre)', async () => {
    const { llamadas, llamar } = preparar()
    await assert.rejects(llamar({ destino: '../../etc', nombre: 'x.png', contenidoBase64: PNG_B64 }), EntradaInvalida)
    await assert.rejects(llamar({ destino: 'render_imagen', nombre: 'x.png', contenidoBase64: PNG_B64, prefijo: 'otra-carpeta' }), EntradaInvalida)
    assert.equal(llamadas.length, 0)
  })

  await test('contenido por encima del límite de 3 MB: se rechaza antes de decodificar', async () => {
    const { llamadas, llamar } = preparar()
    await assert.rejects(llamar({ destino: 'render_imagen', nombre: 'grande.png', contenidoBase64: 'A'.repeat(LIMITE_BASE64_CARACTERES + 4) }), EntradaInvalida)
    assert.equal(llamadas.length, 0)
  })

  await test('permiso por destino: un comercial sube fotos de espacio (proyectos) pero no renders (marketing) ni productos (catálogo)', async () => {
    const { llamadas, llamar } = preparar({ sesion: comercial })
    await assert.rejects(llamar({ destino: 'render_imagen', nombre: 'r.png', contenidoBase64: PNG_B64 }), NoAutorizado)
    await assert.rejects(llamar({ destino: 'producto_imagen', nombre: 'p.png', contenidoBase64: PNG_B64 }), NoAutorizado)
    assert.equal(llamadas.length, 0, 'un destino sin permiso no escribe nada')
    const ok = await llamar({ destino: 'espacio_foto', nombre: 'espacio.png', contenidoBase64: PNG_B64 })
    assert.ok(ok.tipo === 'accion')
    assert.equal(llamadas.length, 1)
  })

  await test('sin sesión: NoAutenticado; desde la interfaz: NoEncontrado (la operación es solo del MCP)', async () => {
    const sinSesion = preparar({ sesion: null })
    await assert.rejects(sinSesion.llamar({ destino: 'render_imagen', nombre: 'x.png', contenidoBase64: PNG_B64 }), NoAutenticado)
    const conSesion = preparar()
    await assert.rejects(conSesion.llamar({ destino: 'render_imagen', nombre: 'x.png', contenidoBase64: PNG_B64 }, 'ui'), NoEncontrado)
  })

  await test('sin almacén configurado: falla con error de configuración y nunca cae a una carpeta por defecto', async () => {
    const { llamar } = preparar({ sinAlmacen: true })
    await assert.rejects(llamar({ destino: 'render_imagen', nombre: 'x.png', contenidoBase64: PNG_B64 }), ConfiguracionInvalida)
  })

  await test('cada destino usa una carpeta registrada y un permiso que existe', async () => {
    for (const [clave, destino] of Object.entries(DESTINOS_ARCHIVO)) {
      assert.ok((TODOS_LOS_PREFIJOS_R2 as readonly string[]).includes(destino.prefijo), `${clave}: la carpeta debe estar registrada en lib/r2/prefijos.ts`)
      assert.ok((PERMISOS as readonly string[]).includes(destino.permiso), `${clave}: el permiso debe existir`)
    }
  })

  await test('formatos por destino: imagen y PDF en todos; planos y oficina solo en las fichas técnicas (artefacto y producto)', async () => {
    const FICHAS = ['artefacto_archivo', 'producto_ficha_tecnica']
    for (const [clave, destino] of Object.entries(DESTINOS_ARCHIVO)) {
      const esFicha = FICHAS.includes(clave)
      assert.equal(destino.formatos.includes('dwg'), esFicha, `${clave}: los planos DWG solo van en las fichas técnicas`)
      assert.equal(destino.formatos.includes('zip'), esFicha, `${clave}: el ZIP solo va en las fichas técnicas`)
      assert.ok(destino.formatos.includes('pdf') && destino.formatos.includes('jpeg'), `${clave}: imagen y PDF en todos los destinos`)
    }
  })

  await test('planos de la ficha de artefacto: DWG, DXF, Word, Excel y ZIP se guardan con su extensión y su tipo', async () => {
    const { llamadas, llamar } = preparar()
    const dwg = Buffer.concat([Buffer.from('AC1015'), Buffer.from('plano-de-prueba')]).toString('base64')
    const rDwg = await llamar({ destino: 'artefacto_archivo', nombre: 'Cocina planta.dwg', contenidoBase64: dwg })
    assert.ok(rDwg.tipo === 'accion')
    assert.equal((rDwg.salida as { tipo: string }).tipo, 'dwg')
    assert.equal(llamadas[0].prefix, PREFIJO_COTIZADOR_ARTEFACTO_ARCHIVOS)
    assert.equal(llamadas[0].mime, 'application/octet-stream')
    assert.equal(llamadas[0].fileName, 'Cocina_planta.dwg')
    const zip = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0, 0x61]).toString('base64')
    const rDocx = await llamar({ destino: 'artefacto_archivo', nombre: 'ficha horno.docx', contenidoBase64: zip })
    assert.ok(rDocx.tipo === 'accion')
    assert.equal((rDocx.salida as { tipo: string }).tipo, 'docx')
    assert.equal(llamadas[1].fileName, 'ficha_horno.docx')
    assert.equal(llamadas[1].mime, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
    const ole = Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), Buffer.alloc(8)]).toString('base64')
    const rXls = await llamar({ destino: 'artefacto_archivo', nombre: 'lista.xls', contenidoBase64: ole })
    assert.ok(rXls.tipo === 'accion')
    assert.equal((rXls.salida as { tipo: string }).tipo, 'xls')
    assert.equal(llamadas.length, 3)
  })

  await test('planos fuera de su destino, o con un nombre que no coincide con el ZIP: se rechazan y no se guarda nada', async () => {
    const { llamadas, llamar } = preparar()
    const dwg = Buffer.concat([Buffer.from('AC1015'), Buffer.from('x')]).toString('base64')
    const zip = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0]).toString('base64')
    const porMensaje = (patron: RegExp) => (e: unknown) => e instanceof EntradaInvalida && patron.test((e as Error).message)
    await assert.rejects(llamar({ destino: 'espacio_foto', nombre: 'plano.dwg', contenidoBase64: dwg }), porMensaje(/solo admite JPEG, PNG, WebP o PDF/))
    await assert.rejects(llamar({ destino: 'item_imagen', nombre: 'paquete.zip', contenidoBase64: zip }), porMensaje(/solo admite JPEG, PNG, WebP o PDF/))
    await assert.rejects(llamar({ destino: 'artefacto_archivo', nombre: 'ficha.pdf', contenidoBase64: zip }), porMensaje(/debe terminar en \.docx, \.xlsx, \.zip \(ahora termina en \.pdf\)/))
    assert.equal(llamadas.length, 0)
  })

  await test('archivos.borrar: borra un archivo de su destino y devuelve la clave que se borró', async () => {
    const { borrados, borrar } = preparar()
    const url = `${BUCKET}/${PREFIJO_PORTAFOLIO_FICHA}/1700000000000-sala.webp`
    const r = await borrar({ url })
    assert.ok(r.tipo === 'accion')
    assert.deepEqual(r.salida, { borrado: true, url, destino: 'portafolio_imagen' })
    assert.deepEqual(borrados, [{ clave: `${PREFIJO_PORTAFOLIO_FICHA}/1700000000000-sala.webp` }])
  })

  await test('archivos.borrar: el permiso es el del destino; un comercial no borra renders ni productos, y no se borra nada', async () => {
    const { borrados, borrar } = preparar({ sesion: comercial })
    await assert.rejects(borrar({ url: `${BUCKET}/${PREFIJO_PORTAFOLIO_RENDERS}/1-r.png` }), NoAutorizado)
    await assert.rejects(borrar({ url: `${BUCKET}/${PREFIJO_CATALOGO_PRODUCTO_IMAGEN.replace(/\/+$/, "")}/1-p.png` }), NoAutorizado)
    assert.equal(borrados.length, 0)
  })

  await test('archivos.borrar: URLs que no son de un destino registrado se rechazan sin tocar el almacén', async () => {
    const { borrados, borrar } = preparar()
    const rechazadas = [
      'https://otro.ejemplo.test/' + PREFIJO_PORTAFOLIO_FICHA + '/1-x.png', // host ajeno
      `${BUCKET}/carpeta-libre/1-x.png`, // carpeta que no es de ningún destino
      `${BUCKET}/${PREFIJO_COTIZADOR_ARTEFACTO_ARCHIVOS}/sub/1-x.pdf`, // subcarpeta: no es hijo directo
      `${BUCKET}/${PREFIJO_PORTAFOLIO_FICHA}/1-x.png?v=2`, // con consulta
      `${BUCKET}/${PREFIJO_PORTAFOLIO_FICHA}/..%2F..%2Fsecreto.png`, // recorrido de carpetas
    ]
    for (const url of rechazadas) {
      await assert.rejects(borrar({ url }), (e: unknown) => e instanceof EntradaInvalida, `debe rechazarse: ${url}`)
    }
    assert.equal(borrados.length, 0)
  })

  await test('archivos.borrar: sin almacén configurado no se ejecuta el borrado', async () => {
    const base = depsMemoria({ operaciones: [archivosBorrar] })
    const deps = { ...base.deps, archivos: undefined }
    await assert.rejects(
      ejecutar('archivos.borrar', { url: `${BUCKET}/${PREFIJO_PORTAFOLIO_FICHA}/1-x.png` }, { sesion: admin, superficie: 'mcp' }, deps),
      ConfiguracionInvalida,
    )
  })

  await test('registro y producción: archivos.subir y archivos.borrar están en el registro, solo para el MCP, y producción usa el almacén R2', async () => {
    for (const nombre of ['archivos.subir', 'archivos.borrar']) {
      const op = buscarOperacion(nombre, OPERACIONES)
      assert.ok(op, `${nombre} debe estar en el registro`)
      assert.deepEqual([...op.superficies], ['mcp'])
      assert.equal(op.tipo, 'accion')
    }
    assert.equal(depsOpsProduccion.archivos, almacenR2)
  })

  console.log(`\n${pasadas} pruebas pasaron`)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
