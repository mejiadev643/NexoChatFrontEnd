import type { ReactNode } from "react";
import type { MessageMention } from "@/interfaces/MessageInterface";
import { isSafeHttpUrl } from "@/lib/link-preview";
import { getFlagImage } from "@/lib/reactions";

// Caracteres que forman palabra para las fronteras de mención: letras y
// números Unicode más guion bajo, iguales a la validación del backend.
const MENTION_WORD_PATTERN = "\\p{L}\\p{N}_";
const URL_PATTERN = /\bhttps?:\/\/[^\s<>"']+/gi;
const TRAILING_PUNCTUATION = /[.,;:!?'"“”‘’«»]/;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function countChar(value: string, character: string): number {
  let count = 0;
  for (const current of value) if (current === character) count += 1;
  return count;
}

// Recorta puntuación final y cierres desbalanceados sin comerse paréntesis que
// forman parte real de la URL (p. ej. `.../Foo_(bar)`).
export function trimUrlCandidate(candidate: string): string {
  let url = candidate;
  while (url.length > 0) {
    const last = url[url.length - 1];
    if (TRAILING_PUNCTUATION.test(last)) {
      url = url.slice(0, -1);
      continue;
    }
    if (last === ")" && countChar(url, ")") > countChar(url, "(")) {
      url = url.slice(0, -1);
      continue;
    }
    if (last === "]" && countChar(url, "]") > countChar(url, "[")) {
      url = url.slice(0, -1);
      continue;
    }
    if (last === "}" && countChar(url, "}") > countChar(url, "{")) {
      url = url.slice(0, -1);
      continue;
    }
    break;
  }
  return url;
}

export interface LinkMatch {
  start: number;
  end: number;
  url: string;
}

// Detecta únicamente URLs http(s) válidas. Cualquier otro esquema
// (`javascript:`, `data:`, etc.) permanece como texto plano.
export function findLinkMatches(content: string): LinkMatch[] {
  const matches: LinkMatch[] = [];
  for (const match of content.matchAll(URL_PATTERN)) {
    const raw = match[0];
    const url = trimUrlCandidate(raw);
    if (!url || !isSafeHttpUrl(url)) continue;
    const start = match.index ?? 0;
    matches.push({ start, end: start + url.length, url });
  }
  return matches;
}

// Sustituye banderas Unicode soportadas por su SVG local; así se ven también
// en Windows, donde el emoji de bandera se dibuja como dos letras.
function renderFlags(text: string, offset: number): ReactNode {
  if (!text) return text;
  const pattern = /[\u{1F1E6}-\u{1F1FF}]{2}/gu;
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let matched = false;
  for (const match of text.matchAll(pattern)) {
    const value = match[0];
    const flag = getFlagImage(value);
    if (!flag) continue;
    matched = true;
    const index = match.index ?? 0;
    if (index > lastIndex) nodes.push(text.slice(lastIndex, index));
    nodes.push(
      <img
        key={`flag-${offset + index}`}
        src={flag.src}
        alt={flag.label}
        draggable={false}
        className="inline-block h-[1.1em] w-[1.45em] rounded-[2px] object-cover align-[-0.15em]"
      />,
    );
    lastIndex = index + value.length;
  }
  if (!matched) return text;
  if (lastIndex < text.length) nodes.push(text.slice(lastIndex));
  return nodes;
}

// Utilidad para vistas cortas (lista de chats, citas, fijados) que sólo
// necesitan sustituir banderas sin resaltar menciones ni enlazar URLs.
export function renderFlagEmojis(text: string): ReactNode {
  return renderFlags(text, 0);
}

function appendRendered(nodes: ReactNode[], rendered: ReactNode): void {
  if (Array.isArray(rendered)) nodes.push(...rendered);
  else nodes.push(rendered);
}

function renderMentions(
  text: string,
  names: string[],
  own: boolean,
  offset: number,
  mentionAll: boolean,
): ReactNode {
  // Con `mention_all` activo se resalta también el token exacto `@todos`.
  const tokens = mentionAll && !names.includes("todos") ? [...names, "todos"] : names;
  if (tokens.length === 0) return renderFlags(text, offset);
  const pattern = new RegExp(
    `(^|[^${MENTION_WORD_PATTERN}@])(@(?:${tokens.map(escapeRegExp).join("|")}))(?![${MENTION_WORD_PATTERN}])`,
    "gu",
  );
  const mentionTexts = new Set(tokens.map((name) => `@${name}`));
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  for (const match of text.matchAll(pattern)) {
    const mention = match[2];
    if (!mentionTexts.has(mention)) continue;
    const index = match.index ?? 0;
    const delimiter = match[1] ?? "";
    if (index > lastIndex) appendRendered(nodes, renderFlags(text.slice(lastIndex, index), offset + lastIndex));
    if (delimiter) nodes.push(delimiter);
    nodes.push(
      <mark
        key={`mention-${offset + index}`}
        className={own
          ? "rounded bg-black/20 px-0.5 font-semibold text-primary-foreground"
          : "rounded bg-primary/10 px-0.5 font-semibold text-primary dark:bg-primary/20 dark:text-foreground"}
      >
        {mention}
      </mark>,
    );
    lastIndex = index + delimiter.length + mention.length;
  }
  if (nodes.length === 0) return renderFlags(text, offset);
  if (lastIndex < text.length) appendRendered(nodes, renderFlags(text.slice(lastIndex), offset + lastIndex));
  return nodes;
}

// Resalta menciones guardadas y enlaza URLs http(s) usando sólo nodos de texto
// y `<a>`; nunca se interpreta HTML del usuario. Las menciones dentro de una
// URL no se resaltan para no partir el enlace.
export function renderMessageContent(
  content: string,
  mentions: MessageMention[] | undefined,
  own: boolean,
  mentionAll = false,
): ReactNode {
  const names = [...new Set((mentions ?? []).map((mention) => mention.name).filter(Boolean))]
    .sort((first, second) => second.length - first.length);
  const links = findLinkMatches(content);
  if (links.length === 0) {
    return renderMentions(content, names, own, 0, mentionAll);
  }

  const nodes: ReactNode[] = [];
  let cursor = 0;
  for (const link of links) {
    if (link.start > cursor) {
      const chunk = content.slice(cursor, link.start);
      const rendered = renderMentions(chunk, names, own, cursor, mentionAll);
      if (Array.isArray(rendered)) nodes.push(...rendered);
      else nodes.push(rendered);
    }
    nodes.push(
      <a
        key={`link-${link.start}`}
        href={link.url}
        target="_blank"
        rel="noopener noreferrer nofollow"
        className="rounded-sm underline underline-offset-2 decoration-current/70 hover:decoration-current focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current break-all"
      >
        {link.url}
      </a>,
    );
    cursor = link.end;
  }
  if (cursor < content.length) {
    const tail = content.slice(cursor);
    const rendered = renderMentions(tail, names, own, cursor, mentionAll);
    if (Array.isArray(rendered)) nodes.push(...rendered);
    else nodes.push(rendered);
  }
  return nodes;
}
