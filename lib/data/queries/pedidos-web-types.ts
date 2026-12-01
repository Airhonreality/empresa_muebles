import type { Cliente, PedidoWeb, Proyecto } from '../contracts'

// Snapshot de lectura de la pantalla ERP de pedidos web (lecturas-pedidos-web.ts).
export interface PedidosWebSnapshot {
  pedidos: PedidoWeb[]
  clientes: Cliente[]
  proyectos: Proyecto[]
}
