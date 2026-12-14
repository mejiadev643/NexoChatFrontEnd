"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ViewOnceAttachment } from "@/interfaces/MessageInterface";
import { downloadViewOnceAttachment } from "@/services/chats";

interface ViewOnceDialogProps {
  messageId: number;
  content: string;
  attachment: ViewOnceAttachment | null;
  onClose: () => void;
}

// Modal de revelado de un mensaje de una sola vez (spec 017). El texto llega
// ya en memoria y la imagen se descarga recién al montar el modal, usando el
// `view_token` firmado; el object URL se revoca al cerrar o desmontar.
export default function ViewOnceDialog({
  messageId,
  content,
  attachment,
  onClose,
}: ViewOnceDialogProps) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [imageLoading, setImageLoading] = useState(Boolean(attachment));
  const [imageError, setImageError] = useState<string | null>(null);

  onCloseRef.current = onClose;

  // Descarga diferida: sólo se pide el blob cuando el modal ya está abierto.
  useEffect(() => {
    if (!attachment) {
      setImageUrl(null);
      setImageLoading(false);
      setImageError(null);
      return;
    }
    let cancelled = false;
    let localObjectUrl: string | null = null;
    setImageUrl(null);
    setImageError(null);
    setImageLoading(true);
    void downloadViewOnceAttachment(messageId, attachment.view_token)
      .then((blob) => {
        const nextUrl = URL.createObjectURL(blob);
        if (cancelled) {
          URL.revokeObjectURL(nextUrl);
          return;
        }
        localObjectUrl = nextUrl;
        setImageUrl(nextUrl);
      })
      .catch(() => {
        if (!cancelled) setImageError("No se pudo cargar la imagen de una sola vez.");
      })
      .finally(() => {
        if (!cancelled) setImageLoading(false);
      });
    return () => {
      cancelled = true;
      if (localObjectUrl) URL.revokeObjectURL(localObjectUrl);
    };
  }, [messageId, attachment]);

  useEffect(() => {
    restoreFocusRef.current = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      onCloseRef.current();
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      document.body.style.overflow = previousOverflow;
      restoreFocusRef.current?.focus();
    };
  }, []);

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="view-once-dialog-title"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onDoubleClick={(event) => event.stopPropagation()}
    >
      <div className="relative max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-xl border bg-card p-4 text-card-foreground shadow-2xl sm:p-6">
        <header className="mb-3 flex items-start justify-between gap-3">
          <div>
            <h2 id="view-once-dialog-title" className="text-lg font-semibold">Mensaje de una sola vez</h2>
            <p className="mt-1 text-xs text-muted-foreground">Sólo puedes verlo una vez. Al cerrar se ocultará para siempre.</p>
          </div>
          <Button
            ref={closeRef}
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Cerrar mensaje de una sola vez"
            onClick={onClose}
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </Button>
        </header>

        {content && (
          <p className="whitespace-pre-wrap break-words text-sm">{content}</p>
        )}

        {attachment && (
          <div className="mt-3">
            {imageLoading && <p role="status" className="text-sm text-muted-foreground">Cargando imagen…</p>}
            {imageError && <p role="alert" className="text-sm text-destructive">{imageError}</p>}
            {imageUrl && (
              <img
                src={imageUrl}
                alt={`Imagen de una sola vez: ${attachment.name || "adjunto"}`}
                className="max-h-[60dvh] w-auto max-w-full rounded-md object-contain"
              />
            )}
          </div>
        )}

        <footer className="mt-4 flex justify-end">
          <Button type="button" variant="outline" onClick={onClose}>Cerrar</Button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
