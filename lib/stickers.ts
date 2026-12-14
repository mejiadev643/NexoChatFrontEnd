// Límites y utilidades de stickers compartidos entre UI y servicio.
// El backend vuelve a validar MIME y tamaño; aquí sólo se da feedback temprano.
export const MAX_STICKER_BYTES = 2.5 * 1024 * 1024;

export const STICKER_MIME_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;

export const STICKER_ACCEPT = ".jpg,.jpeg,.png,.webp,.gif";

export const STICKER_OUTPUT_SIZE = 512;

// Decide si un sticker debe renderizarse en vertical (9:16). Sin dimensiones
// válidas se conserva el formato cuadrado por compatibilidad.
export function isVerticalSticker(
  dimensions: { width?: number | null; height?: number | null } | null | undefined,
): boolean {
  const width = dimensions?.width;
  const height = dimensions?.height;
  if (typeof width !== "number" || typeof height !== "number" || width <= 0 || height <= 0) {
    return false;
  }
  return height > width;
}

// Decide si un sticker debe renderizarse en horizontal (16:9). Sin dimensiones
// válidas se conserva el formato cuadrado por compatibilidad.
export function isHorizontalSticker(
  dimensions: { width?: number | null; height?: number | null } | null | undefined,
): boolean {
  const width = dimensions?.width;
  const height = dimensions?.height;
  if (typeof width !== "number" || typeof height !== "number" || width <= 0 || height <= 0) {
    return false;
  }
  return width > height;
}

export function validateStickerImage(file: File): string | null {
  if (!STICKER_MIME_TYPES.includes(file.type as (typeof STICKER_MIME_TYPES)[number])) {
    return "Elige una imagen JPEG, PNG, WebP o GIF.";
  }
  if (file.size > MAX_STICKER_BYTES) {
    return "La imagen no puede superar 2.5 MiB.";
  }
  return null;
}

// Cabecera WebP: "RIFF" + tamaño + "WEBP" + chunk "VP8X" + tamaño del chunk y
// byte de flags; el bit 0x02 indica que el archivo es una animación.
export function isAnimatedWebPHeader(bytes: Uint8Array): boolean {
  if (bytes.length < 21) return false;
  const ascii = (start: number, length: number) =>
    String.fromCharCode(...bytes.slice(start, start + length));
  if (ascii(0, 4) !== "RIFF" || ascii(8, 4) !== "WEBP") return false;
  if (ascii(12, 4) !== "VP8X") return false;
  return (bytes[20] & 0x02) === 0x02;
}

function readBlobBytes(blob: Blob): Promise<Uint8Array> {
  if (typeof blob.arrayBuffer === "function") {
    return blob.arrayBuffer().then((buffer) => new Uint8Array(buffer));
  }
  return new Promise((resolve, reject) => {
    if (typeof FileReader === "undefined") {
      resolve(new Uint8Array());
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error ?? new Error("No se pudo leer el archivo."));
    reader.readAsArrayBuffer(blob);
  });
}

// GIF se considera animado por MIME; WebP animado se detecta por su cabecera.
// Cualquier otro formato o un WebP sin VP8X se trata como estático.
export async function isAnimatedSticker(file: Blob): Promise<boolean> {
  if (file.type === "image/gif") return true;
  if (file.type !== "image/webp") return false;
  try {
    const header = await readBlobBytes(file.slice(0, 21));
    return isAnimatedWebPHeader(header);
  } catch {
    return false;
  }
}

// Mensajes de error accesibles y en español según el código HTTP del backend.
export function stickerErrorMessage(
  error: unknown,
  fallback: string,
  invalidMessage?: string,
): string {
  const status = (error as { response?: { status?: number } })?.response?.status;
  if (status === 401) return "Tu sesión terminó. Vuelve a iniciar sesión.";
  if (status === 403) return "No tienes permiso para realizar esta acción.";
  if (status === 422) {
    return invalidMessage ?? "La solicitud no es válida. Revisa los datos e inténtalo de nuevo.";
  }
  if (status === 404) return "El sticker ya no está disponible.";
  return fallback;
}
