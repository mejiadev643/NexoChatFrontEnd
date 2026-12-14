export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
export const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024;

export const PHOTO_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

const ATTACHMENT_TYPES: Record<string, string[]> = {
  jpg: ["image/jpeg"],
  jpeg: ["image/jpeg"],
  png: ["image/png"],
  webp: ["image/webp"],
  mp4: ["video/mp4"],
  // WebM es ambiguo: el MIME detectado por el backend decide si es audio o vídeo.
  webm: ["video/webm", "audio/webm"],
  mp3: ["audio/mpeg"],
  ogg: ["audio/ogg"],
  wav: ["audio/wav", "audio/x-wav"],
  pdf: ["application/pdf"],
  txt: ["text/plain"],
  csv: ["text/csv"],
  docx: ["application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
  xlsx: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
  pptx: ["application/vnd.openxmlformats-officedocument.presentationml.presentation"],
};

const AUDIO_EXTENSIONS = new Set(["mp3", "ogg", "wav"]);

export const ATTACHMENT_ACCEPT = ".jpg,.jpeg,.png,.webp,.mp4,.webm,.mp3,.ogg,.wav,.pdf,.txt,.csv,.docx,.xlsx,.pptx";
export const PHOTO_ACCEPT = ".jpg,.jpeg,.png,.webp";

export function validatePhoto(file: File): string | null {
  if (!PHOTO_MIME_TYPES.includes(file.type as (typeof PHOTO_MIME_TYPES)[number])) {
    return "Elige una imagen JPEG, PNG o WebP.";
  }
  if (file.size > MAX_PHOTO_BYTES) return "La foto no puede superar 5 MiB.";
  return null;
}

const MIME_EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/svg+xml": "svg",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "audio/webm": "webm",
  "audio/mpeg": "mp3",
  "audio/ogg": "ogg",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "application/pdf": "pdf",
  "text/plain": "txt",
  "text/csv": "csv",
};

// Algunos portapapeles entregan la imagen sin nombre. En lugar de rechazarla
// por no tener extensión, se deriva uno coherente con el MIME detectado.
export function withDerivedAttachmentName(file: File): File {
  const name = file.name.trim();
  if (name) return file;
  const subtype = file.type.split("/")[1]?.split("+")[0]?.toLowerCase() || "bin";
  const extension = MIME_EXTENSIONS[file.type] ?? subtype;
  const base = file.type.startsWith("image/") ? "imagen" : "archivo";
  return new File([file], `${base}.${extension}`, {
    type: file.type,
    lastModified: file.lastModified,
  });
}

export function validateAttachment(file: File): string | null {
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  const expectedMimes = ATTACHMENT_TYPES[extension];
  if (!expectedMimes || !expectedMimes.includes(file.type)) {
    return "Ese tipo de archivo no está permitido. Revisa la extensión y el formato.";
  }
  if (file.size > MAX_ATTACHMENT_BYTES) {
    const isAudio = AUDIO_EXTENSIONS.has(extension) || file.type.startsWith("audio/");
    return isAudio ? "El audio supera el límite de 25 MiB." : "El archivo no puede superar 25 MiB.";
  }
  return null;
}
