// Adaptador de postgres.js a la interfaz ConexionMigracion. Único lugar que lo implementa.
// Lo usan scripts/migrar.ts y scripts/verificar-linea-base.ts. Los tests no lo importan.

import type postgres from 'postgres';
import type { ConexionMigracion } from './migrador';

export function adaptarPostgres(ejecutor: postgres.Sql | postgres.TransactionSql, raiz: postgres.Sql | null): ConexionMigracion {
  return {
    async consultar(texto, parametros) {
      const filas = parametros
        ? await ejecutor.unsafe(texto, parametros as postgres.ParameterOrJSON<never>[])
        : await ejecutor.unsafe(texto);
      return [...filas] as Record<string, unknown>[];
    },
    async transaccion<T>(fn: (tx: ConexionMigracion) => Promise<T>, opciones?: { soloLectura?: boolean }): Promise<T> {
      if (!raiz) throw new Error('transacciones anidadas no soportadas');
      const resultado = await raiz.begin(async (tx) => {
        if (opciones?.soloLectura) await tx.unsafe('SET TRANSACTION READ ONLY');
        return fn(adaptarPostgres(tx, null));
      });
      return resultado as T;
    },
  };
}
