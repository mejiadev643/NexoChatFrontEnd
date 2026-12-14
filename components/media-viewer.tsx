"use client";

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";

interface MediaViewerProps {
  kind: "image" | "video";
  src: string;
  label: string;
  onClose: () => void;
}

// Visor modal para imagen/vídeo. Se abre sobre la página (portal), bloquea el
// scroll de fondo, cierra con Escape, botón o clic fuera y devuelve el foco.
export default function MediaViewer({ kind, src, label, onClose }: MediaViewerProps) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    restoreFocusRef.current = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      document.body.style.overflow = previousOverflow;
      restoreFocusRef.current?.focus();
    };
  }, [onClose]);

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/85 p-3 backdrop-blur-sm sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={label}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onDoubleClick={(event) => event.stopPropagation()}
    >
      <Button
        ref={closeRef}
        type="button"
        variant="secondary"
        size="icon"
        aria-label="Cerrar visor"
        onClick={onClose}
        className="absolute right-3 top-3 h-10 w-10 rounded-full bg-white/15 text-white hover:bg-white/25"
      >
        <X className="h-5 w-5" aria-hidden="true" />
      </Button>

      {kind === "image" ? (
        <img
          src={src}
          alt={label}
          className="max-h-[88dvh] max-w-[94vw] rounded-md object-contain shadow-2xl"
        />
      ) : (
        <video
          src={src}
          controls
          autoPlay={false}
          preload="metadata"
          aria-label={label}
          className="max-h-[88dvh] max-w-[94vw] rounded-md bg-black shadow-2xl"
        />
      )}
    </div>,
    document.body,
  );
}
