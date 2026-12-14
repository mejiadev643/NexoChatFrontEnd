import { STICKER_OUTPUT_SIZE } from "@/lib/stickers";

export interface CropOffset {
  x: number;
  y: number;
}

export interface CropImageLike {
  naturalWidth: number;
  naturalHeight: number;
}

export interface StickerCanvasContext {
  clearRect(x: number, y: number, width: number, height: number): void;
  drawImage(image: CanvasImageSource, dx: number, dy: number, dWidth: number, dHeight: number): void;
}

// Proporciones admitidas por el backend (spec 018): 4:4, 9:16 y 16:9.
export type StickerAspect = "4:4" | "9:16" | "16:9";

export interface StickerOutputSize {
  width: number;
  height: number;
}

export const STICKER_ASPECT_TOLERANCE = 0.03;

export const STICKER_OUTPUT_SIZES: Record<StickerAspect, StickerOutputSize> = {
  "4:4": { width: STICKER_OUTPUT_SIZE, height: STICKER_OUTPUT_SIZE },
  "9:16": { width: 360, height: 640 },
  "16:9": { width: 640, height: 360 },
};

export const STICKER_ASPECT_OPTIONS: ReadonlyArray<{ value: StickerAspect; label: string }> = [
  { value: "4:4", label: "4:4" },
  { value: "9:16", label: "9:16" },
  { value: "16:9", label: "16:9" },
];

export const STICKER_ASPECT_ORDER: ReadonlyArray<StickerAspect> = ["4:4", "9:16", "16:9"];

// Tamaño de exportación según la proporción elegida.
export function stickerOutputSize(aspect: StickerAspect): StickerOutputSize {
  return STICKER_OUTPUT_SIZES[aspect] ?? STICKER_OUTPUT_SIZES["4:4"];
}

// Comprueba si unas dimensiones naturales encajan en 4:4, 9:16 o 16:9 con la
// tolerancia del 3 % aplicada sobre la proporción objetivo.
export function detectStickerAspect(
  naturalWidth: number,
  naturalHeight: number,
): StickerAspect | null {
  if (!Number.isFinite(naturalWidth) || !Number.isFinite(naturalHeight)) return null;
  if (naturalWidth <= 0 || naturalHeight <= 0) return null;
  const ratio = naturalWidth / naturalHeight;
  for (const aspect of STICKER_ASPECT_ORDER) {
    const size = STICKER_OUTPUT_SIZES[aspect];
    const target = size.width / size.height;
    if (Math.abs(ratio - target) / target <= STICKER_ASPECT_TOLERANCE) return aspect;
  }
  return null;
}

function greatestCommonDivisor(first: number, second: number): number {
  let a = Math.abs(Math.round(first));
  let b = Math.abs(Math.round(second));
  while (b) {
    const remainder = a % b;
    a = b;
    b = remainder;
  }
  return a || 1;
}

// Etiqueta legible de la proporción natural, útil para mensajes de error.
export function formatAspectRatio(naturalWidth: number, naturalHeight: number): string {
  if (!Number.isFinite(naturalWidth) || !Number.isFinite(naturalHeight)) return "";
  if (naturalWidth <= 0 || naturalHeight <= 0) return "";
  const width = Math.round(naturalWidth);
  const height = Math.round(naturalHeight);
  const divisor = greatestCommonDivisor(width, height);
  return `${width / divisor}:${height / divisor}`;
}

export type StickerOutputTarget = StickerOutputSize | number;

// Mantiene compatibilidad con la firma antigua basada en un único `size` y
// permite pasar un tamaño rectangular { width, height }.
function resolveOutputSize(size: StickerOutputTarget = STICKER_OUTPUT_SIZE): StickerOutputSize {
  if (typeof size === "number") {
    const side = Number.isFinite(size) && size > 0 ? size : STICKER_OUTPUT_SIZE;
    return { width: side, height: side };
  }
  const width = Number.isFinite(size.width) && size.width > 0 ? size.width : STICKER_OUTPUT_SIZE;
  const height = Number.isFinite(size.height) && size.height > 0 ? size.height : STICKER_OUTPUT_SIZE;
  return { width, height };
}

