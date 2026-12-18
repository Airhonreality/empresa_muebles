import { redondearPesos, repartirHitos } from '../dinero/calculo'

/**
 * t-168: requisitos pendientes del modal de contrato.
 *
 * Módulo puro: sin React, sin store, sin I/O. Existe para que "el botón está deshabilitado"
 * sea una respuesta que el usuario pueda leer, no un estado mudo — y para que esa respuesta
 * se pueda testear sin montar nada (patrón `node:assert` + `npx tsx` del repo, ver AGENTS.md).
 *
 * Quién la usa: el modal de contrato (`app/erp/cotizador/ContratoModal.tsx`) para habilitar el
 * botón, y las acciones de servidor `crearContratoAction` / `actualizarContratoAction`
 * (lib/data/actions/core.ts) para rechazar un contrato incompleto. Es la MISMA función en los dos
 * lados: el servidor no puede aceptar lo que la pantalla no deja pasar. La tabla de casos de
 * `contrato-validacion.test.ts` ata las dos cosas para que una no se vuelva más laxa que la otra.
 */

/** Campo de la UI que bloquea la acción. Uno por requisito, para poder marcarlo en el formulario. */
export type CampoContrato =
  | 'cliente'
  | 'valorTotal'
  | 'hitos'
  | 'plazoSemanas'
  | 'fechaEntregaMaxima'
  | 'anexoPropuestaIdentificacion'

/** Requisito incumplido: qué campo es y el texto exacto que ve el usuario. */
export type RequisitoPendiente = {
  campo: CampoContrato
  mensaje: string
}

/** Todo lo que la validación necesita. Todo primitivo: esta función no sabe de clientes ni de hitos. */
export type EntradaValidacionContrato = {
  /** El proyecto tiene un cliente vinculado. */
  tieneCliente: boolean
  /** Nombre del cliente tal como está en el formulario (puede estar vacío). */
  nombreCliente: string
  /** Valor total como texto (viene de MoneyInput, no es número). */
  valorTotal: string
  /** Cantidad de hitos de pago cargados. */
  cantidadHitos: number
  /** Todos los hitos son de tipo porcentaje (si hay montos fijos, la suma no tiene que dar 100). */
  todosPorcentaje: boolean
  /** Suma de los hitos, en porcentaje. */
  sumaHitos: number
  /** t-195: valor total − suma de montos de hitos en pesos (reparto de lib/dinero/calculo).
   *  0 = cuadra. Si no se pasa, la regla en pesos no se evalúa (compatibilidad). */
  diferenciaMontosHitosCOP?: number
  /** Plazo en semanas hábiles, como texto. */
  plazoSemanas: string
  /** t-173: fecha de entrega del contrato, 'AAAA-MM-DD'. Es lo que sostiene la mora del 5 %. */
  fechaEntregaMaxima: string
  anexoPropuestaIdentificacion: string
}

/**
 * Devuelve TODOS los requisitos incumplidos, no solo el primero: el usuario tiene que ver la
 * lista completa de una vez, porque corregir de a uno en ida y vuelta es lo que hace que un
 * formulario se abandone.
 */
