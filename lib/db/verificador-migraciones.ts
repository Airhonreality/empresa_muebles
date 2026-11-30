// Verificador de línea base de migraciones (plan maestro F1).
//
// Para cada archivo de drizzle/v3 deriva, a partir de su SQL, los objetos que el archivo
// crea o elimina (tipos enum, tablas, columnas, restricciones, índices, funciones, triggers,
// y cambios de nulabilidad) y comprueba si esos objetos existen en la base real.
// Es SOLO análisis: no conecta a ninguna base. La introspección la hace scripts/verificar-linea-base.ts
// dentro de una transacción READ ONLY.
//
// Veredictos:
//   completo        todos los objetos vigentes del archivo están en la base y no hay sentencias de datos.
//   parcial         falta al menos un objeto vigente (o el archivo no dejó ningún rastro).
//   no_verificable  los objetos están, pero el archivo contiene sentencias de datos
//                   (INSERT/UPDATE/DELETE/SELECT) o cambios que no se pueden comprobar por existencia,
//                   o no tiene objetos vigentes que comprobar.
//
// "Vigente" = no reemplazado por un archivo posterior. Si el archivo 0027 crea una columna y
// el 0028 la elimina, el requisito de 0027 no cuenta: lo que se verifica es el estado final.

export interface Introspeccion {
  tipos: Set<string>;
  tablas: Set<string>;
  /** Secuencias de `public`. Opcional: si falta, no hay secuencias conocidas. */
  secuencias?: Set<string>;
  /** tabla -> columna -> es nulable */
  columnas: Map<string, Map<string, boolean>>;
  restricciones: Set<string>;
  indices: Set<string>;
  funciones: Set<string>;
  /** `${tabla}.${trigger}` */
  triggers: Set<string>;
}

type Objeto =
  | { kind: 'tipo' | 'tabla' | 'restriccion' | 'indice' | 'funcion' | 'secuencia'; nombre: string }
  | { kind: 'columna'; tabla: string; nombre: string }
  | { kind: 'trigger'; tabla: string; nombre: string };

export interface Requisito {
  /** Identidad del objeto para saber si un archivo posterior lo reemplaza. */
  clave: string;
  descripcion: string;
  rol: 'existencia' | 'ausencia' | 'nulabilidad';
  objeto: Objeto;
  /** Solo para rol `nulabilidad`. */
  nulable?: boolean;
}

export interface AnalisisMigracion {
  requisitos: Requisito[];
  noVerificables: string[];
}

export type Veredicto = 'completo' | 'parcial' | 'no_verificable';

export interface ResultadoArchivo {
  version: string;
  veredicto: Veredicto;
  vigentes: number;
  faltantes: string[];
  superados: string[];
  noVerificables: string[];
  razon: string;
}

// Identificador SQL: entre comillas dobles, o sin comillas.
const ID = `(?:"(?:[^"]|"")+"|[A-Za-z_][A-Za-z0-9_$]*)`;
// Nombre calificado opcionalmente con esquema: "public"."tabla" o tabla.
const QN = `(?:(${ID})\\s*\\.\\s*)?(${ID})`;

/** Quita comillas de un identificador; sin comillas se pliega a minúsculas, como Postgres. */
export function nombreId(id: string): string {
  return id.startsWith('"') ? id.slice(1, -1).replace(/""/g, '"') : id.toLowerCase();
}

/** Postgres trunca identificadores a 63 bytes. Se aplica a todo nombre antes de comparar. */
export function pgNombre(nombre: string): string {
  return nombre.slice(0, 63);
}

/** Divide SQL en sentencias por ';' respetando comillas simples/dobles, $$...$$ y comentarios. */
export function dividirSentencias(texto: string): string[] {
  const salida: string[] = [];
  let buf = '';
  let i = 0;
  let etiquetaDolar: string | null = null;
  while (i < texto.length) {
    const ch = texto[i];
    if (etiquetaDolar) {
      if (texto.startsWith(etiquetaDolar, i)) {
        buf += etiquetaDolar;
        i += etiquetaDolar.length;
        etiquetaDolar = null;
      } else {
        buf += ch;
        i++;
      }
      continue;
    }
    if (ch === "'" || ch === '"') {
      let j = i + 1;
      while (j < texto.length) {
        if (texto[j] === ch) {
          if (texto[j + 1] === ch) {
            j += 2;
            continue;
          }
          break;
        }
        j++;
      }
      buf += texto.slice(i, j + 1);
      i = j + 1;
      continue;
    }
    if (ch === '-' && texto[i + 1] === '-') {
      const fin = texto.indexOf('\n', i);
      i = fin === -1 ? texto.length : fin;
      continue;
    }
    if (ch === '/' && texto[i + 1] === '*') {
      const fin = texto.indexOf('*/', i + 2);
      i = fin === -1 ? texto.length : fin + 2;
      continue;
    }
    if (ch === '$') {
      const m = /^\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$/.exec(texto.slice(i, i + 64));
      if (m) {
        etiquetaDolar = m[0];
        buf += m[0];
        i += m[0].length;
        continue;
      }
    }
    if (ch === ';') {
      if (buf.trim()) salida.push(buf.trim());
      buf = '';
      i++;
      continue;
    }
    buf += ch;
    i++;
  }
  if (buf.trim()) salida.push(buf.trim());
  return salida;
}

