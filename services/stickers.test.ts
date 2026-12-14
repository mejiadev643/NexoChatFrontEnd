import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { server } from "@/tests/msw";
import api from "@/services/network";
import { safeMessage } from "@/services/chats";
import {
  copySticker,
  createSticker,
  createStickerCollection,
  deleteSticker,
  deleteStickerCollection,
  fetchStickerImage,
  fetchStickers,
  updateSticker,
} from "@/services/stickers";
import { MAX_STICKER_BYTES, validateStickerImage } from "@/lib/stickers";

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  server.resetHandlers();
  vi.restoreAllMocks();
});
afterAll(() => server.close());

describe("servicios de stickers", () => {
  it("lista favoritos y colecciones normalizando sólo campos del contrato", async () => {
    server.use(http.get("http://localhost:8000/api/stickers", () => HttpResponse.json({
      favorites: [
        {
          id: 11,
          image_url: "/api/stickers/11/image",
          is_favorite: true,
          collection_id: 3,
          width: 512,
          height: 512,
          storage_key: "stickers/privado.png",
          user_id: 1,
        },
      ],
      collections: [
        {
          id: 3,
          name: "Reacciones",
          user_id: 1,
          stickers: [
            {
              id: 11,
              image_url: "/api/stickers/11/image",
              is_favorite: true,
              collection_id: 3,
              width: 512,
              height: 512,
              storage_key: "stickers/privado.png",
            },
            {
              id: 12,
              image_url: null,
              is_favorite: false,
              collection_id: 3,
              width: 360,
              height: 640,
              email: "ajeno@example.test",
            },
            { id: 0, image_url: null },
          ],
        },
        { id: 0, name: "Inválida", stickers: [] },
      ],
    })));

    const library = await fetchStickers();

    expect(library).toEqual({
      favorites: [{
        id: 11,
        image_url: "/api/stickers/11/image",
        is_favorite: true,
        collection_id: 3,
        width: 512,
        height: 512,
      }],
      collections: [{
        id: 3,
        name: "Reacciones",
        stickers: [
          {
            id: 11,
            image_url: "/api/stickers/11/image",
            is_favorite: true,
            collection_id: 3,
            width: 512,
            height: 512,
          },
          {
            id: 12,
            image_url: null,
            is_favorite: false,
            collection_id: 3,
            width: 360,
            height: 640,
          },
        ],
      }],
    });
    const serialized = JSON.stringify(library);
    expect(serialized).not.toContain("storage_key");
    expect(serialized).not.toContain("privado.png");
    expect(serialized).not.toContain("ajeno@example.test");
  });

  it("crea un sticker con multipart, colección y favorito, y normaliza la respuesta", async () => {
    const post = vi.spyOn(api, "post").mockResolvedValueOnce({
      data: {
        id: 21,
        image_url: "/api/stickers/21/image",
        is_favorite: true,
        collection_id: 5,
        width: 512,
        height: 512,
        storage_key: "stickers/secreto.png",
      },
    } as never);

    const blob = new Blob(["sticker"], { type: "image/png" });
    const created = await createSticker(blob, { collectionId: 5, isFavorite: true });

    expect(created).toEqual({
      id: 21,
      image_url: "/api/stickers/21/image",
      is_favorite: true,
      collection_id: 5,
      width: 512,
      height: 512,
    });
    expect(post).toHaveBeenCalledTimes(1);
    const [url, body, config] = post.mock.calls[0] as unknown as [string, FormData, { headers: Record<string, string> }];
    expect(url).toBe("/api/stickers");
    expect(config.headers["Content-Type"]).toBe("multipart/form-data");
    const image = body.get("image");
    expect(image).toBeInstanceOf(Blob);
    expect((image as File).type).toBe("image/png");
    expect(body.get("collection_id")).toBe("5");
    expect(body.get("is_favorite")).toBe("1");
  });

  it("actualiza favorito/colección, copia, borra y crea/borra colecciones", async () => {
    const patch = vi.spyOn(api, "patch").mockResolvedValueOnce({
      data: { id: 21, image_url: "/api/stickers/21/image", is_favorite: false, collection_id: null },
    } as never);
    const del = vi.spyOn(api, "delete").mockResolvedValue({ data: undefined } as never);
    const post = vi.spyOn(api, "post")
      .mockResolvedValueOnce({
        data: { id: 22, image_url: "/api/stickers/22/image", is_favorite: true, collection_id: null },
      } as never)
      .mockResolvedValueOnce({ data: { id: 7, name: "Nueva" } } as never);

    await expect(updateSticker(21, { is_favorite: false, collection_id: null })).resolves.toEqual({
      id: 21,
      image_url: "/api/stickers/21/image",
      is_favorite: false,
      collection_id: null,
      width: null,
      height: null,
    });
    expect(patch).toHaveBeenCalledWith("/api/stickers/21", { is_favorite: false, collection_id: null });

    await expect(copySticker(21, { is_favorite: true })).resolves.toMatchObject({ id: 22, is_favorite: true });
    expect(post).toHaveBeenNthCalledWith(1, "/api/stickers/21/copy", { is_favorite: true });

    await expect(createStickerCollection("Nueva")).resolves.toEqual({ id: 7, name: "Nueva" });
    expect(post).toHaveBeenNthCalledWith(2, "/api/sticker-collections", { name: "Nueva" });

    await expect(deleteSticker(21)).resolves.toBeUndefined();
    await expect(deleteStickerCollection(7)).resolves.toBeUndefined();
    expect(del).toHaveBeenCalledWith("/api/stickers/21");
    expect(del).toHaveBeenCalledWith("/api/sticker-collections/7");
  });

  it("descarga la imagen del sticker como blob autenticado", async () => {
    const blob = new Blob(["imagen"], { type: "image/png" });
    const get = vi.spyOn(api, "get").mockResolvedValueOnce({ data: blob } as never);

    await expect(fetchStickerImage(31)).resolves.toBe(blob);
    expect(get).toHaveBeenCalledWith("/api/stickers/31/image", { responseType: "blob" });
  });

  it("valida MIME y tamaño máximo de 2.5 MiB en cliente", () => {
    expect(MAX_STICKER_BYTES).toBe(2_621_440);
    expect(validateStickerImage(new File(["ok"], "ok.png", { type: "image/png" }))).toBeNull();
    expect(validateStickerImage(new File(["ok"], "ok.webp", { type: "image/webp" }))).toBeNull();
    expect(validateStickerImage(new File(["ok"], "ok.gif", { type: "image/gif" }))).toBeNull();
    expect(validateStickerImage(new File(["vector"], "x.svg", { type: "image/svg+xml" })))
      .toBe("Elige una imagen JPEG, PNG, WebP o GIF.");

    const exact = new File(["big"], "limite.jpg", { type: "image/jpeg" });
    Object.defineProperty(exact, "size", { value: MAX_STICKER_BYTES });
    expect(validateStickerImage(exact)).toBeNull();

    const tooBig = new File(["big"], "grande.jpg", { type: "image/jpeg" });
    Object.defineProperty(tooBig, "size", { value: MAX_STICKER_BYTES + 1 });
    expect(validateStickerImage(tooBig)).toBe("La imagen no puede superar 2.5 MiB.");
  });

  it("adjunta un GIF con extensión .gif al crear el sticker", async () => {
    const post = vi.spyOn(api, "post").mockResolvedValueOnce({
      data: { id: 22, image_url: "/api/stickers/22/image", is_favorite: true, collection_id: null },
    } as never);

    const gif = new Blob(["gif"], { type: "image/gif" });
    await createSticker(gif);

    const [, body] = post.mock.calls[0] as unknown as [string, FormData];
    const image = body.get("image") as File;
    expect(image.type).toBe("image/gif");
    expect(image.name).toBe("sticker.gif");
  });

  it("mapea sticker en safeMessage con allowlist y descarta storage_key", () => {
    const normalized = safeMessage({
      id: 90,
      conversation_id: 25,
      user_id: 8,
      content: "",
      type: "sticker",
      created_at: "2026-01-05T00:00:00Z",
      user: { id: 8, name: "Ana", avatar_url: null },
      sticker: {
        id: 12,
        image_url: "/api/stickers/12/image",
        width: 360,
        height: 640,
        storage_key: "stickers/privado.png",
        is_favorite: true,
      },
      file_path: "/private/archivo.png",
    } as never);

    expect(normalized.sticker).toEqual({
      id: 12,
      image_url: "/api/stickers/12/image",
      width: 360,
      height: 640,
    });
    expect(JSON.stringify(normalized)).not.toContain("storage_key");
    expect(JSON.stringify(normalized)).not.toContain("privado.png");

    // Dimensiones inválidas se normalizan a null (se renderiza como 4:4).
    const invalidDimensions = safeMessage({
      id: 92,
      conversation_id: 25,
      user_id: 8,
      content: "",
      type: "sticker",
      created_at: "2026-01-05T00:00:00Z",
      user: { id: 8, name: "Ana", avatar_url: null },
      sticker: { id: 13, image_url: "/api/stickers/13/image", width: "abc", height: -5 },
    } as never);
    expect(invalidDimensions.sticker).toEqual({
      id: 13,
      image_url: "/api/stickers/13/image",
      width: null,
      height: null,
    });

    const invalid = safeMessage({
      id: 91,
      conversation_id: 25,
      user_id: 8,
      content: "",
      type: "sticker",
      created_at: "2026-01-05T00:00:00Z",
      user: { id: 8, name: "Ana", avatar_url: null },
      sticker: { id: 0, image_url: "/x" },
    } as never);
    expect(invalid.sticker).toBeNull();
  });
});
