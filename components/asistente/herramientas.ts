// Herramientas que el asistente puede usar: tipo y agrupación por dominio (sin React).

export interface HerramientaHabilitable {
  nombre: string;
  dominio: string;
  operacion: string;
  descripcion: string;
  esEscritura: boolean;
}

/** Agrupa las herramientas por dominio, conservando el orden en que llegan del servidor. */
export function agruparHerramientas(herramientas: HerramientaHabilitable[]): Array<[string, HerramientaHabilitable[]]> {
  const mapa = new Map<string, HerramientaHabilitable[]>();
  for (const h of herramientas) mapa.set(h.dominio, [...(mapa.get(h.dominio) ?? []), h]);
  return [...mapa.entries()];
}

/** Lista nueva de herramientas al marcar o desmarcar una. Sin duplicados. */
export function alternarHerramienta(actuales: string[], nombre: string, marcada: boolean): string[] {
  if (marcada) return actuales.includes(nombre) ? actuales : [...actuales, nombre];
  return actuales.filter((n) => n !== nombre);
}