/** Divide por `separador` solo en el nivel superior (fuera de paréntesis y comillas). */
export function dividirNivelSuperior(texto: string, separador: string): string[] {
  const partes: string[] = [];
  let profundidad = 0;
  let buf = '';
  let i = 0;
  while (i < texto.length) {
    const ch = texto[i];
    if (ch === "'" || ch === '"') {
      let j = i + 1;
      while (j < texto.length && texto[j] !== ch) j++;
      buf += texto.slice(i, j + 1);
      i = j + 1;
      continue;
    }
    if (ch === '(') profundidad++;
    if (ch === ')') profundidad--;
    if (ch === separador && profundidad === 0) {
      partes.push(buf.trim());
      buf = '';
    } else {
      buf += ch;
    }
    i++;
  }
  if (buf.trim()) partes.push(buf.trim());
  return partes;
}

const ETIQUETA = (texto: string) => texto.slice(0, 80).replace(/\s+/g, ' ');

function requisitoTabla(tabla: string, rol: Requisito['rol']): Requisito {
  return { clave: `tabla:${tabla}`, descripcion: `tabla ${tabla}`, rol, objeto: { kind: 'tabla', nombre: tabla } };
}

function requisitoSimple(
  kind: 'tipo' | 'restriccion' | 'indice' | 'funcion' | 'secuencia',
  nombre: string,
  rol: Requisito['rol'],
): Requisito {
  return {
    clave: `${kind}:${nombre}`,
    descripcion: `${kind} ${nombre}`,
    rol,
    objeto: { kind, nombre },
  };
}

function requisitoColumna(tabla: string, columna: string, rol: Requisito['rol'], nulable?: boolean): Requisito {
  const descripcion =
    rol === 'nulabilidad'
      ? `columna ${tabla}.${columna} ${nulable ? 'DROP NOT NULL' : 'SET NOT NULL'}`
      : `columna ${tabla}.${columna}`;
  return {
    clave: `columna:${tabla}.${columna}`,
    descripcion,
    rol,
    nulable,
    objeto: { kind: 'columna', tabla, nombre: columna },
  };
}

function requisitoTrigger(tabla: string, nombre: string, rol: Requisito['rol']): Requisito {
  return {
    clave: `trigger:${tabla}.${nombre}`,
    descripcion: `trigger ${nombre} en ${tabla}`,
    rol,
    objeto: { kind: 'trigger', tabla, nombre },
  };
}

