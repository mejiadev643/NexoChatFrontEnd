import { describe, expect, it } from "vitest";
import {
  applyReactionEvent,
  flagEmojiCode,
  getFlagImage,
  isValidReactionEmoji,
  normalizeReactions,
  toggleReactionOptimistically,
} from "./reactions";

describe("reacciones", () => {
  it("normaliza emojis rápidos y libres, ordena y descarta valores inválidos", () => {
    const reactions = normalizeReactions([
      { emoji: "🙏", count: "2", reacted_by_me: false, user_id: 9, name: "Tercero" },
      { emoji: "👍", count: 3, reacted_by_me: true },
      { emoji: "🚀", count: 8, reacted_by_me: true },
      { emoji: "❤", count: 1, reacted_by_me: true },
      { emoji: "😂", count: 0, reacted_by_me: true },
      { emoji: "hola", count: 4, reacted_by_me: true },
    ]);

    // Los seis rápidos primero en su orden; después por count descendente.
    expect(reactions).toEqual([
      { emoji: "👍", count: 3, reacted_by_me: true },
      { emoji: "🙏", count: 2, reacted_by_me: false },
      { emoji: "🚀", count: 8, reacted_by_me: true },
      { emoji: "❤", count: 1, reacted_by_me: true },
    ]);
    expect(JSON.stringify(reactions)).not.toContain("Tercero");
    expect(JSON.stringify(reactions)).not.toContain("user_id");
  });

  it("ordena el resto por count y desempata por punto de código", () => {
    expect(normalizeReactions([
      { emoji: "🚀", count: 2 },
      { emoji: "🍕", count: 2 },
      { emoji: "🌙", count: 5 },
    ]).map((reaction) => reaction.emoji)).toEqual(["🌙", "🍕", "🚀"]);
  });

  it("valida la forma de un emoji libre", () => {
    for (const valid of ["🚀", "🍕", "❤", "❤️", "👍🏽", "🇪🇸", "👨‍👩‍👧‍👦"]) {
      expect(isValidReactionEmoji(valid), valid).toBe(true);
    }

    for (const invalid of ["", " ", "hola", "a1", "<3", "😀 texto", "😀 😀", "🙂🙂🙂🙂🙂🙂🙂🙂🙂", "❤\uFE0F\uFE0F\uFE0F\uFE0F\uFE0F\uFE0F\uFE0F\uFE0F"]) {
      expect(isValidReactionEmoji(invalid), JSON.stringify(invalid)).toBe(false);
    }
  });

  it("reemplaza la reacción propia entre rápido y libre, y la quita al repetir", () => {
    const withQuick = [
      { emoji: "👍", count: 1, reacted_by_me: true },
      { emoji: "🚀", count: 2, reacted_by_me: false },
    ];

    // Rápido -> libre: se retira 👍 y se suma 🚀 como propia.
    expect(toggleReactionOptimistically(withQuick, "🚀")).toEqual([
      { emoji: "🚀", count: 3, reacted_by_me: true },
    ]);

    // Libre -> rápido: se retira 🚀 y queda 👍 primero por ser rápido.
    const withFree = [
      { emoji: "🚀", count: 3, reacted_by_me: true },
    ];
    expect(toggleReactionOptimistically(withFree, "👍")).toEqual([
      { emoji: "👍", count: 1, reacted_by_me: true },
      { emoji: "🚀", count: 2, reacted_by_me: false },
    ]);

    // Repetir el mismo emoji quita la reacción propia.
    expect(toggleReactionOptimistically(withFree, "🚀")).toEqual([
      { emoji: "🚀", count: 2, reacted_by_me: false },
    ]);
  });

  it("reemplaza la reacción propia al elegir otro emoji rápido y la quita al repetir", () => {
    const initial = [
      { emoji: "👍", count: 2, reacted_by_me: true },
      { emoji: "❤️", count: 1, reacted_by_me: false },
    ];

    expect(toggleReactionOptimistically(initial, "❤️")).toEqual([
      { emoji: "👍", count: 1, reacted_by_me: false },
      { emoji: "❤️", count: 2, reacted_by_me: true },
    ]);
    expect(toggleReactionOptimistically(initial, "👍")).toEqual([
      { emoji: "👍", count: 1, reacted_by_me: false },
      { emoji: "❤️", count: 1, reacted_by_me: false },
    ]);
  });

  it("ignora un emoji inválido sin mutar las reacciones", () => {
    const initial = [{ emoji: "👍", count: 2, reacted_by_me: true }];
    expect(toggleReactionOptimistically(initial, "texto")).toEqual(initial);
  });

  it("aplica el evento de otro usuario conservando mi estado y ajusta el propio cuando corresponde", () => {
    const previous = [
      { emoji: "👍", count: 2, reacted_by_me: true },
    ];
    const event = {
      user_id: 8,
      emoji: "❤️",
      reactions: [{ emoji: "👍", count: 2 }, { emoji: "❤️", count: 1 }],
    };

    expect(applyReactionEvent(previous, event, 1)).toEqual([
      { emoji: "👍", count: 2, reacted_by_me: true },
      { emoji: "❤️", count: 1, reacted_by_me: false },
    ]);

    expect(applyReactionEvent(previous, { ...event, user_id: 1 }, 1)).toEqual([
      { emoji: "👍", count: 2, reacted_by_me: false },
      { emoji: "❤️", count: 1, reacted_by_me: true },
    ]);

    expect(applyReactionEvent(previous, {
      user_id: 1,
      emoji: null,
      reactions: [{ emoji: "👍", count: 2 }],
    }, 1)).toEqual([
      { emoji: "👍", count: 2, reacted_by_me: false },
    ]);
  });

  it("aplica eventos con emoji libre y mantiene el orden estable", () => {
    const previous = [{ emoji: "🚀", count: 2, reacted_by_me: true }];
    const event = {
      user_id: 1,
      emoji: "🍕",
      reactions: [{ emoji: "🚀", count: 2 }, { emoji: "🍕", count: 1 }],
    };

    expect(applyReactionEvent(previous, event, 1)).toEqual([
      { emoji: "🚀", count: 2, reacted_by_me: false },
      { emoji: "🍕", count: 1, reacted_by_me: true },
    ]);
  });

  it("resuelve banderas soportadas a su SVG local y deja el resto como texto", () => {
    expect(flagEmojiCode("🇪🇸")).toBe("es");
    expect(getFlagImage("🇪🇸")).toEqual({ code: "es", src: "/flags/es.svg", label: "Bandera de España" });
    expect(getFlagImage("🇲🇽")).toEqual({ code: "mx", src: "/flags/mx.svg", label: "Bandera de México" });
    // Bandera no incluida en el catálogo local: se mantiene como emoji.
    expect(getFlagImage("🇵🇱")).toBeNull();
    expect(getFlagImage("😀")).toBeNull();
    expect(getFlagImage("👨‍👩‍👧‍👦")).toBeNull();
  });
});
