"use client";

import { useEffect, useState } from "react";
import type { LinkPreview } from "@/interfaces/MessageInterface";
import { normalizeLinkPreview } from "@/lib/link-preview";
import { fetchMessagePreviewImage } from "@/services/chats";

interface LinkPreviewCardProps {
  messageId: number;
  preview: LinkPreview | null | undefined;
}

// Imagen de la tarjeta: se descarga siempre con la sesión desde el endpoint
// autenticado y se muestra con un object URL revocado al desmontar/cambiar.
// Si falla, la tarjeta sigue visible sin imagen.
function PreviewImage({ messageId, imageUrl }: { messageId: number; imageUrl: string }) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let localObjectUrl: string | null = null;
    setObjectUrl(null);

    void fetchMessagePreviewImage(messageId)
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
        if (!cancelled) setObjectUrl(null);
      });

    return () => {
      cancelled = true;
      if (localObjectUrl) URL.revokeObjectURL(localObjectUrl);
    };
  }, [messageId, imageUrl]);

  if (!objectUrl) return null;

  return (
    <img
      src={objectUrl}
      alt=""
      aria-hidden="true"
      loading="lazy"
      className="h-36 w-full flex-shrink-0 object-cover sm:h-24 sm:w-32"
    />
  );
}

export default function LinkPreviewCard({ messageId, preview }: LinkPreviewCardProps) {
  const safePreview = normalizeLinkPreview(preview);
  if (!safePreview) return null;
  // Sin título ni descripción no hay contenido útil: no se muestra tarjeta vacía.
  if (!safePreview.title && !safePreview.description) return null;

  const labelSource = safePreview.title ?? safePreview.site_name ?? safePreview.url;
  return (
    <a
      href={safePreview.url}
      target="_blank"
      rel="noopener noreferrer nofollow"
      aria-label={`Abrir enlace: ${labelSource} (se abre en una pestaña nueva)`}
      className="mt-2 flex w-full max-w-full flex-col overflow-hidden rounded-lg border border-current/20 bg-current/5 text-left no-underline transition-colors hover:bg-current/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current sm:flex-row"
    >
      {safePreview.image_url && (
        <PreviewImage messageId={messageId} imageUrl={safePreview.image_url} />
      )}
      <span className="min-w-0 flex-1 p-2">
        {safePreview.site_name && (
          <span className="block truncate text-[11px] uppercase tracking-wide opacity-70">
            {safePreview.site_name}
          </span>
        )}
        {safePreview.title && (
          <span className="block truncate text-sm font-semibold">{safePreview.title}</span>
        )}
        {safePreview.description && (
          <span className="line-clamp-2 text-xs opacity-80">{safePreview.description}</span>
        )}
      </span>
    </a>
  );
}
