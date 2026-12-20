"use server";

import { PREFIJO_PORTAFOLIO_POR_DEFECTO } from './prefijos'
// La escritura a R2 vive en persistir.ts, que no es "use server": este archivo sí lo es, y exportar desde aquí
// la publicaría como server action.
import { persistBufferToR2 } from "./persistir";
import { requireSesionEmpleado } from "../auth/session";
import { decidirSubidaErp } from "../archivos/subida-erp";

const MAX_CLONE_SIZE_BYTES = 5 * 1024 * 1024;
const CLONE_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
  Accept: "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8",
};

function isHttpUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Sube un archivo a Cloudflare R2 y devuelve su URL pública permanente.
 * @param input - FormData conteniendo 'file' y opcionalmente 'prefix', o directamente un objeto File.
 * @param prefixParam - Prefijo de carpeta en R2 si no se pasa en FormData (ej: 'catalogo', PREFIJO_COTIZADOR_ESPACIO_DISENIO).
 * @returns URL pública permanente en R2.
 */
export async function uploadFileToR2(
  input: FormData | File,
  prefixParam: string = PREFIJO_PORTAFOLIO_POR_DEFECTO
): Promise<CloneResult> {
  try {
    // Sin sesión de empleado no se escribe nada en el bucket público. Solo el ERP llama esta acción.
    if (!(await requireSesionEmpleado())) {
      return { ok: false, url: null, error: "Inicia sesión en el ERP para subir imágenes." };
    }

    let file: File;
    let prefix = prefixParam;

    if (typeof FormData !== "undefined" && input instanceof FormData) {
      const formFile = input.get("file");
      if (!formFile || !(formFile instanceof File)) {
        return { ok: false, url: null, error: "No se proporcionó ningún archivo en el formulario" };
      }
      file = formFile;
      const formPrefix = input.get("prefix");
      if (typeof formPrefix === "string" && formPrefix.trim()) {
        prefix = formPrefix.trim();
      }
    } else if (input instanceof File) {
      file = input;
    } else {
      return { ok: false, url: null, error: "Formato de entrada no válido para la subida de imagen" };
    }

    if (!file.type || !file.type.startsWith("image/")) {
      return { ok: false, url: null, error: "Solo se permiten archivos de imagen válidos (JPG, PNG, WebP, etc.)" };
    }

    const arrayBuffer = await file.arrayBuffer();
    const rawBuffer = Buffer.from(arrayBuffer);

    const url = await persistBufferToR2({ rawBuffer, mime: file.type, prefix, fileName: file.name });
    return { ok: true, url };
  } catch (error) {
    console.error("[uploadFileToR2]", error);
    const msg = error instanceof Error ? error.message : "Fallo en la conexión";
    return { ok: false, url: null, error: `No se pudo subir la imagen: ${msg}` };
  }
}

/**
 * Sube un archivo del ERP (fichas técnicas, planos, comprobantes) a Cloudflare R2 y devuelve su URL pública.
 * Antes de escribir exige: sesión de empleado, carpeta de un destino registrado, permiso de ese destino, tamaño
 * máximo y un formato que el destino acepta por su contenido (lib/archivos/subida-erp.ts). El archivo se guarda con
 * el MIME que corresponde a su contenido, no con el que declara el navegador, y sin pasar por la optimización de imagen.
 * @param input - FormData conteniendo 'file' y opcionalmente 'prefix', o directamente un objeto File.
 * @param prefixParam - Carpeta de R2 del destino (ej: PREFIJO_COTIZADOR_ARTEFACTO_ARCHIVOS). Sin una carpeta registrada, la subida se rechaza.
 * @returns URL pública permanente en R2.
 */
