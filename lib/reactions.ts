import type { MessageReaction, ReactionEmoji } from "@/interfaces/MessageInterface";

// Seis reacciones rápidas aprobadas en la spec 003. Siguen apareciendo primero
// aunque el catálogo ahora acepte cualquier emoji válido.
export const REACTION_EMOJIS = ["👍", "❤️", "😂", "😮", "😢", "🙏"] as const;

export type QuickReactionEmoji = (typeof REACTION_EMOJIS)[number];

// Banderas disponibles como SVG locales. Windows no dibuja las banderas
// Unicode (muestra pares de letras), por eso la UI las sustituye por imágenes.
const FLAG_COUNTRIES: Record<string, string> = {
  es: "España",
  mx: "México",
  ar: "Argentina",
  co: "Colombia",
  cl: "Chile",
  pe: "Perú",
  ve: "Venezuela",
  ec: "Ecuador",
  uy: "Uruguay",
  py: "Paraguay",
  bo: "Bolivia",
  cr: "Costa Rica",
  pa: "Panamá",
  gt: "Guatemala",
  hn: "Honduras",
  sv: "El Salvador",
  ni: "Nicaragua",
  do: "República Dominicana",
  cu: "Cuba",
  pr: "Puerto Rico",
  br: "Brasil",
  us: "Estados Unidos",
  ca: "Canadá",
  gb: "Reino Unido",
  fr: "Francia",
  de: "Alemania",
  it: "Italia",
  pt: "Portugal",
  jp: "Japón",
  cn: "China",
  kr: "Corea del Sur",
  in: "India",
  au: "Australia",
};

export interface FlagImageInfo {
  code: string;
  src: string;
  label: string;
}

// Sólo dos indicadores regionales consecutivos forman una bandera; el resto
// de emojis (incluidas secuencias ZWJ o tonos de piel) se renderiza como texto.
export function flagEmojiCode(value: string): string | null {
  const points = Array.from(value);
  if (points.length !== 2) return null;
  const codes = points.map((point) => point.codePointAt(0) ?? 0);
  const isRegional = (code: number) => code >= 0x1f1e6 && code <= 0x1f1ff;
  if (!codes.every(isRegional)) return null;
  return codes.map((code) => String.fromCharCode(97 + code - 0x1f1e6)).join("");
}

export function getFlagImage(value: string): FlagImageInfo | null {
  const code = flagEmojiCode(value);
  if (!code) return null;
  const country = FLAG_COUNTRIES[code];
  if (!country) return null;
  return { code, src: `/flags/${code}.svg`, label: `Bandera de ${country}` };
}

// Límites alineados con el contrato del backend (spec 007).
const MAX_REACTION_CODE_POINTS = 8;
const MAX_REACTION_BYTES = 32;

const QUICK_REACTION_SET = new Set<string>(REACTION_EMOJIS);
// Se rechazan letras, dígitos, espacios y los delimitadores usados por HTML.
const FORBIDDEN_REACTION_CHARS = /[\p{L}\p{N}\s<>]/u;
// Debe existir al menos un símbolo pictográfico, bandera, tono de piel o
// símbolo clásico; una cadena de selectores suelta no es un emoji.
const EMOJI_SYMBOL_PATTERN =
  /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\u20E3\u2600-\u27BF]/u;

function utf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

// Validación de forma compartida por el panel, los chips y los tests.
export function isValidReactionEmoji(value: unknown): value is ReactionEmoji {
  if (typeof value !== "string" || value.length === 0) return false;
  if (utf8ByteLength(value) > MAX_REACTION_BYTES) return false;

  const codePoints = Array.from(value);
  if (codePoints.length > MAX_REACTION_CODE_POINTS) return false;
  if (FORBIDDEN_REACTION_CHARS.test(value)) return false;

  return EMOJI_SYMBOL_PATTERN.test(value);
}

// Alias histórico usado por consumidores previos a la spec 007.
export const isReactionEmoji = isValidReactionEmoji;

function compareCodePoints(a: string, b: string): number {
  const left = Array.from(a);
  const right = Array.from(b);
  const limit = Math.min(left.length, right.length);
  for (let index = 0; index < limit; index += 1) {
    const difference = (left[index].codePointAt(0) ?? 0) - (right[index].codePointAt(0) ?? 0);
    if (difference !== 0) return difference;
  }
  return left.length - right.length;
}

