"use client";

import { useEffect, useState } from "react";
import { downloadMessageAttachment } from "@/services/chats";

interface AudioAttachmentProps {
  messageId: number;
  label: string;
}

// El audio nunca usa una URL pública: se descarga con la sesión autenticada y
// se reproduce desde un object URL que se revoca al desmontar o cambiar.
export default function AudioAttachment({ messageId, label }: AudioAttachmentProps) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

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
        if (!cancelled) setError("No se pudo cargar la nota de voz.");
      });

    return () => {
      cancelled = true;
      if (localObjectUrl) URL.revokeObjectURL(localObjectUrl);
    };
  }, [messageId]);

  if (error) {
    return (
      <p role="alert" className="text-sm">
        {error}
      </p>
    );
  }

  if (!objectUrl) {
    return <p role="status" className="text-sm opacity-80">Cargando nota de voz…</p>;
  }

  return (
    <audio
      controls
      preload="metadata"
      src={objectUrl}
      aria-label={label}
      className="w-full min-w-[220px] sm:min-w-[280px]"
    />
  );
}
