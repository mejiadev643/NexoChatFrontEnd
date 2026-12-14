"use client";

import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { fetchConversationAvatar, fetchUserAvatar } from "@/services/chats";

type AvatarScope = "user" | "conversation";

interface ProtectedAvatarProps {
  scope: AvatarScope;
  resourceId: number;
  avatarUrl?: string | null;
  previewUrl?: string | null;
  fallback: ReactNode;
  className?: string;
  imageAlt?: string;
}

export default function ProtectedAvatar({
  scope,
  resourceId,
  avatarUrl,
  previewUrl,
  fallback,
  className,
  imageAlt = "",
}: ProtectedAvatarProps) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let localObjectUrl: string | null = null;
    setObjectUrl(null);

    if (previewUrl || !avatarUrl) return () => { cancelled = true; };

    const loadAvatar = scope === "user" ? fetchUserAvatar : fetchConversationAvatar;
    void loadAvatar(resourceId)
      .then((image) => {
        const nextObjectUrl = URL.createObjectURL(image);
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
  }, [scope, resourceId, avatarUrl, previewUrl]);

  return (
    <Avatar className={className}>
      <AvatarImage src={previewUrl ?? objectUrl ?? undefined} alt={imageAlt} />
      <AvatarFallback>{fallback}</AvatarFallback>
    </Avatar>
  );
}
