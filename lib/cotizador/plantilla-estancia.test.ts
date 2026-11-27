// Prueba de traducción editor de estancia <-> acciones de plantilla. Ejecutar: npx tsx lib/cotizador/plantilla-estancia.test.ts
import assert from 'node:assert/strict'
import {
  prepararCrearItemPlantilla, prepararActualizarItemPlantilla, itemPlantillaComoItemVariante,
  MENSAJE_ITEM_LIBRE_EN_PLANTILLA, MENSAJE_REFERENCIAL_SIN_CATALOGO,
} from './plantilla-estancia'
import type { ItemVariante, PlantillaItem } from '@/lib/data/contracts'

const producto = { descripcion: 'Bisagra cierre suave', precioPublico: '25000.00' }

const itemCatalogo: ItemVariante = {
  id: 'it-1', varianteId: 'pl-1', catalogoId: 'prod-1', nombrePersonalizado: 'Bisagra cierre suave', cantidad: '2',
  precioUnitario: '25000.00', totalLinea: null, anulado: false, esReferencial: false, fuenteReferencial: null,
  grupoReferencial: null, comentario: null, grupoItemId: null, fotoUrl: null, marca: null, referencia: null, color: null,
  dimensiones: null, acabado: null, espesor: null, camposPersonalizados: [], jornadasDesarrolloTecnico: '0',
  jornadasEnsamblajeTaller: '0', jornadasInstalacionObra: '0', createdAt: '', updatedAt: '',
}

const itemReferencial: ItemVariante = {
  ...itemCatalogo, id: 'it-2', catalogoId: null, nombrePersonalizado: 'Nevera', precioUnitario: '2500000',
  esReferencial: true, fuenteReferencial: 'electrodomestico',
}

// Crear: ítem de catálogo guarda precio 0 y el nombre del producto como etiqueta.
assert.deepEqual(
  prepararCrearItemPlantilla({ catalogoId: 'prod-1', nombrePersonalizado: null, cantidad: '1', precioUnitario: '25000', esReferencial: false }, producto),
  { catalogoId: 'prod-1', nombrePersonalizado: 'Bisagra cierre suave', cantidad: '1', precioUnitario: '0', esReferencial: false, fuenteReferencial: null },
)

// Crear: búsqueda de catálogo con referencial marcado -> snapshot del producto, sin catálogo, fuente por defecto.
assert.deepEqual(
  prepararCrearItemPlantilla({ catalogoId: 'prod-1', nombrePersonalizado: null, cantidad: '1', precioUnitario: '1', esReferencial: true }, producto),
  { catalogoId: null, nombrePersonalizado: 'Bisagra cierre suave', cantidad: '1', precioUnitario: '25000.00', esReferencial: true, fuenteReferencial: 'otro' },
)

// Crear: ítem a medida referencial, sin catálogo, con precio propio.
assert.deepEqual(
  prepararCrearItemPlantilla({ catalogoId: null, nombrePersonalizado: ' Mármol ', cantidad: '1', precioUnitario: '900000', esReferencial: true }, undefined),
  { catalogoId: null, nombrePersonalizado: 'Mármol', cantidad: '1', precioUnitario: '900000', esReferencial: true, fuenteReferencial: 'otro' },
)

// Crear: ítem a medida no referencial -> sin catálogo ni referencial, se rechaza con mensaje claro.
assert.throws(
  () => prepararCrearItemPlantilla({ catalogoId: null, nombrePersonalizado: 'Repisa', cantidad: '1', precioUnitario: '1', esReferencial: false }, undefined),
  (e: Error) => e.message === MENSAJE_ITEM_LIBRE_EN_PLANTILLA,
)

// Actualizar: cantidad y grupo en un ítem de catálogo; el precio del parche se descarta.
assert.deepEqual(
  prepararActualizarItemPlantilla(itemCatalogo, { cantidad: '3', precioUnitario: '999', grupoItemId: 'gr-1' }, producto),
  { catalogoId: 'prod-1', esReferencial: false, fuenteReferencial: null, grupoReferencial: null, cantidad: '3', plantillaGrupoId: 'gr-1' },
)

// Actualizar: catálogo -> referencial desvincula el producto y toma su nombre y precio como propios.
assert.deepEqual(
  prepararActualizarItemPlantilla(itemCatalogo, { esReferencial: true }, producto),
  {
    catalogoId: null, nombrePersonalizado: 'Bisagra cierre suave', precioUnitario: '25000.00',
    esReferencial: true, fuenteReferencial: 'otro', grupoReferencial: null,
  },
)

// Actualizar: referencial -> catálogo sin producto indicado: se rechaza.
assert.throws(
  () => prepararActualizarItemPlantilla(itemReferencial, { esReferencial: false }, undefined),
  (e: Error) => e.message === MENSAJE_REFERENCIAL_SIN_CATALOGO,
)

// Actualizar: referencial -> catálogo con producto indicado: queda de catálogo, sin fuente.
assert.deepEqual(
  prepararActualizarItemPlantilla(itemReferencial, { esReferencial: false, catalogoId: 'prod-1' }, producto),
  { catalogoId: 'prod-1', esReferencial: false, fuenteReferencial: null, grupoReferencial: null },
)

// Actualizar: referencial conserva su precio propio y su fuente.
assert.deepEqual(
  prepararActualizarItemPlantilla(itemReferencial, { precioUnitario: '2400000' }, undefined),
  {
    catalogoId: null, esReferencial: true, fuenteReferencial: 'electrodomestico', grupoReferencial: null,
    precioUnitario: '2400000',
  },
)

// Mapeo a forma del editor: total de línea calculado, sin grupo y con nombre del parámetro vivo.
const itemPlantilla: PlantillaItem = {
  id: 'pi-1', plantillaEspacioId: 'pl-1', plantillaGrupoId: 'gr-1', catalogoId: 'prod-1',
  nombrePersonalizado: 'Bisagra cierre suave', cantidad: '2.00', precioUnitario: '25000.00', esReferencial: false,
  fuenteReferencial: null, grupoReferencial: null, orden: 0, createdAt: '', updatedAt: '',
}
const vista = itemPlantillaComoItemVariante(itemPlantilla)
assert.equal(vista.varianteId, 'pl-1')
assert.equal(vista.grupoItemId, 'gr-1')
assert.equal(vista.totalLinea, '50000')

console.log('plantilla-estancia: OK')
