import type { LinkPreview } from "@/interfaces/MessageInterface";

// Sólo se permiten enlaces HTTP(S): nunca `javascript:`, `data:` ni otros
// esquemas, tanto en el texto como en la tarjeta de vista previa.
export function isSafeHttpUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return (parsed.protocol === "http:" || parsed.protocol === "https:") && parsed.hostname.length > 0;
  } catch {
    return false;
  }
}

function optionalText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

// Allowlist del contrato de la spec 011: cualquier campo extra del backend no
// llega a la UI y una vista previa sin URL http(s) válida se descarta.
export function normalizeLinkPreview(input: unknown): LinkPreview | null {
  if (!input || typeof input !== "object") return null;
  const candidate = input as Record<string, unknown>;
  const url = optionalText(candidate.url);
  if (!url || !isSafeHttpUrl(url)) return null;
  return {
    url,
    title: optionalText(candidate.title),
    description: optionalText(candidate.description),
    site_name: optionalText(candidate.site_name),
    image_url: optionalText(candidate.image_url),
  };
}
