// Pruebas de la matriz rol→permiso (2026-12-05). Sin framework: node:assert + npx tsx.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { ejecutarAccion, type ObtenerSesion } from './accion'
import { NoAutorizadoError } from './errors'
import { PERMISOS, PERMISOS_POR_ROL } from './permisos'
import type { SesionEmpleado } from './session'
import type { RolCanonico } from '@/lib/data/contracts'

const ROLES_CANONICOS: RolCanonico[] = ['admin', 'comercial', 'desarrollador', 'compras', 'taller', 'finanzas', 'supervisora_qa']
const ROLES_AMPLIOS: RolCanonico[] = ['admin', 'desarrollador']
const DIR_ACCIONES = path.join(__dirname, '../data/actions')

function sesionCon(rol: string): SesionEmpleado {
  return { usuarioId: 'u-prueba', personaId: null, nombre: 'Prueba', email: 'p@prueba.test', rol: rol as RolCanonico }
}

/** Permisos declarados con protegerAccion({ permiso: ... }) en los módulos de acciones. */
function permisosDeclaradosEnAcciones(): Set<string> {
  const usados = new Set<string>()
  for (const archivo of fs.readdirSync(DIR_ACCIONES)) {
    if (!archivo.endsWith('.ts') || archivo === 'mappers.ts') continue
    const texto = fs.readFileSync(path.join(DIR_ACCIONES, archivo), 'utf8')
    for (const m of texto.matchAll(/protegerAccion\(\s*\{\s*permiso:\s*['"]([^'"]+)['"]/g)) usados.add(m[1])
  }
  return usados
}

async function run(): Promise<void> {
  const casos: [string, () => Promise<void> | void][] = [
    ['(a) admin tiene todos los permisos', () => {
      for (const p of PERMISOS) assert.ok(PERMISOS_POR_ROL.admin.includes(p), `admin sin ${p}`)
    }],
    ['desarrollador tiene todos los permisos (decisión a revisar)', () => {
      for (const p of PERMISOS) assert.ok(PERMISOS_POR_ROL.desarrollador.includes(p), `desarrollador sin ${p}`)
    }],
    ['(b) ningún rol fuera de admin/desarrollador tiene sistema:escribir ni equipo:escribir', () => {
      for (const rol of ROLES_CANONICOS) {
        if (ROLES_AMPLIOS.includes(rol)) continue
        assert.equal(PERMISOS_POR_ROL[rol].includes('sistema:escribir'), false, `${rol} tiene sistema:escribir`)
        assert.equal(PERMISOS_POR_ROL[rol].includes('equipo:escribir'), false, `${rol} tiene equipo:escribir`)
      }
    }],
    ['todo rol canónico tiene erp:acceso y solo permisos conocidos', () => {
      for (const rol of ROLES_CANONICOS) {
        assert.ok(PERMISOS_POR_ROL[rol].includes('erp:acceso'), `${rol} sin erp:acceso`)
        for (const p of PERMISOS_POR_ROL[rol]) assert.ok((PERMISOS as readonly string[]).includes(p), `${rol}: ${p} no existe`)
      }
    }],
    ['(c) cada permiso usado por protegerAccion({permiso}) existe en PERMISOS', () => {
      const usados = permisosDeclaradosEnAcciones()
      assert.ok(usados.size > 0, 'no se encontraron declaraciones de permiso en lib/data/actions')
      const desconocidos = [...usados].filter((p) => !(PERMISOS as readonly string[]).includes(p))
      assert.deepEqual(desconocidos, [])
    }],
    ['(d) negativo: rol sin el permiso no lo obtiene (compras no tiene finanzas:escribir)', async () => {
      let ejecutada = false
      const fuente: ObtenerSesion = async () => sesionCon('compras')
      const f = ejecutarAccion(fuente, { permiso: 'finanzas:escribir' }, async () => { ejecutada = true; return 'x' })
      await assert.rejects(() => f(), NoAutorizadoError)
      assert.equal(ejecutada, false)
    }],
    ['(d) negativo: rol de prueba fuera de la matriz no obtiene erp:acceso', async () => {
      const fuente: ObtenerSesion = async () => sesionCon('rol_de_prueba')
      const f = ejecutarAccion(fuente, { permiso: 'erp:acceso' }, async () => 'x')
      await assert.rejects(() => f(), NoAutorizadoError)
    }],
    ['positivo: compras con compras:escribir ejecuta la acción', async () => {
      const fuente: ObtenerSesion = async () => sesionCon('compras')
      const f = ejecutarAccion(fuente, { permiso: 'compras:escribir' }, async () => 'ok')
      assert.equal(await f(), 'ok')
    }],
  ]

  let fallos = 0
  for (const [nombre, prueba] of casos) {
    try {
      await prueba()
      console.log(`ok - ${nombre}`)
    } catch (err) {
      fallos++
      console.error(`FAIL - ${nombre}: ${(err as Error).message}`)
    }
  }
  if (fallos > 0) process.exitCode = 1
  else console.log(`permisos.test.ts: ${casos.length} casos ok`)
}

void run()
