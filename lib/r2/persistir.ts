// lib/r2/persistir.ts
// Escritura de un archivo en R2 y URL pública. NO lleva "use server".
//
// Motivo: lib/r2/upload.ts sí lo lleva, y todo lo que se exporta de un archivo "use server" se convierte en una
// server action que el navegador puede invocar sin pasar por ninguna autorización. Por eso la lógica compartida
// vive aquí (la usan las server actions de upload.ts y la operación MCP archivos.subir) y nunca se exporta desde
// upload.ts.
import { S3Client, PutObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { optimizeImage, inferContextFromPrefix } from "./optimize";
import type { AlmacenArchivos } from "../archivos/subida";
import { origenPublicoR2 } from "./bucket";

let cachedR2Client: S3Client | null = null;

function getR2Context(): { client: S3Client; bucket: string; publicDomain: string } {
  const accountId = process.env.CF_R2_ACCOUNT_ID;
  const accessKeyId = process.env.CF_R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.CF_R2_SECRET_ACCESS_KEY;
  const bucket = process.env.CF_R2_BUCKET_NAME || "veta-dorada";

  if (!accountId || !accessKeyId || !secretAccessKey) {
    throw new Error(
      `Credenciales incompletas de Cloudflare R2 en runtime: ` +
      `ACCOUNT_ID=${accountId ? "OK" : "FALTA"}, ` +
      `ACCESS_KEY=${accessKeyId ? "OK" : "FALTA"}, ` +
      `SECRET=${secretAccessKey ? "OK" : "FALTA"}`
    );
  }

  if (!cachedR2Client) {
    cachedR2Client = new S3Client({
      region: "auto",
      endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId,
        secretAccessKey,
      },
    });
  }

  // Origen público: el mismo que validan las operaciones que reciben estas URLs (lib/r2/bucket.ts).
  // Nunca el endpoint privado r2.cloudflarestorage.com: requiere credenciales S3 y no es público.
  const publicDomain = origenPublicoR2();

  return { client: cachedR2Client, bucket, publicDomain };
}

function buildKey(prefix: string, fileName: string, contentType: string): string {
  const cleanPrefix = prefix.replace(/^\/+|\/+$/g, "");
  let sanitizedName = fileName
    .replace(/\s+/g, "_")
    .replace(/[^a-zA-Z0-9._-]/g, "");
  if (contentType === "image/webp" && !sanitizedName.endsWith(".webp")) {
    sanitizedName = sanitizedName.replace(/\.[^/.]+$/, "") + ".webp";
  }
  return `${cleanPrefix}/${Date.now()}-${sanitizedName}`;
}

/**
 * Optimiza (las imágenes pasan a WebP; los PDF y demás binarios no cambian) y guarda el archivo en R2.
 * Devuelve la URL pública permanente.
 */
/**
 * Tipos que el navegador ejecuta como página o con scripts. Ninguno se guarda en el bucket público. optimizeImage deja
 * los SVG sin tocar, así que el rechazo tiene que estar aquí, en el único escritor. La expresión es exacta: no busca
 * "xml" dentro del texto, porque los MIME de Word y Excel (openxmlformats) lo contienen y son válidos.
 */
const CONTENIDO_ACTIVO = /^(image\/svg\+xml|text\/html|application\/xhtml\+xml|text\/xml|application\/xml|text\/javascript|application\/javascript)$/i;

export async function persistBufferToR2(opts: { rawBuffer: Buffer; mime: string; prefix: string; fileName: string }): Promise<string> {
  const { rawBuffer, mime, prefix, fileName } = opts;
  if (CONTENIDO_ACTIVO.test(mime.split(";")[0].trim())) {
    throw new Error("Este tipo de archivo no se admite: los SVG y las páginas pueden contener scripts. Sube una imagen JPEG, PNG o WebP.");
  }

  const context = inferContextFromPrefix(prefix);
  const { data: optimizedBuffer, contentType } = await optimizeImage(rawBuffer, mime, context);

  const key = buildKey(prefix, fileName, contentType);
  const { client, bucket, publicDomain } = getR2Context();

  await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: optimizedBuffer,
      ContentType: contentType,
      CacheControl: "public, max-age=31536000, immutable",
    })
  );

  return `${publicDomain}/${key}`;
}

/** Borra un objeto del bucket por su clave. Quien llama ya comprobó que la clave es de un destino registrado. */
export async function borrarObjetoR2(clave: string): Promise<void> {
  const { client, bucket } = getR2Context();
  await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: clave }));
}

/** Almacén de producción. Lo usan archivos.subir y archivos.borrar (MCP) a través de la composición de lib/ops. */
export const almacenR2: AlmacenArchivos = {
  persistir: (archivo) => persistBufferToR2(archivo),
  borrar: ({ clave }) => borrarObjetoR2(clave),
};
