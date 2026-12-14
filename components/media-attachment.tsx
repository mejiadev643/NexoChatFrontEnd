"use client";

import { useEffect, useRef, useState } from "react";
import { Maximize2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { downloadMessageAttachment } from "@/services/chats";
import MediaViewer from "./media-viewer";

interface MediaAttachmentProps {
  messageId: number;
  kind: "image" | "video";
  label: string;
}

// Imagen y vídeo nunca usan URL pública: se descargan con la sesión y se
// muestran desde un object URL revocado al desmontar o cambiar de mensaje.
// La imagen se amplía con clic y el vídeo con el botón «ampliar»; ninguno abre
// pestañas nuevas (la descarga es el botón aparte).
export default function MediaAttachment({ messageId, kind, label }: MediaAttachmentProps) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [viewerOpen, setViewerOpen] = useState(false);
  const inlineVideoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    let cancelled = false;
    let localObjectUrl: string | null = null;
    setObjectUrl(null);
    setError(null);

    void downloadMessageAttachment(messageId)
      .then((blob) => {
        const nextObjectUrl = URL.createObjectURL(blob);
        if (cancelled) {
          URL.revokeObjectURL(nextObjectUrl);
          return;
        }
        localObjectUrl = nextObjectUrl;
        setObjectUrl(nextObjectUrl);
      })
      .catch(() => {
        if (!cancelled) setError(kind === "image" ? "No se pudo cargar la imagen." : "No se pudo cargar el vídeo.");
      });

    return () => {
      cancelled = true;
      if (localObjectUrl) URL.revokeObjectURL(localObjectUrl);
    };
  }, [messageId, kind]);

  // Al abrir el visor, pausamos el vídeo inline para que no suenen dos pistas.
  useEffect(() => {
    if (viewerOpen) inlineVideoRef.current?.pause();
  }, [viewerOpen]);

  if (error) return <p role="alert" className="text-sm text-destructive">{error}</p>;
  if (!objectUrl) return <p role="status" className="text-sm text-muted-foreground">Cargando {kind === "image" ? "imagen" : "vídeo"}…</p>;

  return (
    <>
      {kind === "video" ? (
        <div className="relative">
          <video
            ref={inlineVideoRef}
            src={objectUrl}
            controls
            preload="metadata"
            aria-label={label}
            className="max-h-80 w-full rounded-md"
          />
          <Button
            type="button"
            variant="secondary"
            size="icon"
            className="absolute right-2 top-2 h-8 w-8 rounded-full border-0 bg-black/55 text-white backdrop-blur hover:bg-black/75"
            aria-label="Ver vídeo en grande"
            onClick={() => setViewerOpen(true)}
          >
            <Maximize2 className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setViewerOpen(true)}
          aria-label={`Ver ${label} en grande`}
          className="block cursor-zoom-in rounded-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
        >
          <img src={objectUrl} alt={label} loading="lazy" className="max-h-80 w-auto max-w-full rounded-md" />
        </button>
      )}

      {viewerOpen && (
        <MediaViewer
          kind={kind}
          src={objectUrl}
          label={label}
          onClose={() => setViewerOpen(false)}
        />
      )}
    </>
  );
}
