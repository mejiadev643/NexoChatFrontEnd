import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  STICKER_ASPECT_OPTIONS,
  STICKER_OUTPUT_SIZES,
  clampStickerOffset,
  detectStickerAspect,
  drawStickerCrop,
  exportStickerBlob,
  formatAspectRatio,
  maxStickerOffset,
  stickerOutputSize,
} from "@/lib/sticker-crop";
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

  it("calcula y dibuja el recorte vertical 9:16 de 360×640", () => {
    const aspect = stickerOutputSize("9:16");
    expect(aspect).toEqual({ width: 360, height: 640 });
    const image = { naturalWidth: 400, naturalHeight: 300 };
    const max = maxStickerOffset(image, 1, aspect);
    expect(max.y).toBeCloseTo(0, 5);
    expect(max.x).toBeCloseTo((400 * (640 / 300) - 360) / 2, 2);
    const clamped = clampStickerOffset({ x: 999, y: 999 }, image, 1, aspect);
    expect(clamped.x).toBeCloseTo(max.x, 5);
    expect(clamped.y).toBeCloseTo(0, 5);

    const drawable = image as unknown as CanvasImageSource & { naturalWidth: number; naturalHeight: number };
    drawStickerCrop({ drawImage, clearRect }, drawable, 1, { x: 0, y: 0 }, aspect);
    expect(clearRect).toHaveBeenCalledWith(0, 0, 360, 640);
    const [, drawX, drawY, drawWidth, drawHeight] = drawImage.mock.calls[0];
    expect(drawHeight).toBe(640);
    expect(drawWidth).toBeCloseTo((400 * 640) / 300, 3);
    expect(drawX).toBeCloseTo((360 - drawWidth) / 2, 3);
    expect(drawY).toBeCloseTo(0, 3);
  });

  it("exporta un blob PNG vertical de 360×640", async () => {
    const image = document.createElement("img");
    Object.defineProperty(image, "naturalWidth", { value: 400, configurable: true });
    Object.defineProperty(image, "naturalHeight", { value: 300, configurable: true });

    const blob = await exportStickerBlob(image, 1, { x: 0, y: 0 }, stickerOutputSize("9:16"));

    expect(blob.type).toBe("image/png");
    expect(createdCanvases).toHaveLength(1);
    expect(createdCanvases[0].width).toBe(360);
    expect(createdCanvases[0].height).toBe(640);
    expect(drawImage).toHaveBeenCalledTimes(1);
    expect(clearRect).toHaveBeenCalledWith(0, 0, 360, 640);
  });

  it("calcula y dibuja el recorte horizontal 16:9 de 640×360", () => {
    const aspect = stickerOutputSize("16:9");
    expect(aspect).toEqual({ width: 640, height: 360 });
    const image = { naturalWidth: 400, naturalHeight: 300 };
    const max = maxStickerOffset(image, 1, aspect);
    expect(max.x).toBeCloseTo(0, 5);
    expect(max.y).toBeCloseTo((300 * (640 / 400) - 360) / 2, 2);
    const clamped = clampStickerOffset({ x: 999, y: 999 }, image, 1, aspect);
    expect(clamped.x).toBeCloseTo(0, 5);
    expect(clamped.y).toBeCloseTo(max.y, 5);

    const drawable = image as unknown as CanvasImageSource & { naturalWidth: number; naturalHeight: number };
    drawStickerCrop({ drawImage, clearRect }, drawable, 1, { x: 0, y: 0 }, aspect);
    expect(clearRect).toHaveBeenCalledWith(0, 0, 640, 360);
    const [, drawX, drawY, drawWidth, drawHeight] = drawImage.mock.calls[0];
    expect(drawWidth).toBe(640);
    expect(drawHeight).toBeCloseTo((300 * 640) / 400, 3);
    expect(drawX).toBeCloseTo(0, 3);
    expect(drawY).toBeCloseTo((360 - drawHeight) / 2, 3);
  });

  it("exporta un blob PNG horizontal de 640×360", async () => {
    const image = document.createElement("img");
    Object.defineProperty(image, "naturalWidth", { value: 400, configurable: true });
    Object.defineProperty(image, "naturalHeight", { value: 300, configurable: true });

    const blob = await exportStickerBlob(image, 1, { x: 0, y: 0 }, stickerOutputSize("16:9"));

    expect(blob.type).toBe("image/png");
    expect(createdCanvases).toHaveLength(1);
    expect(createdCanvases[0].width).toBe(640);
    expect(createdCanvases[0].height).toBe(360);
    expect(drawImage).toHaveBeenCalledTimes(1);
    expect(clearRect).toHaveBeenCalledWith(0, 0, 640, 360);
  });
});

describe("proporciones de stickers", () => {
  it("detecta 4:4, 9:16 y 16:9 con tolerancia del 3 % y describe la proporción", () => {
    expect(detectStickerAspect(512, 512)).toBe("4:4");
    expect(detectStickerAspect(380, 390)).toBe("4:4");
    expect(detectStickerAspect(360, 640)).toBe("9:16");
    expect(detectStickerAspect(360, 630)).toBe("9:16");
    expect(detectStickerAspect(640, 360)).toBe("16:9");
    expect(detectStickerAspect(640, 350)).toBe("16:9");
    expect(detectStickerAspect(640, 340)).toBeNull();
    expect(detectStickerAspect(400, 300)).toBeNull();
    expect(detectStickerAspect(0, 640)).toBeNull();
    expect(formatAspectRatio(400, 300)).toBe("4:3");
    expect(formatAspectRatio(360, 640)).toBe("9:16");
    expect(formatAspectRatio(640, 360)).toBe("16:9");
    expect(STICKER_OUTPUT_SIZES["4:4"]).toEqual({ width: STICKER_OUTPUT_SIZE, height: STICKER_OUTPUT_SIZE });
    expect(STICKER_OUTPUT_SIZES["16:9"]).toEqual({ width: 640, height: 360 });
    expect(STICKER_ASPECT_OPTIONS.map((option) => option.value)).toEqual(["4:4", "9:16", "16:9"]);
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
