"use client";

import { useEffect, useState } from "react";
import { fetchStickerImage } from "@/services/stickers";
import { cn } from "@/lib/utils";

interface UseStickerObjectUrlResult {
  src: string | null;
  loading: boolean;
  error: boolean;
}

// Descarga la imagen del sticker con la sesión y la expone como object URL
// revocado al desmontar o cambiar de sticker. Nunca se usa la URL como src directo.
export function useStickerObjectUrl(stickerId: number, imageUrl: string | null): UseStickerObjectUrlResult {
  const [src, setSrc] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let localObjectUrl: string | null = null;
    setSrc(null);
    setError(false);
    setLoading(true);

    if (!imageUrl) {
      setLoading(false);
      setError(true);
      return () => { cancelled = true; };
    }

    void fetchStickerImage(stickerId)
      .then((blob) => {
        const nextObjectUrl = URL.createObjectURL(blob);
        if (cancelled) {
          URL.revokeObjectURL(nextObjectUrl);
          return;
        }
        localObjectUrl = nextObjectUrl;
        setSrc(nextObjectUrl);
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) {
          setError(true);
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
      if (localObjectUrl) URL.revokeObjectURL(localObjectUrl);
    };
  }, [stickerId, imageUrl]);

  return { src, loading, error };
}

interface StickerImageProps {
  stickerId: number;
  imageUrl: string | null;
  alt: string;
  className?: string;
}

export default function StickerImage({ stickerId, imageUrl, alt, className }: StickerImageProps) {
  const { src, loading, error } = useStickerObjectUrl(stickerId, imageUrl);

  if (error) {
    return (
      <span
        role="img"
        aria-label={`${alt} no disponible`}
        className={cn("flex items-center justify-center rounded-md bg-muted text-center text-[11px] text-muted-foreground", className)}
      >
        No disponible
      </span>
    );
  }

  if (loading || !src) {
    return (
      <span
        role="status"
        className={cn("flex items-center justify-center rounded-md bg-muted text-[11px] text-muted-foreground", className)}
      >
        Cargando…
      </span>
    );
  }

  return <img src={src} alt={alt} loading="lazy" className={cn("object-contain", className)} />;
}
