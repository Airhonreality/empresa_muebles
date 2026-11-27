// Prueba de reglas de ítems de plantilla. Ejecutar: npx tsx lib/cotizador/plantilla-items.test.ts
import assert from 'node:assert/strict'
import { validarItemPlantilla, resolverNombrePrecioItem, normalizarItemParaPlantilla } from './plantilla-items'

// Catálogo válido: catalogoId presente, no referencial, sin fuente.
assert.deepEqual(
  validarItemPlantilla({ catalogoId: 'prod-1', esReferencial: false, fuenteReferencial: null }),
  { ok: true },
)

// Referencial válido: sin catálogo, con fuente.
assert.deepEqual(
  validarItemPlantilla({ catalogoId: null, esReferencial: true, fuenteReferencial: 'electrodomestico' }),
  { ok: true },
)

// Sin catálogo y sin referencial: inválido (el CHECK de 0039 lo rechazaría).
const sinNada = validarItemPlantilla({ catalogoId: null, esReferencial: false, fuenteReferencial: null })
assert.equal(sinNada.ok, false)

// catalogoId vacío o solo espacios cuenta como sin catálogo.
assert.equal(validarItemPlantilla({ catalogoId: '   ', esReferencial: false, fuenteReferencial: null }).ok, false)

// Referencial sin fuente: inválido.
const refSinFuente = validarItemPlantilla({ catalogoId: null, esReferencial: true, fuenteReferencial: null })
assert.equal(refSinFuente.ok, false)

// Fuente fuera del enumerado: inválida.
assert.equal(validarItemPlantilla({ catalogoId: null, esReferencial: true, fuenteReferencial: 'marciano' }).ok, false)

// Referencial con producto de catálogo: inválido (nombre y precio del referencial son propios).
assert.equal(validarItemPlantilla({ catalogoId: 'prod-1', esReferencial: true, fuenteReferencial: 'otro' }).ok, false)

// Catálogo con fuente: inválido (solo referencial lleva fuente).
assert.equal(validarItemPlantilla({ catalogoId: 'prod-1', esReferencial: false, fuenteReferencial: 'otro' }).ok, false)

// Lectura viva: ítem de catálogo toma nombre y precio del producto vigente, no de lo guardado.
assert.deepEqual(
  resolverNombrePrecioItem(
    { catalogoId: 'prod-1', nombrePersonalizado: 'nombre viejo', precioUnitario: '1' },
    { descripcion: 'Bisagra cierre suave', precioPublico: '25000.00' },
  ),
  { nombrePersonalizado: 'Bisagra cierre suave', precioUnitario: '25000.00' },
)

// Producto sin precio público: precio 0, no el guardado.
assert.deepEqual(
  resolverNombrePrecioItem(
    { catalogoId: 'prod-1', nombrePersonalizado: 'x', precioUnitario: '9' },
    { descripcion: 'Tirador', precioPublico: null },
  ),
  { nombrePersonalizado: 'Tirador', precioUnitario: '0' },
)

// Referencial: conserva su nombre y precio propios.
assert.deepEqual(
  resolverNombrePrecioItem(
    { catalogoId: null, nombrePersonalizado: 'Nevera', precioUnitario: '2500000' },
    undefined,
  ),
  { nombrePersonalizado: 'Nevera', precioUnitario: '2500000' },
)

// Copia a plantilla (H1): un ítem de catálogo marcado como referencial sin fuente pasa a ser de catálogo.
assert.deepEqual(
  normalizarItemParaPlantilla({ catalogoId: 'prod-1', esReferencial: true, fuenteReferencial: null }),
  { esReferencial: false, fuenteReferencial: null },
)
assert.deepEqual(
  normalizarItemParaPlantilla({ catalogoId: 'prod-1', esReferencial: true, fuenteReferencial: 'obra_civil' }),
  { esReferencial: false, fuenteReferencial: null },
)

// Copia a plantilla (H1): referencial sin producto y sin fuente recibe la fuente por defecto.
assert.deepEqual(
  normalizarItemParaPlantilla({ catalogoId: null, esReferencial: true, fuenteReferencial: null }),
  { esReferencial: true, fuenteReferencial: 'otro' },
)

// Copia a plantilla: referencial sin producto con fuente se conserva tal cual.
assert.deepEqual(
  normalizarItemParaPlantilla({ catalogoId: null, esReferencial: true, fuenteReferencial: 'electrodomestico' }),
  { esReferencial: true, fuenteReferencial: 'electrodomestico' },
)

// Copia a plantilla: sin producto y sin referencial no es copiable.
assert.equal(normalizarItemParaPlantilla({ catalogoId: null, esReferencial: false, fuenteReferencial: null }), null)

// Copia a plantilla: referencial con fuente fuera del enumerado no es copiable.
assert.equal(normalizarItemParaPlantilla({ catalogoId: null, esReferencial: true, fuenteReferencial: 'marciano' }), null)

console.log('plantilla-items: OK')
