// Pruebas de las comprobaciones de efecto de datos (DT-05) con una conexión falsa. No abre ninguna base.
// Correr: npx tsx lib/db/comprobaciones-datos.test.ts

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  BANCOS_0030,
  COMPROBACIONES_DATOS,
  efectosComprobados,
  evaluarEfectosDatos,
  type ComprobacionDatos,
} from './comprobaciones-datos';
import type { ConexionMigracion } from './migrador';

const casos: [string, () => void | Promise<void>][] = [];
const caso = (nombre: string, fn: () => void | Promise<void>) => casos.push([nombre, fn]);

function porVersion(v: string): ComprobacionDatos {
  const k = COMPROBACIONES_DATOS.find((c) => c.version === v);
  if (!k) throw new Error(`sin comprobación para ${v}`);
  return k;
}

caso('la lista de bancos coincide exactamente con el INSERT de 0030', () => {
  const sql = readFileSync(resolve('drizzle/v3/0030_proveedor_cuentas_bancarias.sql'), 'utf8');
  const bloque = /INSERT INTO "bancos" \("nombre"\) VALUES([\s\S]*?)ON CONFLICT/.exec(sql);
  assert.ok(bloque, 'no se encontró el INSERT de bancos');
  const delArchivo = [...bloque[1].matchAll(/\('([^']+)'\)/g)].map((m) => m[1]);
  assert.deepEqual(BANCOS_0030, delArchivo);
  assert.equal(BANCOS_0030.length, 15);
});

caso('0018: cumple si ninguna foto queda fuera de foto_urls; no cumple si queda una', () => {
  const k = porVersion('0018_artefactos_fotos_archivos_descripcion');
  assert.equal(k.cumple({ pendientes: 0, con_foto_url: 3 }), true);
  assert.equal(k.cumple({ pendientes: 1, con_foto_url: 3 }), false);
});

caso('0030: cumple solo con los 15 bancos y ninguno extra', () => {
  const k = porVersion('0030_proveedor_cuentas_bancarias');
  assert.equal(k.cumple({ presentes: 15, total: 15 }), true);
  assert.equal(k.cumple({ presentes: 14, total: 14 }), false, 'falta uno');
  assert.equal(k.cumple({ presentes: 15, total: 16 }), false, 'hay un banco extra');
});

caso('0034: cumple si no queda ninguna variante con contenido sin contenedor', () => {
  const k = porVersion('0034_grupos_contenedores');
  assert.equal(k.cumple({ pendientes: 0 }), true);
  assert.equal(k.cumple({ pendientes: 2 }), false);
});

/** Conexión falsa: responde por texto de consulta, sin base. Registra si la transacción era de solo lectura. */
function conexionFalsa(respuestas: Map<string, Record<string, unknown>[] | Error>) {
  const log = { soloLectura: [] as boolean[], consultas: [] as string[] };
  const conexion: ConexionMigracion = {
    async consultar(texto) {
      log.consultas.push(texto);
      const r = respuestas.get(texto);
      if (r instanceof Error) throw r;
      return r ?? [];
    },
    async transaccion(fn, opciones) {
      log.soloLectura.push(opciones?.soloLectura === true);
      return fn(conexion);
    },
  };
  return { conexion, log };
}

caso('evaluarEfectosDatos corre cada comprobación en transacción de solo lectura y reporta cumple/no cumple/error', async () => {
  const respuestas = new Map<string, Record<string, unknown>[] | Error>();
  for (const k of COMPROBACIONES_DATOS) {
    respuestas.set(k.sql, k.version.startsWith('0030') ? [{ presentes: 15, total: 15 }] : k.version.startsWith('0018') ? [{ pendientes: 0, con_foto_url: 3 }] : [{ pendientes: 5 }]);
  }
  const { conexion, log } = conexionFalsa(respuestas);
  const r = await evaluarEfectosDatos(conexion);
  assert.deepEqual(log.soloLectura, [true], 'una sola transacción de solo lectura');
  assert.equal(r.length, COMPROBACIONES_DATOS.length);
  const mapa = efectosComprobados(r);
  assert.equal(mapa.get('0030_proveedor_cuentas_bancarias'), true);
  assert.equal(mapa.get('0018_artefactos_fotos_archivos_descripcion'), true);
  assert.equal(mapa.get('0034_grupos_contenedores'), false, 'quedan 5 pendientes: no se da por comprobada');
});

caso('un error en la consulta deja la versión sin efecto comprobado, sin propagar', async () => {
  const k = COMPROBACIONES_DATOS[0];
  const { conexion } = conexionFalsa(new Map([[k.sql, new Error('relación no existe')]]));
  const r = await evaluarEfectosDatos(conexion, [k]);
  assert.equal(r[0].cumple, false);
  assert.equal(r[0].error, 'relación no existe');
});

async function main() {
  let fallos = 0;
  for (const [nombre, fn] of casos) {
    try {
      await fn();
      console.log(`ok   ${nombre}`);
    } catch (e) {
      fallos++;
      console.log(`FAIL ${nombre}\n     ${e instanceof Error ? e.message : e}`);
    }
  }
  console.log(`\n${casos.length - fallos}/${casos.length} pruebas pasaron`);
  if (fallos > 0) process.exit(1);
}

main();
