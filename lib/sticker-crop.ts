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

// Calcula el desplazamiento máximo permitido para que la imagen siempre cubra
// el cuadrado de salida y no queden huecos al arrastrar.
export function maxStickerOffset(
  image: Pick<CropImageLike, "naturalWidth" | "naturalHeight">,
  zoom: number,
  size = STICKER_OUTPUT_SIZE,
): CropOffset {
  const safeZoom = Math.max(1, zoom);
  const width = image.naturalWidth || 0;
  const height = image.naturalHeight || 0;
  if (!width || !height) return { x: 0, y: 0 };
  const scale = Math.max(size / width, size / height) * safeZoom;
  return {
    x: Math.max(0, (width * scale - size) / 2),
    y: Math.max(0, (height * scale - size) / 2),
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
  size = STICKER_OUTPUT_SIZE,
): CropOffset {
  const max = maxStickerOffset(image, zoom, size);
  return {
    x: clampAxis(offset.x, max.x),
    y: clampAxis(offset.y, max.y),
  };
}

// Dibuja la imagen en un cuadrado de salida con recorte tipo "cover", zoom y
// desplazamiento. La misma función sirve para el canvas de vista previa y la exportación.
export function drawStickerCrop(
  ctx: StickerCanvasContext,
  image: CanvasImageSource & CropImageLike,
  zoom: number,
  offset: CropOffset,
  size = STICKER_OUTPUT_SIZE,
) {
  const width = image.naturalWidth || 0;
  const height = image.naturalHeight || 0;
  if (!width || !height) return;
  const safeZoom = Math.max(1, zoom);
  const scale = Math.max(size / width, size / height) * safeZoom;
  const bounded = clampStickerOffset(offset, image, safeZoom, size);
  const drawWidth = width * scale;
  const drawHeight = height * scale;
  const drawX = size / 2 + bounded.x - drawWidth / 2;
  const drawY = size / 2 + bounded.y - drawHeight / 2;
  ctx.clearRect(0, 0, size, size);
  ctx.drawImage(image, drawX, drawY, drawWidth, drawHeight);
}

// Genera el blob cuadrado (PNG para conservar transparencia) que se sube al backend.
export async function exportStickerBlob(
  image: HTMLImageElement,
  zoom: number,
  offset: CropOffset,
  size = STICKER_OUTPUT_SIZE,
): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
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