/** Analiza las sentencias de nivel superior (y, recursivamente, las de bloques DO). */
function analizarSentencia(
  sEntrada: string,
  enDo: boolean,
  salida: AnalisisMigracion,
): void {
  // Dentro de un DO, la sentencia puede venir precedida por BEGIN/THEN/ELSE/LOOP/DECLARE (no hay ';' entre ellos).
  const s = enDo ? sEntrada.replace(/^((?:BEGIN|THEN|ELSE|LOOP|DECLARE)\b\s*)+/i, '') : sEntrada;
  const n = s.replace(/\s+/g, ' ').trim();

  // Bloques DO: el cuerpo se analiza como sentencias propias.
  const doMatch = /^DO\s+(\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$)/i.exec(s);
  if (doMatch) {
    const etiqueta = doMatch[1];
    const inicio = s.indexOf(etiqueta) + etiqueta.length;
    const fin = s.lastIndexOf(etiqueta);
    const cuerpo = s.slice(inicio, fin);
    analizarCuerpoDo(cuerpo, salida);
    return;
  }

  let m: RegExpMatchArray | null;

  if ((m = new RegExp(`^CREATE TYPE ${QN} AS ENUM`, 'i').exec(n))) {
    salida.requisitos.push(requisitoSimple('tipo', pgNombre(nombreId(m[2])), 'existencia'));
    return;
  }

  const t = s.trim();
  if ((m = new RegExp(`^CREATE TABLE (?:IF NOT EXISTS )?${QN}\\s*\\(`, 'i').exec(t))) {
    const tabla = nombreId(m[2]);
    salida.requisitos.push(requisitoTabla(pgNombre(tabla), 'existencia'));
    const abre = t.indexOf('(', (m.index ?? 0) + m[0].length - 1);
    const cierra = t.lastIndexOf(')');
    const cuerpo = t.slice(abre + 1, cierra);
    for (const item of dividirNivelSuperior(cuerpo, ',')) {
      const it = item.replace(/\s+/g, ' ');
      let c: RegExpMatchArray | null;
      if ((c = new RegExp(`^CONSTRAINT (${ID})`, 'i').exec(it))) {
        salida.requisitos.push(requisitoSimple('restriccion', pgNombre(nombreId(c[1])), 'existencia'));
      } else if (/^(PRIMARY|UNIQUE|FOREIGN|CHECK)\b/i.test(it)) {
        // Sin nombre explícito: no se verifica.
      } else if ((c = new RegExp(`^(${ID})`).exec(it))) {
        salida.requisitos.push(requisitoColumna(pgNombre(tabla), nombreId(c[1]), 'existencia'));
      }
    }
    return;
  }

  if ((m = new RegExp(`^ALTER TABLE (?:ONLY )?${QN} (.*)$`, 'i').exec(s.trim().replace(/\s+/g, ' ')))) {
    const tabla = pgNombre(nombreId(m[2]));
    for (const accion of dividirNivelSuperior(m[3], ',')) {
      let a: RegExpMatchArray | null;
      if ((a = new RegExp(`^ADD COLUMN (?:IF NOT EXISTS )?(${ID})`, 'i').exec(accion))) {
        salida.requisitos.push(requisitoColumna(tabla, nombreId(a[1]), 'existencia'));
      } else if ((a = new RegExp(`^ADD CONSTRAINT (${ID})`, 'i').exec(accion))) {
        salida.requisitos.push(requisitoSimple('restriccion', pgNombre(nombreId(a[1])), 'existencia'));
      } else if ((a = new RegExp(`^DROP COLUMN (?:IF EXISTS )?(${ID})`, 'i').exec(accion))) {
        salida.requisitos.push(requisitoColumna(tabla, nombreId(a[1]), 'ausencia'));
      } else if ((a = new RegExp(`^DROP CONSTRAINT (?:IF EXISTS )?(${ID})`, 'i').exec(accion))) {
        salida.requisitos.push(requisitoSimple('restriccion', pgNombre(nombreId(a[1])), 'ausencia'));
      } else if ((a = new RegExp(`^ALTER COLUMN (${ID}) SET NOT NULL`, 'i').exec(accion))) {
        salida.requisitos.push(requisitoColumna(tabla, nombreId(a[1]), 'nulabilidad', false));
      } else if ((a = new RegExp(`^ALTER COLUMN (${ID}) DROP NOT NULL`, 'i').exec(accion))) {
        salida.requisitos.push(requisitoColumna(tabla, nombreId(a[1]), 'nulabilidad', true));
      } else if (/^ALTER COLUMN \S+ SET DEFAULT\b/i.test(accion)) {
        // Los defaults no son objetos de existencia. Su igualdad la cubre la comparación de pg_dump (ver M0-baseline.md).
      } else if ((a = new RegExp(`^RENAME COLUMN (${ID}) TO (${ID})`, 'i').exec(accion))) {
        salida.requisitos.push(requisitoColumna(tabla, nombreId(a[1]), 'ausencia'));
        salida.requisitos.push(requisitoColumna(tabla, nombreId(a[2]), 'existencia'));
      } else {
        salida.noVerificables.push(`ALTER TABLE ${tabla}: ${ETIQUETA(accion)}`);
      }
    }
    return;
  }

  if ((m = new RegExp(`^CREATE (?:UNIQUE )?INDEX (?:CONCURRENTLY )?(?:IF NOT EXISTS )?(${ID})`, 'i').exec(n))) {
    salida.requisitos.push(requisitoSimple('indice', pgNombre(nombreId(m[1])), 'existencia'));
    return;
  }

  if ((m = new RegExp(`^CREATE (?:OR REPLACE )?FUNCTION ${QN}\\s*\\(`, 'i').exec(n))) {
    salida.requisitos.push(requisitoSimple('funcion', pgNombre(nombreId(m[2])), 'existencia'));
    return;
  }

  if ((m = new RegExp(`^CREATE SEQUENCE (?:IF NOT EXISTS )?${QN}`, 'i').exec(n))) {
    salida.requisitos.push(requisitoSimple('secuencia', pgNombre(nombreId(m[2])), 'existencia'));
    return;
  }

  if ((m = new RegExp(`^CREATE (?:OR REPLACE )?TRIGGER (${ID}) .*? ON (?:ONLY )?${QN}`, 'i').exec(n))) {
    salida.requisitos.push(requisitoTrigger(pgNombre(nombreId(m[3])), pgNombre(nombreId(m[1])), 'existencia'));
    return;
  }

  if ((m = new RegExp(`^DROP TRIGGER (?:IF EXISTS )?(${ID}) ON (?:ONLY )?${QN}`, 'i').exec(n))) {
    salida.requisitos.push(requisitoTrigger(pgNombre(nombreId(m[3])), pgNombre(nombreId(m[1])), 'ausencia'));
    return;
  }

  if ((m = new RegExp(`^DROP TABLE (?:IF EXISTS )?${QN}`, 'i').exec(n))) {
    salida.requisitos.push(requisitoTabla(pgNombre(nombreId(m[2])), 'ausencia'));
    return;
  }

  if ((m = new RegExp(`^DROP TYPE (?:IF EXISTS )?${QN}`, 'i').exec(n))) {
    salida.requisitos.push(requisitoSimple('tipo', pgNombre(nombreId(m[2])), 'ausencia'));
    return;
  }

  if (enDo) {
    // Dentro de un DO, las sentencias de control (IF, LOOP, EXCEPTION, RAISE...) no son datos.
    // Solo se marcan las de escritura de datos.
    if (/\b(INSERT\s+INTO|UPDATE\s+\S+\s+SET|DELETE\s+FROM|PERFORM|MERGE\s+INTO|TRUNCATE)\b/i.test(n)) {
      salida.noVerificables.push(`bloque DO con datos: ${ETIQUETA(n)}`);
    }
    return;
  }

  if (/^ALTER SEQUENCE\s/i.test(n) && /\bOWNED BY\b/i.test(n)) {
    // Propiedad de secuencias: no es objeto de existencia (fuera de alcance, ver M0-baseline.md).
    return;
  }

  if (/^(INSERT|UPDATE|DELETE|SELECT|WITH|MERGE|TRUNCATE|COPY)\b/i.test(n)) {
    salida.noVerificables.push(`sentencia de datos: ${ETIQUETA(n)}`);
    return;
  }

  salida.noVerificables.push(`sentencia no reconocida: ${ETIQUETA(n)}`);
}