export function requisitosPendientes(e: EntradaValidacionContrato): RequisitoPendiente[] {
  const pendientes: RequisitoPendiente[] = []

  // t-169: el requisito es "que haya un contratante identificado", NO "que el proyecto ya
  // traiga cliente". Antes era `if (!e.tieneCliente)`, y como el modal solo sabía EDITAR un
  // cliente ya vinculado, un proyecto sin `clienteId` quedaba bloqueado para siempre: los
  // campos eran inertes, el botón muerto y el mensaje pedía elegir un cliente que no había
  // forma de elegir ahí. El nombre escrito a mano se crea y se vincula al guardar, así que
  // basta con que no esté vacío. Se conserva `tieneCliente` solo para decir qué hacer.
  if (!e.nombreCliente.trim()) {
    pendientes.push({
      campo: 'cliente',
      mensaje: e.tieneCliente
        ? 'El nombre del contratante está vacío. Escribilo en los datos del cliente.'
        : 'Elegí un cliente de la lista o escribí el nombre completo para crearlo y vincularlo al proyecto.',
    })
  }

  if (!(parseFloat(e.valorTotal) > 0)) {
    pendientes.push({
      campo: 'valorTotal',
      mensaje: 'El valor total tiene que ser un número mayor a 0.',
    })
  }

  if (e.cantidadHitos < 2) {
    pendientes.push({
      campo: 'hitos',
      mensaje: `Hacen falta al menos 2 hitos de pago y hay ${e.cantidadHitos}. Agregá otro hito en el plan de pagos.`,
    })
  }
  // Con 0 hitos la suma no es un dato, es la consecuencia de que no hay ninguno: no se reporta
  // para no listar dos veces el mismo problema con dos textos distintos.
  if (e.todosPorcentaje && e.cantidadHitos > 0 && !(Math.abs(e.sumaHitos - 100) < 0.01)) {
    pendientes.push({
      campo: 'hitos',
      mensaje: `La suma de los hitos por porcentaje es ${e.sumaHitos.toFixed(2)}% y tiene que ser 100%.`,
    })
  }

  // t-195: con montos fijos mezclados, la suma en pesos tiene que cuadrar con el valor total.
  if (
    e.diferenciaMontosHitosCOP !== undefined &&
    !e.todosPorcentaje &&
    e.cantidadHitos > 0 &&
    e.diferenciaMontosHitosCOP !== 0
  ) {
    const monto = Math.abs(e.diferenciaMontosHitosCOP).toLocaleString('es-CO')
    pendientes.push({
      campo: 'hitos',
      mensaje: `La suma de los hitos no coincide con el valor total: ${e.diferenciaMontosHitosCOP > 0 ? 'faltan' : 'sobran'} $${monto} COP.`,
    })
  }

  const plazo = parseInt(e.plazoSemanas, 10)
  if (!Number.isInteger(plazo) || plazo <= 0) {
    pendientes.push({
      campo: 'plazoSemanas',
      mensaje: 'El plazo tiene que ser un número entero de semanas hábiles mayor a 0.',
    })
  }

  // t-173: sin fecha de entrega el contrato se emite sin fecha, y sin fecha no hay contra qué
  // aplicar la retención del 5 %. Por eso es requisito, igual que el plazo.
  if (!/^\d{4}-\d{2}-\d{2}$/.test(e.fechaEntregaMaxima)) {
    pendientes.push({
      campo: 'fechaEntregaMaxima',
      mensaje: 'Falta la fecha de entrega. Es la fecha que se imprime en el contrato y la contra la que corre la mora.',
    })
  }

  if (!e.anexoPropuestaIdentificacion.trim()) {
    pendientes.push({
      campo: 'anexoPropuestaIdentificacion',
      mensaje:
        'Falta identificar el Anexo 1. Anotá cómo se identifica en papel la Propuesta impresa que se adjunta al correo.',
    })
  }

  return pendientes
}

/** El botón se habilita solo si no queda nada pendiente. Única fuente de verdad de ambos lados. */
export function esContratoValido(e: EntradaValidacionContrato): boolean {
  return requisitosPendientes(e).length === 0
}

/** Hito tal como lo guarda el formulario o la base: tipo, y monto/porcentaje como texto. */
export type HitoParaValidar = { tipo: 'percentage' | 'fixed'; monto: string }

/**
 * Deriva de los hitos y del valor total las cuentas que `requisitosPendientes` necesita.
 * Única fuente de estas cuentas: el modal y el servidor las piden aquí, así no pueden divergir.
 *
 * Un monto vacío o no numérico cuenta como 0. Antes el modal sumaba con
 * `sum + parseFloat(x) || 0`, que por precedencia de operadores devolvía 0 para toda la suma en
 * cuanto un solo hito estaba vacío; esta función suma cada monto ya convertido.
 */
export function derivarEntradaHitos(
  valorTotal: string,
  hitos: readonly HitoParaValidar[],
): Pick<EntradaValidacionContrato, 'cantidadHitos' | 'todosPorcentaje' | 'sumaHitos' | 'diferenciaMontosHitosCOP'> {
  const total = parseFloat(valorTotal) || 0
  const valores = hitos.map((h) => parseFloat(h.monto) || 0)
  const sumaHitos = valores.reduce((acc, v) => acc + v, 0)
  const montos = repartirHitos(
    total,
    hitos.map((h, i) => ({ tipo: h.tipo, valor: valores[i] })),
  )
  return {
    cantidadHitos: hitos.length,
    todosPorcentaje: hitos.every((h) => h.tipo === 'percentage'),
    sumaHitos,
    diferenciaMontosHitosCOP: redondearPesos(total) - montos.reduce((acc, m) => acc + m, 0),
  }
}
