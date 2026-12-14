import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// El módulo guarda un único AudioContext; se recarga por prueba para aislar el estado.
type SoundLib = typeof import("./notification-sound");
let lib: SoundLib;

function makeAudioContextMock() {
  const started: number[] = [];
  const context = {
    state: "running" as AudioContextState,
    currentTime: 0,
    destination: {},
    resume: vi.fn().mockResolvedValue(undefined),
    createGain: () => ({
      gain: {
        setValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn(),
      },
      connect: vi.fn(),
    }),
    createOscillator: () => ({
      type: "sine",
      frequency: { setValueAtTime: vi.fn() },
      connect: vi.fn(),
      start: vi.fn((when: number) => started.push(when)),
      stop: vi.fn(),
    }),
    started,
  };
  return context;
}

describe("sonido de notificación", () => {
  const originalAudio = window.AudioContext;
  let context = makeAudioContextMock();

  beforeEach(async () => {
    vi.resetModules();
    window.localStorage.clear();
    context = makeAudioContextMock();
    (window as unknown as { AudioContext: unknown }).AudioContext = vi.fn(() => context);
    lib = await import("./notification-sound");
  });

  afterEach(() => {
    (window as unknown as { AudioContext: unknown }).AudioContext = originalAudio;
    window.localStorage.clear();
  });

  it("reproduce dos notas cortas por defecto", () => {
    lib.playNotificationSound();
    expect(context.started).toHaveLength(2);
  });

  it("respeta el silencio persistido", () => {
    lib.setNotificationSoundEnabled(false);
    expect(lib.isNotificationSoundEnabled()).toBe(false);
    lib.playNotificationSound();
    expect(context.started).toHaveLength(0);

    lib.setNotificationSoundEnabled(true);
    lib.playNotificationSound();
    expect(context.started).toHaveLength(2);
  });

  it("no rompe si el navegador no soporta Web Audio", () => {
    (window as unknown as { AudioContext?: unknown }).AudioContext = undefined;
    expect(() => lib.unlockAudio()).not.toThrow();
    expect(() => lib.playNotificationSound()).not.toThrow();
  });
});