// Calcula el desplazamiento máximo permitido para que la imagen siempre cubra
// el rectángulo de salida y no queden huecos al arrastrar.
export function maxStickerOffset(
  image: Pick<CropImageLike, "naturalWidth" | "naturalHeight">,
  zoom: number,
  size: StickerOutputTarget = STICKER_OUTPUT_SIZE,
): CropOffset {
  const safeZoom = Math.max(1, zoom);
  const width = image.naturalWidth || 0;
  const height = image.naturalHeight || 0;
  if (!width || !height) return { x: 0, y: 0 };
  const output = resolveOutputSize(size);
  const scale = Math.max(output.width / width, output.height / height) * safeZoom;
  return {
    x: Math.max(0, (width * scale - output.width) / 2),
    y: Math.max(0, (height * scale - output.height) / 2),
  };
}

function clampAxis(value: number, limit: number): number {
  const clamped = Math.max(-limit, Math.min(limit, value));
  // Evita devolver -0 cuando el límite es 0.
  return clamped === 0 ? 0 : clamped;
}

export function clampStickerOffset(
  offset: CropOffset,
  image: Pick<CropImageLike, "naturalWidth" | "naturalHeight">,
  zoom: number,
  size: StickerOutputTarget = STICKER_OUTPUT_SIZE,
): CropOffset {
  const max = maxStickerOffset(image, zoom, size);
  return {
    x: clampAxis(offset.x, max.x),
    y: clampAxis(offset.y, max.y),
  };
}

// Dibuja la imagen en el rectángulo de salida con recorte tipo "cover", zoom y
// desplazamiento. La misma función sirve para el canvas de vista previa y la exportación.
export function drawStickerCrop(
  ctx: StickerCanvasContext,
  image: CanvasImageSource & CropImageLike,
  zoom: number,
  offset: CropOffset,
  size: StickerOutputTarget = STICKER_OUTPUT_SIZE,
) {
  const width = image.naturalWidth || 0;
  const height = image.naturalHeight || 0;
  if (!width || !height) return;
  const output = resolveOutputSize(size);
  const safeZoom = Math.max(1, zoom);
  const scale = Math.max(output.width / width, output.height / height) * safeZoom;
  const bounded = clampStickerOffset(offset, image, safeZoom, size);
  const drawWidth = width * scale;
  const drawHeight = height * scale;
  const drawX = output.width / 2 + bounded.x - drawWidth / 2;
  const drawY = output.height / 2 + bounded.y - drawHeight / 2;
  ctx.clearRect(0, 0, output.width, output.height);
  ctx.drawImage(image, drawX, drawY, drawWidth, drawHeight);
}

// Genera el blob PNG (conserva transparencia) con el tamaño de la proporción
// elegida: 512×512 para 4:4, 360×640 para 9:16 o 640×360 para 16:9.
export async function exportStickerBlob(
  image: HTMLImageElement,
  zoom: number,
  offset: CropOffset,
  size: StickerOutputTarget = STICKER_OUTPUT_SIZE,
): Promise<Blob> {
  const output = resolveOutputSize(size);
  const canvas = document.createElement("canvas");
  canvas.width = output.width;
  canvas.height = output.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas no disponible.");
  const fake = {
    naturalWidth: image.naturalWidth,
    naturalHeight: image.naturalHeight,
  };
  if (!fake.naturalWidth || !fake.naturalHeight) throw new Error("Imagen no disponible.");
  drawStickerCrop(ctx, image as CanvasImageSource & CropImageLike, zoom, offset, size);
  return new Promise<Blob>((resolve, reject) => {
    if (typeof canvas.toBlob !== "function") {
      reject(new Error("No se pudo generar la imagen."));
      return;
    }
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("No se pudo generar la imagen."));
    }, "image/png");
  });
}
