import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clampStickerOffset, drawStickerCrop, exportStickerBlob, maxStickerOffset } from "@/lib/sticker-crop";
import { STICKER_OUTPUT_SIZE } from "@/lib/stickers";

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
