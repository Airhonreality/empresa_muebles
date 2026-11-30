'use client'
// Harness de pruebas: monta MoneyInput con el contrato real y expone el valor emitido al padre
// en un <pre> para que la prueba lo lea sin depender de la base.
import { useState } from 'react'
import { MoneyInput } from '@/components/veta/money-input'

export function MoneyInputHarness({ valorInicial = '' }: { valorInicial?: string }) {
  const [valor, setValor] = useState(valorInicial)
  return (
    <div style={{ padding: 16, background: '#f5f1ea' }}>
      <MoneyInput label="Monto" value={valor} onChange={setValor} />
      <pre data-testid="enviado">{valor}</pre>
    </div>
  )
}
