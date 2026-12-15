// Aviso sonoro de mensajes nuevos generado con Web Audio, sin librerías ni
// descargas externas (la app es interna y debe funcionar sin Internet).
//
// Los navegadores bloquean audio hasta la primera interacción; `unlockAudio`
// se llama desde el primer clic/tecla del usuario.

const STORAGE_KEY = "nexochat:sound";

let context: AudioContext | null = null;

type AudioContextConstructor = typeof AudioContext;

function getAudioContextConstructor(): AudioContextConstructor | null {
  if (typeof window === "undefined") return null;
  return window.AudioContext
    ?? (window as unknown as { webkitAudioContext?: AudioContextConstructor }).webkitAudioContext
    ?? null;
}

export function isNotificationSoundEnabled(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== "off";
  } catch {
    return true;
  }
}

export function setNotificationSoundEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, enabled ? "on" : "off");
  } catch {
    // Sin almacenamiento disponible: el estado vive sólo en memoria.
  }
}

/** Debe invocarse tras un gesto del usuario para habilitar el audio. */
export function unlockAudio(): void {
  const Constructor = getAudioContextConstructor();
  if (!Constructor) return;
  if (!context || context.state === "closed") {
    try {
      // latencyHint interactivo reduce el retraso del primer aviso.
      context = new Constructor({ latencyHint: "interactive" });
    } catch {
      return;
    }
  }
  if (context.state === "suspended") {
    void context.resume().catch(() => undefined);
  }
}

function scheduleTone(active: AudioContext): void {
  const now = active.currentTime;
  const master = active.createGain();
  // Antes 0.18: sonaba muy bajo en altavoces de portátil.
  master.gain.setValueAtTime(0.0001, now);
  master.gain.exponentialRampToValueAtTime(0.75, now + 0.015);
  master.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
  master.connect(active.destination);

  [
    { frequency: 880, start: 0, duration: 0.18 },
    { frequency: 1174.66, start: 0.13, duration: 0.26 },
  ].forEach(({ frequency, start, duration }) => {
    const oscillator = active.createOscillator();
    const gain = active.createGain();
    // Onda triangular: más presencia que la senoidal a bajo volumen.
    oscillator.type = "triangle";
    oscillator.frequency.setValueAtTime(frequency, now + start);
    gain.gain.setValueAtTime(0.0001, now + start);
    gain.gain.exponentialRampToValueAtTime(1, now + start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + start + duration);
    oscillator.connect(gain);
    gain.connect(master);
    oscillator.start(now + start);
    oscillator.stop(now + start + duration + 0.02);
  });
}

/**
 * Reproduce un timbre corto de dos notas. Silencioso si no hay soporte,
 * el contexto está bloqueado o el usuario desactivó el sonido.
 */
export function playNotificationSound(): void {
  if (!isNotificationSoundEnabled()) return;
  const Constructor = getAudioContextConstructor();
  if (!Constructor) return;

  try {
    unlockAudio();
    if (!context) return;

    // Programamos ya y reanudamos después: si el navegador suspendió el
    // contexto, las notas suenan en cuanto se reanuda, sin esperar la promesa.
    scheduleTone(context);
    if (context.state === "suspended") void context.resume().catch(() => undefined);
  } catch {
    // Nunca debe romper la mensajería por un fallo de audio.
  }
}

// Tono de mención (spec 019): más largo y fuerte que el normal. Cuatro notas
// que terminan en ~1,22 s (nunca por encima del máximo obligatorio de 3 s) y
// ganancia maestra pico de 0.95 (> 0.75 del tono normal).
function scheduleMentionTone(active: AudioContext): void {
  const now = active.currentTime;
  const master = active.createGain();
  master.gain.setValueAtTime(0.0001, now);
  master.gain.exponentialRampToValueAtTime(0.95, now + 0.02);
  master.gain.exponentialRampToValueAtTime(0.0001, now + 1.2);
  master.connect(active.destination);

  [
    { frequency: 880, start: 0, duration: 0.22 },
    { frequency: 1108.73, start: 0.2, duration: 0.24 },
    { frequency: 1318.51, start: 0.44, duration: 0.28 },
    { frequency: 1760, start: 0.72, duration: 0.48 },
  ].forEach(({ frequency, start, duration }) => {
    const oscillator = active.createOscillator();
    const gain = active.createGain();
    oscillator.type = "triangle";
    oscillator.frequency.setValueAtTime(frequency, now + start);
    gain.gain.setValueAtTime(0.0001, now + start);
    gain.gain.exponentialRampToValueAtTime(1, now + start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + start + duration);
    oscillator.connect(gain);
    gain.connect(master);
    oscillator.start(now + start);
    oscillator.stop(now + start + duration + 0.02);
  });
}

/**
 * Reproduce el aviso largo y fuerte de menciones personales o `@todos`.
 * Respeta el silencio global y tolera la ausencia de Web Audio.
 */
export function playMentionSound(): void {
  if (!isNotificationSoundEnabled()) return;
  const Constructor = getAudioContextConstructor();
  if (!Constructor) return;

  try {
    unlockAudio();
    if (!context) return;

    scheduleMentionTone(context);
    if (context.state === "suspended") void context.resume().catch(() => undefined);
  } catch {
    // Nunca debe romper la mensajería por un fallo de audio.
  }
}