export async function uploadArchivoToR2(
  input: FormData | File,
  prefixParam: string = ""
): Promise<CloneResult> {
  try {
    const sesion = await requireSesionEmpleado();
    if (!sesion) {
      return { ok: false, url: null, error: "Inicia sesión en el ERP para subir archivos." };
    }

    let file: File;
    let prefix = prefixParam;

    if (typeof FormData !== "undefined" && input instanceof FormData) {
      const formFile = input.get("file");
      if (!formFile || !(formFile instanceof File)) {
        return { ok: false, url: null, error: "No se proporcionó ningún archivo en el formulario" };
      }
      file = formFile;
      const formPrefix = input.get("prefix");
      if (typeof formPrefix === "string" && formPrefix.trim()) {
        prefix = formPrefix.trim();
      }
    } else if (input instanceof File) {
      file = input;
    } else {
      return { ok: false, url: null, error: "Formato de entrada no válido para la subida de archivo" };
    }

    const rawBuffer = Buffer.from(await file.arrayBuffer());
    const decision = decidirSubidaErp({ sesion, prefijo: prefix, nombre: file.name, bytes: rawBuffer });
    if (!decision.ok) {
      return { ok: false, url: null, error: decision.motivo };
    }

    const url = await persistBufferToR2({
      rawBuffer,
      mime: decision.formato.mime,
      prefix: decision.destino.prefijo,
      fileName: decision.nombre,
    });
    return { ok: true, url };
  } catch (error) {
    console.error("[uploadArchivoToR2]", error);
    const msg = error instanceof Error ? error.message : "Fallo en la conexión";
    return { ok: false, url: null, error: `No se pudo subir el archivo: ${msg}` };
  }
}

/**
 * Clona una imagen remota (URL de un sitio externo) a Cloudflare R2 y devuelve su URL
 * pública permanente. Es la base de la "ley R2": toda referencia externa pasa por acá
 * antes de persistirse en la DB, para que la whitelist sea efectivamente estricta.
 * Porta el mecanismo legacy `persistAsset` de `main` (SmartImageInput/rehost).
 *
 * Devuelve un resultado estructurado en vez de lanzar: en producción Next.js reemplaza
 * cualquier mensaje de un throw en una Server Action por "An error occurred in the Server
 * Components render" (ocultando la causa real). Con { ok: false, error } el usuario y
 * el log ven el motivo real.
 */
export type CloneResult =
  | { ok: true; url: string }
  | { ok: false; url: null; error: string };

export async function clonarUrlAR2(sourceUrl: string, prefixParam: string = "general"): Promise<CloneResult> {
  try {
    // Sin sesión de empleado no se hace ninguna petición al sitio de origen ni se escribe en el bucket. Antes, cualquier
    // llamada anónima podía pedir al servidor que descargara una URL arbitraria.
    if (!(await requireSesionEmpleado())) {
      return { ok: false, url: null, error: "Inicia sesión en el ERP para clonar imágenes." };
    }

    const source = sourceUrl.trim();
    if (!isHttpUrl(source)) {
      return { ok: false, url: null, error: "La URL debe usar el protocolo http o https." };
    }

    const response = await fetch(source, { redirect: "follow", headers: CLONE_HEADERS });
    if (!response.ok) {
      return {
        ok: false,
        url: null,
        error: `La imagen no respondió (HTTP ${response.status}). La URL puede estar expirada o muerte.`,
      };
    }

    const mime = (response.headers.get("content-type") || "application/octet-stream").split(";")[0].trim();
    if (!mime.startsWith("image/")) {
      const hint = mime.startsWith("text/html")
        ? "La URL apunta a una página web, no a una imagen. Copia el enlace directo (clic derecho sobre la imagen → \"Copiar dirección de imagen\")."
        : `El contenido de la URL es '${mime}', no una imagen.`;
      return { ok: false, url: null, error: hint };
    }

    const rawBuffer = Buffer.from(await response.arrayBuffer());
    if (rawBuffer.byteLength > MAX_CLONE_SIZE_BYTES) {
      return {
        ok: false,
        url: null,
        error: `La imagen supera el límite de ${MAX_CLONE_SIZE_BYTES / 1024 / 1024} MB.`,
      };
    }

    let sourceName = "imagen";
    try {
      const base = new URL(source).pathname.split("/").pop() ?? "imagen";
      if (base) sourceName = base;
    } catch {
      // sourceURL ya validada http/https; no debería fallar
    }

    const url = await persistBufferToR2({ rawBuffer, mime, prefix: prefixParam, fileName: sourceName });
    return { ok: true, url };
  } catch (error) {
    console.error("[clonarUrlAR2]", error);
    const msg = error instanceof Error ? error.message : "Fallo en la conexión con el sitio de origen.";
    return { ok: false, url: null, error: `No se pudo clonar la imagen: ${msg}` };
  }
}