/** Cuerpo de un DO. Si hay EXECUTE format(...) con CREATE TRIGGER, se toman los triggers de la lista ARRAY[...]. */
function analizarCuerpoDo(cuerpo: string, salida: AnalisisMigracion): void {
  for (const sub of dividirSentencias(cuerpo)) {
    analizarSentencia(sub, true, salida);
  }
  if (/EXECUTE\s+format\s*\(/i.test(cuerpo)) {
    const trig = /CREATE TRIGGER\s+(\w+)/i.exec(cuerpo);
    const lista = /ARRAY\[([^\]]*)\]/i.exec(cuerpo);
    if (trig && lista) {
      for (const t of lista[1].matchAll(/'([^']+)'/g)) {
        salida.requisitos.push(requisitoTrigger(pgNombre(t[1]), pgNombre(trig[1]), 'existencia'));
      }
    } else if (trig) {
      salida.noVerificables.push(`trigger ${trig[1]} creado con EXECUTE format sin lista de tablas reconocible`);
    }
  }
}

/** Extrae requisitos y sentencias no verificables de un archivo SQL. Pura. */
export function analizarMigracion(sql: string): AnalisisMigracion {
  const salida: AnalisisMigracion = { requisitos: [], noVerificables: [] };
  for (const s of dividirSentencias(sql)) {
    analizarSentencia(s, false, salida);
  }
  return salida;
}

function estaPresente(objeto: Objeto, intro: Introspeccion): boolean {
  switch (objeto.kind) {
    case 'tipo':
      return intro.tipos.has(pgNombre(objeto.nombre));
    case 'tabla':
      return intro.tablas.has(objeto.nombre);
    case 'columna':
      return intro.columnas.get(objeto.tabla)?.has(objeto.nombre) ?? false;
    case 'restriccion':
      return intro.restricciones.has(pgNombre(objeto.nombre));
    case 'indice':
      return intro.indices.has(pgNombre(objeto.nombre));
    case 'funcion':
      return intro.funciones.has(pgNombre(objeto.nombre));
    case 'trigger':
      return intro.triggers.has(`${objeto.tabla}.${pgNombre(objeto.nombre)}`);
    case 'secuencia':
      return intro.secuencias?.has(pgNombre(objeto.nombre)) ?? false;
  }
}

