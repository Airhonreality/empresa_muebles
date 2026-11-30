// lib/ops/entidades/cuentas.ts
// Maestro de cuentas financieras (plan M4, regla B). Las reglas de alta vienen de lib/validacion/finanzas.ts
// (cuentaFinancieraCrearSchema: nombre, tipo de cuenta y saldo inicial no negativo). Esta especificación no genera
// operaciones nuevas: finanzas.cuentas (lectura) y finanzas.movimiento_registrar siguen definidos en finanzas.ts.
import { z } from 'zod'
import * as s from '@/lib/db/schema'
import { cuentaFinancieraCrearSchema } from '../../validacion/finanzas'
import type { Ejecutor } from '../repositorio'
import { definirOperacionesMaestro, type EspecificacionMaestro } from './especificacion'

/** Alta de cuenta: nombre, tipo y saldo inicial (texto decimal no negativo), como en la validación de finanzas. */
export const esquemaCuentaCrear = cuentaFinancieraCrearSchema.pick({ nombre: true, tipo: true, saldoInicial: true })

const cuentas = {
  entidad: 'cuentas',
  dominio: 'finanzas',
  campos: esquemaCuentaCrear,
  permiso: { leer: 'finanzas:leer', escribir: 'finanzas:escribir' },
  superficies: ['chat', 'mcp'],
  buscarPor: ['nombre', 'tipo'],
  mensajeTextoBuscar: 'Escribe el nombre o el tipo de la cuenta',
  etiqueta: (c) => c.nombre,
  proyectar: (c) => ({ tipo: c.tipo, saldo: c.saldoActual }),
  salidaFila: z.object({ tipo: z.string().nullable(), saldo: z.string() }),
  descripciones: {
    buscar: `Busca cuentas financieras por nombre o tipo.`,
    crear: `Crea una cuenta financiera (nombre, tipo: caja, caja_menor, banco, billetera_digital u otro, y saldo inicial).`,
    consultar: `Devuelve una cuenta financiera por su id.`,
  },
  resumenAlta: (e) => `Crear cuenta "${e.nombre}" (${e.tipo}).`,
  claveIdAlta: 'cuentaId',
  reglas: {},
  insertar: async (tx: Ejecutor, e: z.infer<typeof esquemaCuentaCrear>) => {
    const [f] = await tx
      .insert(s.cuentasFinancieras)
      .values({ nombre: e.nombre, tipo: e.tipo, saldoInicial: e.saldoInicial ?? '0', saldoActual: e.saldoInicial ?? '0' })
      .returning({ id: s.cuentasFinancieras.id })
    return f.id
  },
} satisfies EspecificacionMaestro<'cuentas', typeof esquemaCuentaCrear>

/** Sin operaciones generadas: ver el encabezado del archivo. */
export const operacionesCuentas = definirOperacionesMaestro(cuentas, { buscar: false, crear: false, consultar: false })
export const ESPECIFICACION_CUENTAS = cuentas