// Orden estable: primero los seis rápidos en su orden, después por número de
// reacciones descendente y, en empate, por punto de código.
export function sortReactions(reactions: MessageReaction[]): MessageReaction[] {
  return [...reactions].sort((a, b) => {
    const aQuick = QUICK_REACTION_SET.has(a.emoji);
    const bQuick = QUICK_REACTION_SET.has(b.emoji);
    if (aQuick || bQuick) {
      if (!aQuick) return 1;
      if (!bQuick) return -1;
      return (
        (REACTION_EMOJIS as readonly string[]).indexOf(a.emoji) -
        (REACTION_EMOJIS as readonly string[]).indexOf(b.emoji)
      );
    }

    if (b.count !== a.count) return b.count - a.count;
    return compareCodePoints(a.emoji, b.emoji);
  });
}

// Normaliza tanto respuestas REST como el payload del evento. Acepta emojis
// libres válidos, descarta identidades de terceros y valores fuera de forma.
export function normalizeReactions(raw: unknown): MessageReaction[] {
  if (!Array.isArray(raw)) return [];

  const byEmoji = new Map<string, MessageReaction>();
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const { emoji, count, reacted_by_me } = entry as {
      emoji?: unknown;
      count?: unknown;
      reacted_by_me?: unknown;
    };
    if (!isValidReactionEmoji(emoji) || byEmoji.has(emoji)) continue;

    const numericCount = typeof count === "number" ? count : Number(count);
    if (!Number.isFinite(numericCount)) continue;
    const normalizedCount = Math.trunc(numericCount);
    if (normalizedCount < 1) continue;

    byEmoji.set(emoji, {
      emoji,
      count: normalizedCount,
      reacted_by_me: reacted_by_me === true,
    });
  }

  return sortReactions([...byEmoji.values()]);
}

interface ReactionEventLike {
  user_id?: number;
  emoji?: unknown;
  reactions?: unknown;
}

// El evento no lleva `reacted_by_me` porque es un único broadcast para todos
// los miembros. Conservamos el estado propio y sólo lo recalculamos cuando el
// autor del cambio es el usuario de la sesión.
export function applyReactionEvent(
  current: MessageReaction[] | undefined,
  event: ReactionEventLike,
  currentUserId?: number,
): MessageReaction[] {
  const previous = new Map((current ?? []).map((reaction) => [reaction.emoji, reaction]));
  const ownChange = currentUserId !== undefined && event.user_id === currentUserId;
  const eventEmoji = isValidReactionEmoji(event.emoji) ? event.emoji : null;
  const counts = normalizeReactions(event.reactions);

  return counts.map((reaction) => {
    let reactedByMe = previous.get(reaction.emoji)?.reacted_by_me ?? false;
    if (ownChange) reactedByMe = eventEmoji === reaction.emoji;
    return { ...reaction, reacted_by_me: reactedByMe };
  });
}

// Actualización optimista de una única reacción por persona y mensaje:
// elegir el mismo emoji la quita; elegir otro reemplaza la anterior.
export function toggleReactionOptimistically(
  reactions: MessageReaction[] | undefined,
  emoji: ReactionEmoji,
): MessageReaction[] {
  const current = reactions ?? [];
  if (!isValidReactionEmoji(emoji)) return current;

  const mine = current.find((reaction) => reaction.reacted_by_me);
  const removing = mine?.emoji === emoji;
  const next = new Map(current.map((reaction) => [reaction.emoji, { ...reaction }]));

  if (mine) {
    const remaining = mine.count - 1;
    // Al retirar mi reacción, el emoji deja de estar marcado como propio.
    if (remaining > 0) next.set(mine.emoji, { ...mine, count: remaining, reacted_by_me: false });
    else next.delete(mine.emoji);
  }

  if (!removing) {
    const existing = next.get(emoji);
    next.set(emoji, {
      emoji,
      count: (existing?.count ?? 0) + 1,
      reacted_by_me: true,
    });
  }

  return sortReactions([...next.values()]);
}
