import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// El módulo guarda un único AudioContext; se recarga por prueba para aislar el estado.
type SoundLib = typeof import("./notification-sound");
let lib: SoundLib;

interface GainNodeMock {
  isMaster: boolean;
  peaks: number[];
  times: number[];
}

function makeAudioContextMock() {
  const started: number[] = [];
  const stopped: number[] = [];
  const notes: Array<{ frequency: number; start: number; stop: number }> = [];
  const gainNodes: GainNodeMock[] = [];

  const context = {
    state: "running" as AudioContextState,
    currentTime: 0,
    destination: { kind: "destination" },
    resume: vi.fn().mockResolvedValue(undefined),
    createGain: () => {
      const node: GainNodeMock = { isMaster: false, peaks: [], times: [] };
      gainNodes.push(node);
      return {
        gain: {
          setValueAtTime: vi.fn(),
          exponentialRampToValueAtTime: vi.fn((value: number, time: number) => {
            node.peaks.push(value);
            node.times.push(time);
          }),
        },
        connect: vi.fn((target: unknown) => {
          if (target === context.destination) node.isMaster = true;
        }),
      };
    },
    createOscillator: () => {
      let frequency = 0;
      let startAt = 0;
      return {
        type: "sine",
        frequency: {
          setValueAtTime: vi.fn((value: number) => { frequency = value; }),
        },
        connect: vi.fn(),
        start: vi.fn((when: number) => {
          startAt = when;
          started.push(when);
        }),
        stop: vi.fn((when: number) => {
          stopped.push(when);
          notes.push({ frequency, start: startAt, stop: when });
        }),
      };
    },
    started,
    stopped,
    notes,
    gainNodes,
    reset() {
      started.length = 0;
      stopped.length = 0;
      notes.length = 0;
      gainNodes.length = 0;
      context.resume.mockClear();
    },
    masterPeak(): number {
      const master = gainNodes.find((node) => node.isMaster);
      return master ? Math.max(...master.peaks) : 0;
    },
    masterEnd(): number {
      const master = gainNodes.find((node) => node.isMaster);
      return master && master.times.length > 0 ? Math.max(...master.times) : 0;
    },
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

  it("mantiene el tono normal en dos notas cortas con ganancia 0.75", () => {
    lib.playNotificationSound();

    expect(context.started).toHaveLength(2);
    expect(Math.max(...context.stopped)).toBeCloseTo(0.41, 2);
    expect(context.masterPeak()).toBe(0.75);
    expect(context.masterEnd()).toBeCloseTo(0.42, 2);
  });

  it("reproduce la mención con al menos cuatro notas, ~1,2 s y mayor ganancia pico", () => {
    lib.playNotificationSound();
    const normalPeak = context.masterPeak();
    const normalDuration = Math.max(...context.stopped);
    context.reset();

    lib.playMentionSound();

    expect(context.started.length).toBeGreaterThanOrEqual(4);
    const duration = Math.max(...context.stopped);
    expect(duration).toBeGreaterThanOrEqual(0.9);
    expect(duration).toBeLessThanOrEqual(3);
    expect(duration).toBeCloseTo(1.22, 1);
    expect(context.masterPeak()).toBeGreaterThan(0.75);
    expect(context.masterPeak()).toBeGreaterThan(normalPeak);
    expect(context.masterEnd()).toBeLessThanOrEqual(3);
    expect(normalDuration).toBeLessThan(duration);
  });

  it("respeta el silencio persistido en ambos tonos", () => {
    lib.setNotificationSoundEnabled(false);
    expect(lib.isNotificationSoundEnabled()).toBe(false);
    lib.playNotificationSound();
    lib.playMentionSound();
    expect(context.started).toHaveLength(0);

    lib.setNotificationSoundEnabled(true);
    lib.playNotificationSound();
    expect(context.started).toHaveLength(2);

    context.reset();
    lib.playMentionSound();
    expect(context.started.length).toBeGreaterThanOrEqual(4);
  });

  it("reanuda un contexto suspendido al reproducir la mención", () => {
    context.state = "suspended";
    lib.playMentionSound();
    expect(context.resume).toHaveBeenCalled();
    expect(context.started.length).toBeGreaterThanOrEqual(4);
  });

  it("no rompe si el navegador no soporta Web Audio", () => {
    (window as unknown as { AudioContext?: unknown }).AudioContext = undefined;
    (window as unknown as { webkitAudioContext?: unknown }).webkitAudioContext = undefined;
    expect(() => lib.unlockAudio()).not.toThrow();
    expect(() => lib.playNotificationSound()).not.toThrow();
    expect(() => lib.playMentionSound()).not.toThrow();
  });

  it("no rompe si la creación o el uso del contexto de audio falla", () => {
    (window as unknown as { AudioContext: unknown }).AudioContext = vi.fn(() => {
      throw new Error("audio bloqueado");
    });
    expect(() => lib.playMentionSound()).not.toThrow();

    vi.resetModules();
    const brokenContext = {
      state: "running",
      currentTime: 0,
      destination: {},
      resume: vi.fn(),
      createGain: () => { throw new Error("sin nodos"); },
      createOscillator: () => { throw new Error("sin osciladores"); },
    };
    (window as unknown as { AudioContext: unknown }).AudioContext = vi.fn(() => brokenContext);
    return import("./notification-sound").then((reloaded) => {
      expect(() => reloaded.playMentionSound()).not.toThrow();
    });
  });
});
