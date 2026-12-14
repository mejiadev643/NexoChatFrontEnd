import api from "./network";

// Contrato de stickers (spec 014). Los tipos sólo reflejan los campos
// documentados por la API: nunca storage_key ni rutas internas.
export interface Sticker {
  id: number;
  image_url: string | null;
  is_favorite: boolean;
  collection_id: number | null;
  width?: number | null;
  height?: number | null;
}

export interface StickerCollection {
  id: number;
  name: string;
  stickers: Sticker[];
}

export interface StickerLibrary {
  favorites: Sticker[];
  collections: StickerCollection[];
}

export interface StickerRef {
  id: number;
  image_url: string | null;
  width?: number | null;
  height?: number | null;
}

export interface StickerUpdate {
  is_favorite?: boolean;
  collection_id?: number | null;
}

export interface StickerCopyOptions {
  collection_id?: number | null;
  is_favorite?: boolean;
}

export interface StickerCreateOptions {
  collectionId?: number | null;
  isFavorite?: boolean;
}

// Dimensiones (spec 018): enteros positivos o null. Cualquier otro valor se descarta.
function normalizeStickerDimension(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const dimension = Number(value);
  return Number.isInteger(dimension) && dimension > 0 ? dimension : null;
}

// Normalización con allowlist: descarta cualquier campo extra que envíe el backend.
export function normalizeSticker(raw: unknown): Sticker | null {
  if (!raw || typeof raw !== "object") return null;
  const candidate = raw as Record<string, unknown>;
  const id = Number(candidate.id);
  if (!Number.isInteger(id) || id <= 0) return null;
  const imageUrl = typeof candidate.image_url === "string" && candidate.image_url.trim()
    ? candidate.image_url
    : null;
  const collectionValue = candidate.collection_id;
  const collectionId = collectionValue === null || collectionValue === undefined
    ? null
    : Number(collectionValue);
  return {
    id,
    image_url: imageUrl,
    is_favorite: Boolean(candidate.is_favorite),
    collection_id: Number.isInteger(collectionId) && (collectionId as number) > 0
      ? (collectionId as number)
      : null,
    width: normalizeStickerDimension(candidate.width),
    height: normalizeStickerDimension(candidate.height),
  };
}

export function normalizeStickerRef(raw: unknown): StickerRef | null {
  if (!raw || typeof raw !== "object") return null;
  const candidate = raw as Record<string, unknown>;
  const id = Number(candidate.id);
  if (!Number.isInteger(id) || id <= 0) return null;
  const imageUrl = typeof candidate.image_url === "string" && candidate.image_url.trim()
    ? candidate.image_url
    : null;
  return {
    id,
    image_url: imageUrl,
    width: normalizeStickerDimension(candidate.width),
    height: normalizeStickerDimension(candidate.height),
  };
}

function requireSticker(raw: unknown): Sticker {
  const sticker = normalizeSticker(raw);
  if (!sticker) throw new Error("La respuesta de sticker no es válida.");
  return sticker;
}

function normalizeCollection(raw: unknown): StickerCollection | null {
  if (!raw || typeof raw !== "object") return null;
  const candidate = raw as Record<string, unknown>;
  const id = Number(candidate.id);
  const name = typeof candidate.name === "string" ? candidate.name.trim() : "";
  if (!Number.isInteger(id) || id <= 0 || !name) return null;
  const stickers = Array.isArray(candidate.stickers)
    ? candidate.stickers
      .map(normalizeSticker)
      .filter((sticker): sticker is Sticker => sticker !== null)
    : [];
  return { id, name, stickers };
}

export async function fetchStickers(): Promise<StickerLibrary> {
  const response = await api.get<{ favorites?: unknown; collections?: unknown }>("/api/stickers");
  const favorites = Array.isArray(response.data?.favorites)
    ? response.data.favorites
      .map(normalizeSticker)
      .filter((sticker): sticker is Sticker => sticker !== null)
    : [];
  const collections = Array.isArray(response.data?.collections)
    ? response.data.collections
      .map(normalizeCollection)
      .filter((collection): collection is StickerCollection => collection !== null)
    : [];
  return { favorites, collections };
}

function appendStickerOptions(
  form: FormData,
  options?: { collectionId?: number | null; isFavorite?: boolean },
) {
  if (options?.collectionId !== undefined && options.collectionId !== null) {
    form.append("collection_id", String(options.collectionId));
  }
  if (options?.isFavorite !== undefined) {
    form.append("is_favorite", options.isFavorite ? "1" : "0");
  }
}

function extensionForBlob(blob: Blob): string {
  if (blob.type === "image/jpeg") return "jpg";
  if (blob.type === "image/webp") return "webp";
  if (blob.type === "image/gif") return "gif";
  return "png";
}

export async function createSticker(image: Blob, options?: StickerCreateOptions): Promise<Sticker> {
  const form = new FormData();
  form.append("image", image, `sticker.${extensionForBlob(image)}`);
  appendStickerOptions(form, options);
  const response = await api.post<unknown>("/api/stickers", form, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return requireSticker(response.data);
}

export async function updateSticker(id: number, changes: StickerUpdate): Promise<Sticker> {
  const payload: StickerUpdate = {};
  if (changes.is_favorite !== undefined) payload.is_favorite = changes.is_favorite;
  if (changes.collection_id !== undefined) payload.collection_id = changes.collection_id;
  const response = await api.patch<unknown>(`/api/stickers/${id}`, payload);
  return requireSticker(response.data);
}

export async function deleteSticker(id: number): Promise<void> {
  await api.delete(`/api/stickers/${id}`);
}

export async function copySticker(id: number, options?: StickerCopyOptions): Promise<Sticker> {
  const payload: StickerCopyOptions = {};
  if (options?.collection_id !== undefined) payload.collection_id = options.collection_id;
  if (options?.is_favorite !== undefined) payload.is_favorite = options.is_favorite;
  const response = await api.post<unknown>(`/api/stickers/${id}/copy`, payload);
  return requireSticker(response.data);
}

export async function createStickerCollection(name: string): Promise<{ id: number; name: string }> {
  const response = await api.post<{ id?: unknown; name?: unknown }>("/api/sticker-collections", { name });
  const id = Number(response.data?.id);
  const normalizedName = typeof response.data?.name === "string" ? response.data.name.trim() : "";
  if (!Number.isInteger(id) || id <= 0 || !normalizedName) {
    throw new Error("La respuesta de la colección no es válida.");
  }
  return { id, name: normalizedName };
}

export async function deleteStickerCollection(id: number): Promise<void> {
  await api.delete(`/api/sticker-collections/${id}`);
}

// La imagen siempre se descarga con la sesión como blob; nunca se usa una URL pública.
export async function fetchStickerImage(id: number): Promise<Blob> {
  const response = await api.get<Blob>(`/api/stickers/${id}/image`, { responseType: "blob" });
  return response.data;
}