function cumple(req: Requisito, intro: Introspeccion): boolean {
  if (req.rol === 'ausencia') return !estaPresente(req.objeto, intro);
  if (req.rol === 'existencia') return estaPresente(req.objeto, intro);
  // nulabilidad
  if (req.objeto.kind !== 'columna') return false;
  const nulable = intro.columnas.get(req.objeto.tabla)?.get(req.objeto.nombre);
  return nulable !== undefined && nulable === req.nulable;
}

/** Un requisito queda reemplazado si un requisito posterior (en otro archivo o más adelante en el mismo) toca el mismo objeto de otra forma. */
function reemplazado(r: Requisito, posteriores: Requisito[]): boolean {
  return posteriores.some((s) => {
    if (s.clave !== r.clave) return false;
    if (s.rol === 'ausencia') return true;
    if (r.rol === 'ausencia') return s.rol === 'existencia';
    if (r.rol === 'nulabilidad') return s.rol === 'nulabilidad' || s.rol === 'existencia';
    return false;
  });
}

/** Sentencias no verificables por existencia que son de DATOS (lo que `efectosDatos` puede cubrir). */
export function esSentenciaDeDatos(noVerificable: string): boolean {
  return noVerificable.startsWith('sentencia de datos:') || noVerificable.startsWith('bloque DO con datos:');
}

/**
 * Evalúa todos los archivos (en orden) contra la introspección de la base.
 * `efectosDatos`: versión -> true si una comprobación de SOLO LECTURA confirmó que el efecto de sus
 * sentencias de datos ya está en la base (ver lib/db/comprobaciones-datos.ts). Solo cubre archivos
 * cuyas sentencias no verificables son todas de datos; cualquier otra sentencia sigue sin verificar.
 */
export function evaluarLineaBase(
  archivos: { version: string; sql: string }[],
  intro: Introspeccion,
  efectosDatos: Map<string, boolean> = new Map(),
): ResultadoArchivo[] {
  const analisis = archivos.map((a) => analizarMigracion(a.sql));
  // Orden global de requisitos: archivo, luego posición dentro del archivo.
  const global: { archivo: number; pos: number; req: Requisito }[] = [];
  analisis.forEach((a, archivo) => a.requisitos.forEach((req, pos) => global.push({ archivo, pos, req })));

  return archivos.map((archivo, i) => {
    const propios = global.filter((g) => g.archivo === i);
    const vigentes: Requisito[] = [];
    const superados: string[] = [];
    for (const g of propios) {
      const posteriores = global
        .filter((h) => h.archivo > g.archivo || (h.archivo === g.archivo && h.pos > g.pos))
        .map((h) => h.req);
      if (reemplazado(g.req, posteriores)) superados.push(g.req.descripcion);
      else vigentes.push(g.req);
    }
    const faltantes = vigentes.filter((r) => !cumple(r, intro)).map((r) => r.descripcion);
    const noVerificables = analisis[i].noVerificables;

    let veredicto: ResultadoArchivo['veredicto'];
    let razon: string;
    if (faltantes.length > 0) {
      veredicto = 'parcial';
      const presentes = vigentes.length - faltantes.length;
      razon =
        presentes === 0
          ? `ningún objeto vigente presente (${faltantes.length}); el archivo no parece aplicado`
          : `faltan ${faltantes.length} de ${vigentes.length} objetos vigentes`;
    } else if (noVerificables.length > 0 && efectosDatos.get(archivo.version) === true && noVerificables.every(esSentenciaDeDatos)) {
      veredicto = 'completo';
      razon = `${vigentes.length} objetos vigentes presentes; efecto de sus ${noVerificables.length} sentencia(s) de datos comprobado en solo lectura`;
    } else if (noVerificables.length > 0) {
      veredicto = 'no_verificable';
      razon = `objetos presentes (${vigentes.length}); con sentencias no verificables por existencia (${noVerificables.length})`;
    } else if (vigentes.length === 0) {
      veredicto = 'no_verificable';
      razon = 'sin objetos vigentes que comprobar (todo lo que crea fue reemplazado por archivos posteriores)';
    } else {
      veredicto = 'completo';
      razon = `${vigentes.length} objetos vigentes presentes`;
    }
    return {
      version: archivo.version,
      veredicto,
      vigentes: vigentes.length,
      faltantes,
      superados,
      noVerificables,
      razon,
    };
  });
}
