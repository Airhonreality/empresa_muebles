// lib/ops/entidades/catalogo.ts
// Operaciones de catálogo (plan M2), solo lectura. catalogo.espacios portada desde lib/asistente/ops/catalogo.ts.
import { z } from 'zod'
import { TIPOS_ESPACIO } from '../../catalogos/tipos-espacio'
import { definir } from '../definir'

export const catalogoEspacios = definir({
  nombre: 'catalogo.espacios',
  dominio: 'catalogo',
  tipo: 'lectura',
  permiso: 'catalogo:leer',
  superficies: ['chat', 'mcp'],
  entrada: z.strictObject({}),
  salida: z.object({ espacios: z.array(z.object({ valor: z.string(), etiqueta: z.string() })) }),
  ejecutar: async () => ({ espacios: TIPOS_ESPACIO.map((t) => ({ valor: t.codigo, etiqueta: t.label })) }),
})
