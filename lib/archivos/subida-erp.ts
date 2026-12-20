// lib/archivos/subida-erp.ts
// Decisión de la subida de archivos del ERP (lib/r2/upload.ts, uploadArchivoToR2). Es pura: recibe la sesión ya leída
// y los bytes, y no toca la cookie ni R2. Así se prueba sin navegador ni base de datos.
//
// Orden de decisión (no cambiar):
//   1. Sin sesión de empleado: no se sube nada.
//   2. La carpeta tiene que ser de un destino registrado (lib/archivos/destinos.ts). El cliente no elige la carpeta.
//   3. El rol de la sesión tiene que tener el permiso del destino (el mismo que la acción que guarda el registro).
//   4. Tamaño máximo de 8 MiB.
//   5. El formato se decide por el contenido, y el destino tiene que aceptarlo. El tipo MIME que declara el navegador
//      no cuenta: el archivo se guarda con el MIME que corresponde a lo que realmente contiene.
import type { SesionEmpleado } from '../auth/session'
import { tienePermiso } from '../ops/autorizar'
import { resolverDestinoPorPrefijo, type DestinoArchivo } from './destinos'
import { identificarArchivo, listarFormatos, nombreSeguro, type TipoDetectado } from './subida'

/** Límite de la subida del ERP: 8 MiB. Está debajo del límite de cuerpo de Next (10 MB en next.config). */
export const LIMITE_BYTES_SUBIDA_ERP = 8 * 1024 * 1024

export type DecisionSubidaErp =
  | { ok: true; destino: DestinoArchivo; formato: TipoDetectado; nombre: string }
  | { ok: false; motivo: string }

export function decidirSubidaErp(entrada: {
  sesion: Pick<SesionEmpleado, 'rol'> | null
  prefijo: string
  nombre: string
  bytes: Buffer
}): DecisionSubidaErp {
  if (!entrada.sesion) return { ok: false, motivo: 'Inicia sesión en el ERP para subir archivos.' }
  if (!entrada.nombre.trim()) return { ok: false, motivo: 'El archivo no tiene nombre.' }

  const destino = resolverDestinoPorPrefijo(entrada.prefijo)
  if (!destino) return { ok: false, motivo: 'Esta carpeta no admite subidas desde el ERP.' }
  if (!tienePermiso(entrada.sesion, destino.permiso)) {
    return { ok: false, motivo: 'Tu rol no puede subir archivos en esta sección.' }
  }

  if (entrada.bytes.length > LIMITE_BYTES_SUBIDA_ERP) {
    return { ok: false, motivo: `El archivo supera el límite de ${LIMITE_BYTES_SUBIDA_ERP / 1024 / 1024} MB.` }
  }

  const identificado = identificarArchivo(entrada.bytes, entrada.nombre)
  if (!identificado.ok) return { ok: false, motivo: identificado.motivo }
  if (!destino.formatos.includes(identificado.formato.tipo)) {
    return { ok: false, motivo: `Este campo solo admite ${listarFormatos(destino.formatos)}.` }
  }

  return {
    ok: true,
    destino,
    formato: identificado.formato,
    nombre: nombreSeguro(entrada.nombre, identificado.formato.extension),
  }
}
