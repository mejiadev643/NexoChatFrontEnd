"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { createPortal } from "react-dom";
import { Star, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { isHorizontalSticker, isVerticalSticker, stickerErrorMessage } from "@/lib/stickers";
import {
  copySticker,
  createStickerCollection,
  updateSticker,
  type Sticker,
  type StickerLibrary,
} from "@/services/stickers";
import type { MessageSticker } from "@/interfaces/MessageInterface";

interface StickerViewerProps {
  sticker: MessageSticker;
  src: string;
  own: boolean;
  authorName: string;
  archived: boolean;
  library: StickerLibrary | null;
  libraryLoading: boolean;
  libraryError: string | null;
  onLibraryChanged: () => Promise<void> | void;
  onSessionExpired: () => void;
  onClose: () => void;
}

function findLibrarySticker(library: StickerLibrary | null, stickerId: number): Sticker | null {
  if (!library) return null;
  const favorite = library.favorites.find((sticker) => sticker.id === stickerId);
  if (favorite) return favorite;
  for (const collection of library.collections) {
    const found = collection.stickers.find((sticker) => sticker.id === stickerId);
    if (found) return found;
  }
  return null;
}

// Visor modal del sticker con acciones según propiedad. En grupos archivados
// sólo se muestra la imagen y se bloquean las modificaciones.
export default function StickerViewer({
  sticker,
  src,
  own,
  authorName,
  archived,
  library,
  libraryLoading,
  libraryError,
  onLibraryChanged,
  onSessionExpired,
  onClose,
}: StickerViewerProps) {
  const [metadata, setMetadata] = useState<Sticker | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [creatingCollection, setCreatingCollection] = useState(false);
  const [collectionName, setCollectionName] = useState("");
  const [collectionPickerOpen, setCollectionPickerOpen] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);
  const libraryRequestedRef = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Si el visor se abre sin haber abierto el panel, pide la biblioteca una vez
  // para mostrar colecciones y el estado de favorito.
  useEffect(() => {
    if (libraryRequestedRef.current || library || libraryLoading) return;
    libraryRequestedRef.current = true;
    void onLibraryChanged();
  }, [library, libraryLoading, onLibraryChanged]);

  useEffect(() => {
    restoreFocusRef.current = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onCloseRef.current();
      }
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      document.body.style.overflow = previousOverflow;
      restoreFocusRef.current?.focus();
    };
  }, []);

  const vertical = isVerticalSticker(sticker);
  const horizontal = isHorizontalSticker(sticker);
  const serverMeta = useMemo(() => findLibrarySticker(library, sticker.id), [library, sticker.id]);
  const currentMeta = metadata ?? serverMeta;
  const isFavorite = currentMeta?.is_favorite ?? false;
  const collectionId = currentMeta?.collection_id ?? null;
  const collections = library?.collections ?? [];
  const selectValue = creatingCollection ? "new" : collectionId ? String(collectionId) : "";

  const handleError = (requestError: unknown, fallback: string, invalidMessage?: string) => {
    if ((requestError as { response?: { status?: number } })?.response?.status === 401) {
      onSessionExpired();
    }
    setError(stickerErrorMessage(requestError, fallback, invalidMessage));
  };

  const runUpdate = async (
    action: () => Promise<Sticker>,
    successMessage: string,
    fallback: string,
    invalidMessage?: string,
  ) => {
    if (busy) return false;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await action();
      setMetadata(updated);
      setNotice(successMessage);
      await onLibraryChanged();
      return true;
    } catch (requestError) {
      handleError(requestError, fallback, invalidMessage);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const toggleFavorite = () => {
    void runUpdate(
      () => updateSticker(sticker.id, { is_favorite: !isFavorite }),
      isFavorite ? "Sticker quitado de favoritos." : "Sticker añadido a favoritos.",
      "No se pudo actualizar favoritos. Inténtalo de nuevo.",
    );
  };

  const moveToCollection = (value: string) => {
    if (value === "new") {
      setCreatingCollection(true);
      setError(null);
      return;
    }
    setCreatingCollection(false);
    const nextCollectionId = value === "" ? null : Number(value);
    const targetName = collections.find((collection) => collection.id === nextCollectionId)?.name;
    void runUpdate(
      () => updateSticker(sticker.id, { collection_id: nextCollectionId }),
      targetName ? `Sticker movido a ${targetName}.` : "Sticker sin colección.",
      "No se pudo mover el sticker a la colección.",
    );
  };

  const createCollectionAndMove = async (event: FormEvent) => {
    event.preventDefault();
    const name = collectionName.trim();
    if (!name) {
      setError("Escribe un nombre para la nueva colección.");
      return;
    }
    if (name.length > 60) {
      setError("El nombre no puede superar 60 caracteres.");
      return;
    }
    const done = await runUpdate(
      async () => {
        const created = await createStickerCollection(name);
        return updateSticker(sticker.id, { collection_id: created.id });
      },
      "Sticker movido a la nueva colección.",
      "No se pudo crear la colección o mover el sticker.",
      "La colección no es válida o ya existe.",
    );
    if (done) {
      setCreatingCollection(false);
      setCollectionName("");
    }
  };

  const saveFavoriteCopy = () => {
    void runUpdate(
      () => copySticker(sticker.id, { is_favorite: true }),
      "Sticker guardado en favoritos.",
      "No se pudo guardar el sticker en favoritos.",
    );
  };

  const saveCollectionCopy = async (targetCollectionId: number) => {
    const targetName = collections.find((collection) => collection.id === targetCollectionId)?.name;
    const done = await runUpdate(
      () => copySticker(sticker.id, { collection_id: targetCollectionId }),
      targetName ? `Sticker guardado en ${targetName}.` : "Sticker guardado en la colección.",
      "No se pudo guardar el sticker en la colección.",
    );
    if (done) setCollectionPickerOpen(false);
  };

  const createCollectionAndSave = async (event: FormEvent) => {
    event.preventDefault();
    const name = collectionName.trim();
    if (!name) {
      setError("Escribe un nombre para la nueva colección.");
      return;
    }
    if (name.length > 60) {
      setError("El nombre no puede superar 60 caracteres.");
      return;
    }
    const done = await runUpdate(
      async () => {
        const created = await createStickerCollection(name);
        return copySticker(sticker.id, { collection_id: created.id });
      },
      "Sticker guardado en la nueva colección.",
      "No se pudo crear la colección o guardar el sticker.",
      "La colección no es válida o ya existe.",
    );
    if (done) {
      setCreatingCollection(false);
      setCollectionPickerOpen(false);
      setCollectionName("");
    }
  };

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={`Visor de sticker de ${authorName}`}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <div className="relative max-h-[92dvh] w-full max-w-sm overflow-y-auto rounded-xl border bg-card p-4 shadow-2xl">
        <Button
          ref={closeRef}
          type="button"
          variant="secondary"
          size="icon"
          aria-label="Cerrar visor"
          disabled={busy}
          onClick={onClose}
          className="absolute right-3 top-3 h-9 w-9 rounded-full"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </Button>

        <p className="mb-2 pr-10 text-xs font-medium text-muted-foreground">
          Sticker de {authorName}
        </p>
        <img
          src={src}
          alt={`Sticker ampliado de ${authorName}`}
          className={
            vertical
              ? "mx-auto h-auto w-auto max-h-[80dvh] max-w-full rounded-lg object-contain"
              : horizontal
                ? "mx-auto h-auto w-80 max-w-[90vw] max-h-[80dvh] rounded-lg object-contain"
                : "mx-auto h-64 w-64 max-h-[80dvh] max-w-full rounded-lg object-contain"
          }
        />

        {archived && (
          <p role="status" className="mt-3 rounded-md border bg-muted/50 p-2 text-center text-xs text-muted-foreground">
            Grupo archivado: el sticker se muestra en modo de lectura; no se pueden modificar favoritos ni colecciones.
          </p>
        )}

        {!archived && (
          <div role="group" aria-label="Opciones del sticker" className="mt-4 space-y-3">
            {libraryError && <p role="alert" className="text-xs text-destructive">{libraryError}</p>}
            {libraryLoading && <p role="status" className="text-xs text-muted-foreground">Cargando colecciones…</p>}

            {own ? (
              <>
                <Button
                  type="button"
                  variant={isFavorite ? "secondary" : "outline"}
                  size="sm"
                  aria-pressed={isFavorite}
                  disabled={busy}
                  onClick={toggleFavorite}
                >
                  <Star className="mr-1 h-4 w-4" aria-hidden="true" />
                  {isFavorite ? "Quitar de favoritos" : "Añadir a favoritos"}
                </Button>

                <div className="space-y-1">
                  <Label htmlFor={`move-collection-${sticker.id}`}>Mover a colección</Label>
                  <select
                    id={`move-collection-${sticker.id}`}
                    value={selectValue}
                    disabled={busy}
                    onChange={(event) => moveToCollection(event.target.value)}
                    className="w-full rounded-md border bg-background px-2 py-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
                  >
                    <option value="">Sin colección</option>
                    {collections.map((collection) => (
                      <option key={collection.id} value={collection.id}>{collection.name}</option>
                    ))}
                    <option value="new">Nueva colección…</option>
                  </select>
                </div>

                {creatingCollection && (
                  <form onSubmit={createCollectionAndMove} className="space-y-2 rounded-md border p-2">
                    <Label htmlFor={`new-collection-${sticker.id}`}>Nombre de la nueva colección</Label>
                    <Input
                      id={`new-collection-${sticker.id}`}
                      value={collectionName}
                      maxLength={60}
                      disabled={busy}
                      onChange={(event) => setCollectionName(event.target.value)}
                      autoComplete="off"
                    />
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        onClick={() => {
                          setCreatingCollection(false);
                          setCollectionName("");
                          setError(null);
                        }}
                      >
                        Cancelar
                      </Button>
                      <Button type="submit" size="sm" disabled={busy || !collectionName.trim()}>
                        {busy ? "Creando…" : "Crear y mover"}
                      </Button>
                    </div>
                  </form>
                )}
              </>
            ) : (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={saveFavoriteCopy}
                >
                  <Star className="mr-1 h-4 w-4" aria-hidden="true" />
                  Guardar en favoritos
                </Button>

                <div className="space-y-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-expanded={collectionPickerOpen}
                    disabled={busy}
                    onClick={() => {
                      setCollectionPickerOpen((open) => !open);
                      setCreatingCollection(false);
                      setError(null);
                    }}
                  >
                    Guardar en colección
                  </Button>

                  {collectionPickerOpen && (
                    <div role="group" aria-label="Colecciones disponibles" className="space-y-2 rounded-md border p-2">
                      {collections.length > 0 ? (
                        <div className="flex flex-wrap gap-2">
                          {collections.map((collection) => (
                            <Button
                              key={collection.id}
                              type="button"
                              size="sm"
                              variant="secondary"
                              disabled={busy}
                              onClick={() => void saveCollectionCopy(collection.id)}
                            >
                              {collection.name}
                            </Button>
                          ))}
                        </div>
                      ) : (
                        !libraryLoading && (
                          <p className="text-xs text-muted-foreground">No tienes colecciones todavía.</p>
                        )
                      )}

                      {creatingCollection ? (
                        <form onSubmit={createCollectionAndSave} className="space-y-2 border-t pt-2">
                          <Label htmlFor={`new-saved-collection-${sticker.id}`}>Nombre de la nueva colección</Label>
                          <Input
                            id={`new-saved-collection-${sticker.id}`}
                            value={collectionName}
                            maxLength={60}
                            disabled={busy}
                            onChange={(event) => setCollectionName(event.target.value)}
                            autoComplete="off"
                          />
                          <div className="flex justify-end gap-2">
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              disabled={busy}
                              onClick={() => {
                                setCreatingCollection(false);
                                setCollectionName("");
                                setError(null);
                              }}
                            >
                              Cancelar
                            </Button>
                            <Button type="submit" size="sm" disabled={busy || !collectionName.trim()}>
                              {busy ? "Guardando…" : "Crear colección y guardar"}
                            </Button>
                          </div>
                        </form>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={busy}
                          onClick={() => {
                            setCreatingCollection(true);
                            setError(null);
                          }}
                        >
                          Nueva colección
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {notice && <p role="status" className="mt-3 text-center text-xs text-emerald-700 dark:text-emerald-400">{notice}</p>}
        {error && <p role="alert" className="mt-3 text-center text-xs text-destructive">{error}</p>}
      </div>
    </div>,
    document.body,
  );
}
