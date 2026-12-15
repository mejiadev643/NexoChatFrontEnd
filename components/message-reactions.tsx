"use client";

import type { FormEvent, KeyboardEvent as ReactKeyboardEvent, RefObject } from "react";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Plus, Smile } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { MessageReaction, ReactionEmoji } from "@/interfaces/MessageInterface";
import { REACTION_EMOJIS, getFlagImage, isValidReactionEmoji } from "@/lib/reactions";

// Dibuja banderas locales como imagen para que se vean igual en Windows;
// cualquier otro emoji se mantiene como texto.
export function EmojiGlyph({ emoji, className = "inline-block h-[1.1em] w-[1.45em] rounded-[2px] object-cover align-middle" }: { emoji: string; className?: string }) {
  const flag = getFlagImage(emoji);
  if (!flag) return <>{emoji}</>;
  return <img src={flag.src} alt={flag.label} draggable={false} className={className} />;
}

function reactionCountLabel(count: number): string {
  return count === 1 ? "1 reacción" : `${count} reacciones`;
}

interface MessageReactionChipsProps {
  reactions: MessageReaction[];
  archived: boolean;
  busy: boolean;
  onToggle: (emoji: ReactionEmoji) => void;
}

// Chips compactos debajo del contenido. Aceptan emojis libres y, en un grupo
// archivado, se muestran como texto no interactivo para conservar el historial.
export function MessageReactionChips({
  reactions,
  archived,
  busy,
  onToggle,
}: MessageReactionChipsProps) {
  if (reactions.length === 0) return null;

  return (
    <div role="group" className="mt-2 flex flex-wrap gap-1" aria-label="Reacciones del mensaje">
      {reactions.map((reaction) => {
        const label = `${reaction.emoji}, ${reactionCountLabel(reaction.count)}`;
        if (archived) {
          return (
            <span
              key={reaction.emoji}
              aria-label={label}
              className="inline-flex items-center gap-1 rounded-full border border-current/20 px-2 py-0.5 text-xs"
            >
              <span aria-hidden="true"><EmojiGlyph emoji={reaction.emoji} /></span>
              <span aria-hidden="true">{reaction.count}</span>
            </span>
          );
        }

        const action = reaction.reacted_by_me
          ? `${label}. Quitar mi reacción`
          : `${label}. Reaccionar con ${reaction.emoji}`;
        return (
          <button
            key={reaction.emoji}
            type="button"
            aria-label={action}
            aria-pressed={reaction.reacted_by_me}
            disabled={busy}
            onClick={() => onToggle(reaction.emoji)}
            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-60 ${
              reaction.reacted_by_me
                ? "border-primary bg-primary/10 font-medium"
                : "border-current/20 hover:bg-current/10"
            }`}
          >
            <span aria-hidden="true"><EmojiGlyph emoji={reaction.emoji} /></span>
            <span aria-hidden="true">{reaction.count}</span>
          </button>
        );
      })}
    </div>
  );
}

interface EmojiCategory {
  id: string;
  label: string;
  emojis: string[];
}

// Catálogo visual del panel ampliado. No sustituye la validación del backend;
// sólo ofrece atajos además del campo de emoji libre.
export const EMOJI_CATEGORIES: EmojiCategory[] = [
  {
    id: "caras",
    label: "Caras",
    emojis: ["😀", "😃", "😄", "😁", "😆", "😅", "😂", "🤣", "😊", "😇", "🙂", "🙃", "😉", "😌", "😍", "🥰", "😘", "😋", "🤔", "😐", "😮", "😢", "😭", "😡", "😱"],
  },
  {
    id: "gestos",
    label: "Gestos",
    emojis: ["👍", "👎", "👌", "✌️", "🤞", "🤟", "🤘", "🤙", "👋", "🙌", "👏", "🙏", "💪", "🤝", "☝️", "✋", "🖐️", "👊"],
  },
  {
    id: "corazones",
    label: "Corazones",
    emojis: ["❤️", "🧡", "💛", "💚", "💙", "💜", "🖤", "🤍", "🤎", "💔", "❣️", "💕", "💞", "💓", "💗", "💖", "💘", "💝"],
  },
  {
    id: "animales",
    label: "Animales",
    emojis: ["🐶", "🐱", "🐭", "🐹", "🐰", "🦊", "🐻", "🐼", "🐨", "🐯", "🦁", "🐮", "🐷", "🐸", "🐵", "🐔", "🐧", "🦄", "🐗", "🐴", "🐝", "🦋", "🐌", "🐞", "🐢", "🐍", "🐙", "🦀", "🐬", "🐳", "🐊", "🦓", "🦒", "🐘", "🦉", "🐺"],
  },
  {
    id: "comida",
    label: "Comida",
    emojis: ["🍏", "🍎", "🍐", "🍊", "🍋", "🍌", "🍉", "🍇", "🍓", "🍒", "🍑", "🍕", "🍔", "🍟", "🌮", "🍣", "🍩", "🍪", "☕", "🍺"],
  },
  {
    id: "objetos",
    label: "Objetos",
    emojis: ["📱", "💻", "⌨️", "🖥️", "🎧", "📷", "📚", "✏️", "📝", "🎁", "🎉", "🎈", "💡", "🔒", "🔑", "🕹️", "🎮", "⚽", "🏀", "🎸"],
  },
  {
    id: "simbolos",
    label: "Símbolos",
    emojis: ["✅", "❌", "⭐", "✨", "❓", "❗", "♥️", "♦️", "♠️", "♣️", "🔥", "💯", "💫", "♻️", "⚠️", "🚀", "🎯", "🏆"],
  },
  {
    id: "banderas",
    label: "Banderas",
    emojis: ["🇪🇸", "🇲🇽", "🇦🇷", "🇨🇴", "🇨🇱", "🇵🇪", "🇻🇪", "🇪🇨", "🇺🇾", "🇵🇾", "🇧🇴", "🇨🇷", "🇵🇦", "🇬🇹", "🇭🇳", "🇸🇻", "🇳🇮", "🇩🇴", "🇨🇺", "🇵🇷", "🇧🇷", "🇺🇸", "🇨🇦", "🇬🇧", "🇫🇷", "🇩🇪", "🇮🇹", "🇵🇹", "🇯🇵", "🇨🇳", "🇰🇷", "🇮🇳", "🇦🇺"],
  },
];

// Posición plana de cada categoría para asignar refs estables a las flechas.
const EMOJI_CATEGORY_OFFSETS = (() => {
  const offsets = new Map<string, number>();
  let index = 0;
  for (const category of EMOJI_CATEGORIES) {
    offsets.set(category.id, index);
    index += category.emojis.length;
  }
  return offsets;
})();

interface ReactionPickerProps {
  ownerName: string;
  disabled: boolean;
  onSelect: (emoji: ReactionEmoji) => void;
  // El dashboard necesita saber si hay un menú abierto para no cerrar el chat
  // con Escape: cada picker gestiona su propio Escape (spec 008).
  onOpenChange?: (open: boolean) => void;
  // Contenedor de mensajes: el menú no debe salir de él (p. ej. sobre la barra
  // lateral en ventanas estrechas).
  boundaryRef?: RefObject<HTMLElement | null>;
}

// Popover de reacciones: seis rápidos siempre visibles y un panel ampliado con
// categorías y emoji libre. Se cierra con Escape o clic exterior y devuelve el
// foco al disparador. Las flechas mueven el foco entre emojis.
export function ReactionPicker({ ownerName, disabled, onSelect, onOpenChange, boundaryRef }: ReactionPickerProps) {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [customEmoji, setCustomEmoji] = useState("");
  const [customError, setCustomError] = useState<string | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const panelItemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const customInputRef = useRef<HTMLInputElement>(null);
  const [position, setPosition] = useState<{ top: number; left: number; width: number } | null>(null);
  const panelId = useId();
  const inputId = useId();
  const errorId = useId();
  const hintId = useId();

  // El callback se guarda en un ref para no repetir notificaciones cuando el
  // padre cambia de identidad de función; sólo importa el estado abierto/cerrado.
  const onOpenChangeRef = useRef(onOpenChange);
  useEffect(() => {
    onOpenChangeRef.current = onOpenChange;
  });

  useEffect(() => {
    onOpenChangeRef.current?.(open);
    return () => {
      // Si el picker se desmonta abierto (p. ej. cambia la lista de mensajes),
      // el dashboard debe dejar de considerar que hay un overlay activo.
      if (open) onOpenChangeRef.current?.(false);
    };
  }, [open]);

  const close = useCallback((restoreFocus = true) => {
    setOpen(false);
    setExpanded(false);
    setCustomEmoji("");
    setCustomError(null);
    if (restoreFocus) triggerRef.current?.focus();
  }, []);

  const focusItem = useCallback((index: number) => {
    const next = (index + REACTION_EMOJIS.length) % REACTION_EMOJIS.length;
    setActiveIndex(next);
    itemRefs.current[next]?.focus();
  }, []);

  const panelItems = useCallback(
    () => panelItemRefs.current.filter((item): item is HTMLButtonElement => Boolean(item)),
    [],
  );

  const focusPanelItem = useCallback((index: number) => {
    const items = panelItems();
    if (items.length === 0) return;
    const next = (index + items.length) % items.length;
    items[next]?.focus();
  }, [panelItems]);

  // El menú se dibuja en un portal fijo y se limita al viewport: en pantallas
  // estrechas no debe salirse por la izquierda ni quedar cortado.
  const repositionMenu = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;

    // Límites: el viewport y, si existe, el panel de mensajes. Así el menú no
    // se dibuja encima de la barra lateral en ventanas estrechas.
    const boundary = boundaryRef?.current?.getBoundingClientRect();
    const minLeft = Math.max(8, boundary ? boundary.left + 8 : 8);
    const maxRight = Math.min(viewportWidth - 8, boundary ? boundary.right - 8 : viewportWidth - 8);
    const available = Math.max(120, maxRight - minLeft);
    const width = Math.min(expanded ? 320 : 240, available);
    const menuHeight = menuRef.current?.offsetHeight ?? 0;
    const left = Math.max(minLeft, Math.min(rect.right - width, maxRight - width));

    const minTop = Math.max(8, boundary ? boundary.top + 8 : 8);
    const maxBottom = Math.min(viewportHeight - 8, boundary ? boundary.bottom - 8 : viewportHeight - 8);
    let top = rect.top - menuHeight - 6;
    if (menuHeight && top < minTop) top = Math.min(rect.bottom + 6, maxBottom - menuHeight);
    setPosition({ top: Math.max(minTop, top), left, width });
  }, [boundaryRef, expanded]);

  useLayoutEffect(() => {
    if (!open) {
      setPosition(null);
      return;
    }
    repositionMenu();
  }, [open, expanded, repositionMenu]);

  useEffect(() => {
    if (!open) return;
    const handler = () => repositionMenu();
    window.addEventListener("resize", handler);
    window.addEventListener("scroll", handler, true);
    return () => {
      window.removeEventListener("resize", handler);
      window.removeEventListener("scroll", handler, true);
    };
  }, [open, repositionMenu]);

  useEffect(() => {
    if (!open) return;
    setActiveIndex(0);
    itemRefs.current[0]?.focus();

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (menuRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      close();
    };

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, close]);

  // Al abrir el panel ampliado llevamos el foco al campo libre para pegar.
  useEffect(() => {
    if (expanded) customInputRef.current?.focus();
  }, [expanded]);

  const handleMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      event.preventDefault();
      focusItem(activeIndex + 1);
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      event.preventDefault();
      focusItem(activeIndex - 1);
    } else if (event.key === "Home") {
      event.preventDefault();
      focusItem(0);
    } else if (event.key === "End") {
      event.preventDefault();
      focusItem(REACTION_EMOJIS.length - 1);
    }
  };

  const handlePanelKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement | null;
    if (target?.tagName === "INPUT") return;

    const delta = event.key === "ArrowRight" || event.key === "ArrowDown"
      ? 1
      : event.key === "ArrowLeft" || event.key === "ArrowUp"
        ? -1
        : 0;
    if (delta === 0) return;

    const items = panelItems();
    if (items.length === 0) return;
    event.preventDefault();
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    focusPanelItem(current === -1 ? 0 : current + delta);
  };

  const selectEmoji = (emoji: ReactionEmoji) => {
    onSelect(emoji);
    close();
  };

  const submitCustomEmoji = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const candidate = customEmoji.trim();
    if (!isValidReactionEmoji(candidate)) {
      setCustomError("Escribe o pega un emoji válido, sin texto ni espacios.");
      return;
    }
    setCustomError(null);
    selectEmoji(candidate);
  };

  return (
    <div className="relative">
      <Button
        ref={triggerRef}
        type="button"
        variant="ghost"
        size="sm"
        className="h-6 px-2 text-inherit opacity-70 hover:opacity-100"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Reaccionar a mensaje de ${ownerName}`}
        disabled={disabled}
        onClick={() => (open ? close(false) : setOpen(true))}
      >
        <Smile className="h-4 w-4" aria-hidden="true" />
        <span aria-hidden="true" className="hidden sm:inline">Reaccionar</span>
      </Button>

      {open && typeof document !== "undefined" && createPortal(
        <div
          ref={menuRef}
          style={{
            position: "fixed",
            top: position?.top ?? 0,
            left: position?.left ?? 0,
            width: position?.width,
            visibility: position ? "visible" : "hidden",
          }}
          className="z-[60] max-h-[calc(100dvh-1rem)] overflow-y-auto rounded-lg border bg-popover p-1 shadow-lg"
        >
          <div
            role="menu"
            aria-label={`Reacciones para mensaje de ${ownerName}`}
            onKeyDown={handleMenuKeyDown}
            className="flex gap-0.5"
          >
            {REACTION_EMOJIS.map((emoji, index) => (
              <button
                key={emoji}
                ref={(element) => { itemRefs.current[index] = element; }}
                type="button"
                role="menuitem"
                aria-label={`Reaccionar con ${emoji}`}
                onFocus={() => setActiveIndex(index)}
                onClick={() => selectEmoji(emoji)}
                className="rounded p-1.5 text-lg hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
              >
                <EmojiGlyph emoji={emoji} className="mx-auto block h-[1.1em] w-[1.45em] rounded-[2px] object-cover" />
              </button>
            ))}
          </div>

          <div className="mt-1 border-t border-border/60 pt-1">
            <button
              type="button"
              aria-expanded={expanded}
              aria-controls={panelId}
              aria-label="Más emojis"
              onClick={() => {
                setExpanded((current) => !current);
                setCustomError(null);
              }}
              className="flex w-full items-center gap-1 rounded px-2 py-1 text-left text-xs text-muted-foreground hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Más emojis
            </button>
          </div>

          {expanded && (
            <div
              id={panelId}
              role="group"
              aria-label="Más emojis"
              onKeyDown={handlePanelKeyDown}
              className="mt-1 max-h-64 space-y-2 overflow-y-auto pr-1"
            >
              {EMOJI_CATEGORIES.map((category) => (
                <section key={category.id} aria-labelledby={`${panelId}-${category.id}`}>
                  <p
                    id={`${panelId}-${category.id}`}
                    className="px-1 pb-1 text-xs font-semibold text-muted-foreground"
                  >
                    {category.label}
                  </p>
                  <div className="grid grid-cols-8 gap-0.5">
                    {category.emojis.map((emoji, emojiIndex) => {
                      const flatIndex = (EMOJI_CATEGORY_OFFSETS.get(category.id) ?? 0) + emojiIndex;
                      return (
                        <button
                          key={emoji}
                          ref={(element) => { panelItemRefs.current[flatIndex] = element; }}
                          type="button"
                          aria-label={`Reaccionar con ${emoji}`}
                          onClick={() => selectEmoji(emoji)}
                          className="rounded p-1 text-base hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
                        >
                          <EmojiGlyph emoji={emoji} className="mx-auto block h-[1.1em] w-[1.45em] rounded-[2px] object-cover" />
                        </button>
                      );
                    })}
                  </div>
                </section>
              ))}

              <form onSubmit={submitCustomEmoji} className="space-y-1 border-t border-border/60 pt-2">
                <label htmlFor={inputId} className="px-1 text-xs font-semibold text-muted-foreground">
                  Emoji libre
                </label>
                <div className="flex items-start gap-1">
                  <input
                    id={inputId}
                    ref={customInputRef}
                    type="text"
                    value={customEmoji}
                    onChange={(event) => {
                      setCustomEmoji(event.target.value);
                      if (customError) setCustomError(null);
                    }}
                    aria-invalid={customError ? true : undefined}
                    aria-describedby={customError ? errorId : hintId}
                    placeholder="Pega o escribe un emoji"
                    autoComplete="off"
                    className="min-w-0 flex-1 rounded-md border bg-background px-2 py-1 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
                  />
                  <button
                    type="submit"
                    className="rounded-md bg-primary px-2 py-1 text-xs font-medium text-primary-foreground hover:bg-primary/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
                  >
                    Usar
                  </button>
                </div>
                {customError ? (
                  <p id={errorId} role="alert" className="px-1 text-xs text-destructive">
                    {customError}
                  </p>
                ) : (
                  <p id={hintId} className="px-1 text-xs text-muted-foreground">
                    Hasta 8 símbolos; sin texto ni espacios.
                  </p>
                )}
              </form>
            </div>
          )}
        </div>,
        document.body,
      )}
    </div>
  );
}
