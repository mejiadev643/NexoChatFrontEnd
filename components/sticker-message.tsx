"use client";

import { useState } from "react";
import type { MessageSticker } from "@/interfaces/MessageInterface";
import { isHorizontalSticker, isVerticalSticker } from "@/lib/stickers";
import type { StickerLibrary } from "@/services/stickers";
import { useStickerObjectUrl } from "./sticker-image";
import StickerViewer from "./sticker-viewer";

interface StickerMessageProps {
  sticker: MessageSticker;
  own: boolean;
  authorName: string;
  archived: boolean;
  library: StickerLibrary | null;
  libraryLoading: boolean;
  libraryError: string | null;
  onLibraryChanged: () => Promise<void> | void;
  onSessionExpired: () => void;
}

// Sticker dentro del historial: imagen grande (~160 px), sin burbuja de color.
// Al pulsarlo se abre el visor con las acciones disponibles.
export default function StickerMessage({
  sticker,
  own,
  authorName,
  archived,
  library,
  libraryLoading,
  libraryError,
  onLibraryChanged,
  onSessionExpired,
}: StickerMessageProps) {
  const { src, loading, error } = useStickerObjectUrl(sticker.id, sticker.image_url);
  const [viewerOpen, setViewerOpen] = useState(false);
  const vertical = isVerticalSticker(sticker);
  const horizontal = isHorizontalSticker(sticker);

  if (error) {
    return (
      <p role="alert" className="text-sm text-destructive">
        No se pudo cargar el sticker.
      </p>
    );
  }

  if (loading || !src) {
    return (
      <p
        role="status"
        className={`flex items-center justify-center rounded-lg bg-muted text-xs text-muted-foreground ${
          vertical ? "h-64 w-36" : horizontal ? "h-36 w-64" : "h-40 w-40"
        }`}
      >
        Cargando sticker…
      </p>
    );
  }

  return (
    <>
      <button
        type="button"
        aria-label={`Abrir sticker de ${authorName}`}
        onClick={() => setViewerOpen(true)}
        className="block rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        <img
          src={src}
          alt={`Sticker de ${authorName}`}
          className={
            vertical
              ? "h-64 w-auto max-w-full object-contain"
              : horizontal
                ? "h-36 w-64 max-w-full object-contain"
                : "h-40 w-40 max-w-full object-contain"
          }
        />
      </button>

      {viewerOpen && (
        <StickerViewer
          sticker={sticker}
          src={src}
          own={own}
          authorName={authorName}
          archived={archived}
          library={library}
          libraryLoading={libraryLoading}
          libraryError={libraryError}
          onLibraryChanged={onLibraryChanged}
          onSessionExpired={onSessionExpired}
          onClose={() => setViewerOpen(false)}
        />
      )}
    </>
  );
}
