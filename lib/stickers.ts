// Límites y utilidades de stickers compartidos entre UI y servicio.
// El backend vuelve a validar MIME y tamaño; aquí sólo se da feedback temprano.
export const MAX_STICKER_BYTES = 1024 * 1024;

export const STICKER_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

export const STICKER_ACCEPT = ".jpg,.jpeg,.png,.webp";

export const STICKER_OUTPUT_SIZE = 512;

export function validateStickerImage(file: File): string | null {
  if (!STICKER_MIME_TYPES.includes(file.type as (typeof STICKER_MIME_TYPES)[number])) {
    return "Elige una imagen JPEG, PNG o WebP.";
  }
  if (file.size > MAX_STICKER_BYTES) {
    return "La imagen no puede superar 1 MiB.";
  }
  return null;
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
