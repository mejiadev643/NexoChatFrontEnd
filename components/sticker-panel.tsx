"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Plus, Sticker as StickerIcon, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { stickerErrorMessage } from "@/lib/stickers";
import {
  createStickerCollection,
  type Sticker,
  type StickerCollection,
  type StickerLibrary,
} from "@/services/stickers";
import StickerImage from "./sticker-image";

interface StickerPanelProps {
  library: StickerLibrary | null;
  loading: boolean;
  error: string | null;
  sending: boolean;
  onRetry: () => void;
  onClose: () => void;
  onSendSticker: (sticker: Sticker) => void;
  onCreateSticker: () => void;
  onLibraryChanged: () => Promise<void> | void;
  onSessionExpired: () => void;
}

// Cuadrícula reutilizable para favoritos y colecciones.
function StickerGrid({
  stickers,
  label,
  sending,
  onSendSticker,
}: {
  stickers: Sticker[];
  label: string;
  sending: boolean;
  onSendSticker: (sticker: Sticker) => void;
}) {
  return (
    <ul aria-label={label} className="grid grid-cols-4 gap-2">
      {stickers.map((sticker) => (
        <li key={sticker.id}>
          <button
            type="button"
            aria-label={`Enviar sticker ${sticker.id}`}
            disabled={sending}
            onClick={() => onSendSticker(sticker)}
            className="flex aspect-square w-full items-center justify-center rounded-lg border bg-muted/30 p-1 hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-60"
          >
            <StickerImage
              stickerId={sticker.id}
              imageUrl={sticker.image_url}
              alt={`Sticker ${sticker.id}`}
              className="h-full w-full object-contain text-sm"
            />
          </button>
        </li>
      ))}
    </ul>
  );
}

export default function StickerPanel({
  library,
  loading,
  error,
  sending,
  onRetry,
  onClose,
  onSendSticker,
  onCreateSticker,
  onLibraryChanged,
  onSessionExpired,
}: StickerPanelProps) {
  const [activeTab, setActiveTab] = useState("favorites");
  const [creatingCollection, setCreatingCollection] = useState(false);
  const [collectionName, setCollectionName] = useState("");
  const [collectionBusy, setCollectionBusy] = useState(false);
  const [collectionError, setCollectionError] = useState<string | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const inputId = useId();

  useEffect(() => {
    closeRef.current?.focus();
  }, []);

  const collections: StickerCollection[] = library?.collections ?? [];
  const favorites = library?.favorites ?? [];

  // Si la colección activa desaparece tras recargar, se vuelve a Favoritos.
  useEffect(() => {
    if (activeTab === "favorites") return;
    const collectionId = Number(activeTab.replace("collection-", ""));
    if (!collections.some((collection) => collection.id === collectionId)) {
      setActiveTab("favorites");
    }
  }, [activeTab, collections]);

  const submitCollection = async () => {
    const name = collectionName.trim();
    if (!name) {
      setCollectionError("Escribe un nombre para la colección.");
      return;
    }
    if (name.length > 60) {
      setCollectionError("El nombre no puede superar 60 caracteres.");
      return;
    }
    setCollectionBusy(true);
    setCollectionError(null);
    try {
      const created = await createStickerCollection(name);
      await onLibraryChanged();
      setActiveTab(`collection-${created.id}`);
      setCreatingCollection(false);
      setCollectionName("");
    } catch (requestError) {
      if ((requestError as { response?: { status?: number } })?.response?.status === 401) {
        onSessionExpired();
      }
      setCollectionError(stickerErrorMessage(
        requestError,
        "No se pudo crear la colección. Inténtalo de nuevo.",
        "Ya tienes una colección con ese nombre.",
      ));
    } finally {
      setCollectionBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-label="Panel de stickers"
      className="absolute bottom-12 left-0 z-40 flex max-h-[min(26rem,70dvh)] w-[min(22rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-xl border bg-popover shadow-xl"
    >
      <header className="flex items-center justify-between gap-2 border-b px-3 py-2">
        <p className="flex items-center gap-2 text-sm font-semibold">
          <StickerIcon className="h-4 w-4" aria-hidden="true" />
          Stickers
        </p>
        <Button
          ref={closeRef}
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Cerrar panel de stickers"
          onClick={onClose}
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </Button>
      </header>

      <div className="flex flex-wrap gap-2 border-b px-3 py-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => {
            setCreatingCollection((current) => !current);
            setCollectionError(null);
          }}
          aria-expanded={creatingCollection}
        >
          <Plus className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
          Nueva colección
        </Button>
        <Button type="button" size="sm" onClick={onCreateSticker}>
          Crear sticker
        </Button>
      </div>

      {creatingCollection && (
        <div className="space-y-2 border-b px-3 py-2">
          <Label htmlFor={inputId}>Nombre de la colección</Label>
          <Input
            id={inputId}
            value={collectionName}
            maxLength={60}
            onChange={(event) => {
              setCollectionName(event.target.value);
              if (collectionError) setCollectionError(null);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && collectionName.trim() && !collectionBusy) {
                event.preventDefault();
                void submitCollection();
              }
            }}
            autoComplete="off"
          />
          {collectionError && <p role="alert" className="text-xs text-destructive">{collectionError}</p>}
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={collectionBusy}
              onClick={() => {
                setCreatingCollection(false);
                setCollectionName("");
                setCollectionError(null);
              }}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={collectionBusy || !collectionName.trim()}
              onClick={() => void submitCollection()}
            >
              {collectionBusy ? "Creando…" : "Guardar colección"}
            </Button>
          </div>
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {loading && <p role="status" className="py-6 text-center text-sm text-muted-foreground">Cargando stickers…</p>}
        {!loading && error && (
          <div className="py-4 text-center">
            <p role="alert" className="text-sm text-destructive">{error}</p>
            <Button type="button" variant="outline" size="sm" className="mt-2" onClick={onRetry}>
              Reintentar
            </Button>
          </div>
        )}
        {!loading && !error && library && (
          <Tabs value={activeTab} onValueChange={setActiveTab}>
            <TabsList className="max-w-full overflow-x-auto">
              <TabsTrigger value="favorites">Favoritos</TabsTrigger>
              {collections.map((collection) => (
                <TabsTrigger key={collection.id} value={`collection-${collection.id}`}>
                  {collection.name}
                </TabsTrigger>
              ))}
            </TabsList>

            <TabsContent value="favorites" className="mt-2">
              {favorites.length > 0 ? (
                <StickerGrid
                  stickers={favorites}
                  label="Stickers favoritos"
                  sending={sending}
                  onSendSticker={onSendSticker}
                />
              ) : (
                <p className="py-4 text-center text-sm text-muted-foreground">
                  Aún no tienes stickers favoritos. Crea uno o guarda uno recibido.
                </p>
              )}
              {collections.length === 0 && (
                <p className="mt-2 text-center text-xs text-muted-foreground">
                  Crea una colección para organizar tus stickers.
                </p>
              )}
            </TabsContent>

            {collections.map((collection) => (
              <TabsContent key={collection.id} value={`collection-${collection.id}`} className="mt-2">
                {collection.stickers.length > 0 ? (
                  <StickerGrid
                    stickers={collection.stickers}
                    label={`Stickers de ${collection.name}`}
                    sending={sending}
                    onSendSticker={onSendSticker}
                  />
                ) : (
                  <p className="py-4 text-center text-sm text-muted-foreground">
                    Esta colección aún no tiene stickers.
                  </p>
                )}
              </TabsContent>
            ))}
          </Tabs>
        )}
      </div>
    </div>
  );
}
