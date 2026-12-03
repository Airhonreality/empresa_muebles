// Lectura de argumentos del CLI del migrador (scripts/migrar.ts). Pura: no lee el entorno ni el disco.
//
//   (sin banderas)                          listar (default). No escribe.
//   --marcar --version v1,v2 --confirmar H  registra sin ejecutar SQL (solo versiones `completo`).
//   --ejecutar-sql --confirmar H            ejecuta el SQL pendiente.
//   --permitir-produccion                   solo con --ejecutar-sql: quita el rechazo a producción.
//   --dir <carpeta>                         repetible. Por defecto: baseline/ y nuevas/ (en ese orden).
//                                           La raíz de drizzle/v3 es historia (0000-0040) y no se aplica.

/** Carpetas que forman la cadena vigente, en orden: línea base y luego migraciones nuevas. */
export const DIRECTORIOS_POR_DEFECTO: readonly string[] = ['drizzle/v3/baseline', 'drizzle/v3/nuevas'];

export type ModoCli = 'listar' | 'marcar' | 'ejecutar';

export interface ArgumentosMigrador {
  modo: ModoCli;
  urlVar: string;
  versiones: string[];
  confirmar?: string;
  permitirProduccion: boolean;
  dirs: string[];
}

export function leerArgumentosMigrador(argv: string[]): ArgumentosMigrador {
  let marcar = false;
  let ejecutarSql = false;
  let permitirProduccion = false;
  let urlVar = 'DATABASE_URL';
  const dirs: string[] = [];
  let confirmar: string | undefined;
  const versiones: string[] = [];

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const valor = (): string => {
      const v = argv[++i];
      if (v === undefined || v.startsWith('--')) throw new Error(`${a} requiere un valor`);
      return v;
    };
    switch (a) {
      case '--marcar':
        marcar = true;
        break;
      case '--ejecutar-sql':
        ejecutarSql = true;
        break;
      case '--permitir-produccion':
        permitirProduccion = true;
        break;
      case '--version':
        versiones.push(...valor().split(',').map((s) => s.trim()).filter(Boolean));
        break;
      case '--confirmar':
        confirmar = valor();
        break;
      case '--url-var':
        urlVar = valor();
        break;
      case '--dir':
        dirs.push(valor());
        break;
      default:
        throw new Error(`argumento desconocido: ${a}`);
    }
  }

  if (marcar && ejecutarSql) throw new Error('--marcar y --ejecutar-sql son excluyentes.');
  if (versiones.length > 0 && !marcar) throw new Error('--version solo aplica con --marcar.');
  if (marcar && versiones.length === 0) throw new Error('--marcar exige --version v1[,v2...].');
  if (permitirProduccion && !ejecutarSql) throw new Error('--permitir-produccion solo aplica con --ejecutar-sql.');
  if (confirmar !== undefined && !marcar && !ejecutarSql) {
    throw new Error('--confirmar solo aplica con --marcar o --ejecutar-sql.');
  }

  const modo: ModoCli = marcar ? 'marcar' : ejecutarSql ? 'ejecutar' : 'listar';
  return {
    modo,
    urlVar,
    versiones,
    confirmar,
    permitirProduccion,
    dirs: dirs.length > 0 ? dirs : [...DIRECTORIOS_POR_DEFECTO],
  };
}
