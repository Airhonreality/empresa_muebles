// Predicado de garantía contractual. Lo usa el reporte de caso de garantía (lib/data/actions/f5.ts) y el portal del
// cliente lo muestra. Sin BD ni React.

/** P-20 R2: `dentro_garantia_contractual = fecha_reporte ≤ fecha_entrega + proyectos.garantiaAnios`. */
export function dentroGarantiaContractual(fechaEntrega: string, fechaReporte: string, garantiaAnios: number): boolean {
  const limite = new Date(fechaEntrega)
  limite.setFullYear(limite.getFullYear() + garantiaAnios)
  return new Date(fechaReporte).getTime() <= limite.getTime()
}
