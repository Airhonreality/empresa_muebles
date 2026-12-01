// Punto de entrada del subsistema de datos para componentes React: tipos de dominio (contracts.ts) y
// el bus de cambios de la base (StoreChangeProvider). Las pantallas no leen datos de un store global:
// cada una usa consultas TanStack Query escopadas (lib/data/queries/*) y se invalida por NOTIFY.
export { StoreChangeProvider, useStoreChange } from './StoreChangeProvider'
export type { StoreChangeInfo } from './StoreChangeProvider'
export { SHOP_CATEGORIAS } from './contracts'
export type {
  Proyecto, EstadoProyecto, Cliente, EspacioVariante, ItemVariante, EspacioArtefacto, ProductoCatalogo, CampoPersonalizadoProducto,
  Parametro, Contrato, HitoPago, HitoPagoInput, DatosContratoNuevo, DatosContratoEdicion, UsuarioMock, TransicionesProyecto, ProyectosEstadosHistorial,
  Cronograma, CronogramaEtapa, LineaCronograma, EtapaCronograma, DesfaseCronograma, CausaDesfase,
  CheckProduccion, DesenlaceCheck, NovedadCritica, EstadoNovedadCritica, ComunicacionProgreso,
  SchemaProyecto, EstadoSchema, BomMaterial, OrigenBom, Verificacion, TipoGate, VeredictoGate,
  Retoma, CambioContrato, Persona, PersonaRol, RolCanonico, Modulo, Estimacion,
  OrdenTrabajo, TipoOrdenTrabajo, PedidoWeb, CitacionCalidad, Reproceso, OrigenReproceso,
  Instalacion, EstadoInstalacion, ActaEntrega, EstadoActaEntrega, CasoGarantia, EstadoCasoGarantia, CitaGarantia,
  CuentaFinanciera, MovimientoFinanciero, MovimientoManualInput, MovimientoManualEdicionInput, TipoMovimientoFinanciero, EstadoMovimientoFinanciero, ObligacionPendiente, OrigenObligacion, EstadoObligacion,
  Proveedor, ProveedorCuentaBancaria, TipoCuentaProveedor, TipoLlaveProveedor, Banco, OrdenCompra, EstadoOrdenCompra, MecanicaPagoOC, RegistroGateCaja, CuentaCobroProveedor, EstadoCuentaCobro,
  Categoria, ProductoTienda, CatalogoAcabado, CatalogoProductoAcabado, AcabadoMuestra,
  Portafolio, ModuloArtefacto, TipoModuloArtefacto, FuenteModuloArtefacto,
  ItemOrdenCompra, RecepcionMaterial, EstadoRecepcionMaterial, Herramienta, EstadoOperativoHerramienta,
  DocumentoProyecto, MacroFaseProyecto, AlojadorDocumento,
  BitacoraArticulo, BitacoraCategoria, Testimonio, AtributoTecnico,
  CatalogoEspacioArquitectonico,
  CategoriaNotaReunion, NotaReunion,
  GrupoItem, ContenedorDescriptivo,
  PlantillaEspacio, PlantillaGrupoHidratado, PlantillaItem,
  PropuestaVersion,
  Lead, EstadoLead, EventoConversionOffline, EstadoEnvioGoogle,
} from './contracts'

export { generarSlides } from './presentacion'
export type { TipoSlide } from './presentacion'
export { VarianteNoEliminableError } from './errors'
