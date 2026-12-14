import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clampStickerOffset, drawStickerCrop, exportStickerBlob, maxStickerOffset } from "@/lib/sticker-crop";
import { STICKER_OUTPUT_SIZE, isAnimatedSticker, isAnimatedWebPHeader } from "@/lib/stickers";

function webpBytes(options: { vp8x?: boolean; animationFlag?: number }): Uint8Array {
  const bytes = new Uint8Array(30);
  bytes.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
  bytes.set([0x57, 0x45, 0x42, 0x50], 8); // WEBP
  if (options.vp8x) {
    bytes.set([0x56, 0x50, 0x38, 0x58], 12); // VP8X
    bytes[20] = options.animationFlag ?? 0;
  } else {
    bytes.set([0x56, 0x50, 0x38, 0x20], 12); // VP8 (estático)
  }
  return bytes;
}

describe("recorte cuadrado de stickers", () => {
  let drawImage: ReturnType<typeof vi.fn>;
  let clearRect: ReturnType<typeof vi.fn>;
  let createdCanvases: HTMLCanvasElement[] = [];

  beforeEach(() => {
    drawImage = vi.fn();
    clearRect = vi.fn();
    createdCanvases = [];
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
      value: vi.fn(() => ({ clearRect, drawImage })),
      configurable: true,
    });
    Object.defineProperty(HTMLCanvasElement.prototype, "toBlob", {
      value: vi.fn((callback: BlobCallback, type?: string) => {
        callback(new Blob(["sticker"], { type: type ?? "image/png" }));
      }),
      configurable: true,
    });
    const originalCreateElement = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation(((tag: string, options?: ElementCreationOptions) => {
      const element = originalCreateElement(tag, options);
      if (tag === "canvas") createdCanvases.push(element as HTMLCanvasElement);
      return element;
    }) as typeof document.createElement);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("calcula y limita el desplazamiento para que la imagen cubra el cuadrado", () => {
    const image = { naturalWidth: 400, naturalHeight: 300 };
    const max = maxStickerOffset(image, 1);
    expect(max.x).toBeCloseTo(85.333, 2);
    expect(max.y).toBe(0);
    expect(clampStickerOffset({ x: 999, y: -999 }, image, 1)).toEqual({ x: max.x, y: 0 });
    expect(clampStickerOffset({ x: -10, y: 5 }, { naturalWidth: 100, naturalHeight: 400 }, 1).y)
      .toBeGreaterThan(0);
  });

  it("dibuja un encuadre cover centrado en un canvas 512×512", () => {
    const image = { naturalWidth: 400, naturalHeight: 300 } as unknown as CanvasImageSource & { naturalWidth: number; naturalHeight: number };
    drawStickerCrop({ drawImage, clearRect }, image, 1, { x: 0, y: 0 });
    expect(clearRect).toHaveBeenCalledWith(0, 0, STICKER_OUTPUT_SIZE, STICKER_OUTPUT_SIZE);
    const [, drawX, drawY, drawWidth, drawHeight] = drawImage.mock.calls[0];
    expect(drawHeight).toBe(512);
    expect(drawWidth).toBeCloseTo((400 * 512) / 300, 3);
    expect(drawX).toBeCloseTo(-((drawWidth - 512) / 2), 3);
    expect(drawY).toBeCloseTo(0, 3);
  });

  it("exporta un blob PNG cuadrado de 512×512", async () => {
    const image = document.createElement("img");
    Object.defineProperty(image, "naturalWidth", { value: 300, configurable: true });
    Object.defineProperty(image, "naturalHeight", { value: 500, configurable: true });

    const blob = await exportStickerBlob(image, 1, { x: 0, y: 0 });

    expect(blob.type).toBe("image/png");
    expect(createdCanvases).toHaveLength(1);
    expect(createdCanvases[0].width).toBe(512);
    expect(createdCanvases[0].height).toBe(512);
    expect(drawImage).toHaveBeenCalledTimes(1);
    expect(clearRect).toHaveBeenCalledWith(0, 0, 512, 512);
  });
});

describe("detección de stickers animados", () => {
  it("reconoce WebP animado por VP8X con flag 0x02 y estático en otros casos", () => {
    expect(isAnimatedWebPHeader(webpBytes({ vp8x: true, animationFlag: 0x02 }))).toBe(true);
    expect(isAnimatedWebPHeader(webpBytes({ vp8x: true, animationFlag: 0x02 | 0x10 }))).toBe(true);
    expect(isAnimatedWebPHeader(webpBytes({ vp8x: true, animationFlag: 0x10 }))).toBe(false);
    expect(isAnimatedWebPHeader(webpBytes({ vp8x: true, animationFlag: 0 }))).toBe(false);
    expect(isAnimatedWebPHeader(webpBytes({ vp8x: false }))).toBe(false);
    expect(isAnimatedWebPHeader(new Uint8Array(10))).toBe(false);
  });

  it("clasifica GIF por MIME y WebP animado/estático por cabecera", async () => {
    const gif = new File(["gif"], "animado.gif", { type: "image/gif" });
    const png = new File(["png"], "foto.png", { type: "image/png" });
    const animatedWebp = new File([webpBytes({ vp8x: true, animationFlag: 0x02 }).buffer as ArrayBuffer], "animado.webp", { type: "image/webp" });
    const staticWebp = new File([webpBytes({ vp8x: false }).buffer as ArrayBuffer], "estatico.webp", { type: "image/webp" });

    await expect(isAnimatedSticker(gif)).resolves.toBe(true);
    await expect(isAnimatedSticker(png)).resolves.toBe(false);
    await expect(isAnimatedSticker(animatedWebp)).resolves.toBe(true);
    await expect(isAnimatedSticker(staticWebp)).resolves.toBe(false);
  });
});
