// Ayudante de datos de prueba (plan M0). Todo dato lleva la marca `PRUEBA-INT-<suite>-` y cada
// prueba borra lo que creó, por id, y solo si la fila conserva la marca.

import type postgres from 'postgres';

export function marcaSuite(suite: string): string {
  return `PRUEBA-INT-${suite}-`;
}

/** Acumula los ids creados por una suite y los borra por id al final. Nunca borra por filtro. */
export class Fixtures {
  private readonly marca: string;
  private readonly clientes: string[] = [];

  constructor(
    private readonly sql: postgres.Sql,
    suite: string,
  ) {
    this.marca = marcaSuite(suite);
  }

  /** Nombre con marca para una fila de prueba. */
  nombre(etiqueta: string): string {
    return `${this.marca}${etiqueta}`;
  }

  async crearCliente(etiqueta: string): Promise<string> {
    const filas = await this.sql<{ id: string }[]>`
      INSERT INTO clientes (nombre, origen) VALUES (${this.nombre(etiqueta)}, 'manual') RETURNING id`;
    const id = filas[0].id;
    this.clientes.push(id);
    return id;
  }

  /** Borra los clientes creados. Antes de cada borrado comprueba la marca; si falta, no borra y lanza. */
  async limpiar(): Promise<number> {
    let borrados = 0;
    for (const id of this.clientes.splice(0)) {
      const [fila] = await this.sql<{ nombre: string }[]>`SELECT nombre FROM clientes WHERE id = ${id}`;
      if (!fila) continue;
      if (!fila.nombre.startsWith(this.marca)) {
        throw new Error(`no se borra cliente ${id}: no tiene la marca ${this.marca}`);
      }
      await this.sql`DELETE FROM clientes WHERE id = ${id} AND nombre LIKE ${this.marca + '%'}`;
      borrados++;
    }
    return borrados;
  }
}
