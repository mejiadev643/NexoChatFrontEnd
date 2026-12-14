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
      context = new Constructor();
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
  master.gain.setValueAtTime(0.0001, now);
  master.gain.exponentialRampToValueAtTime(0.18, now + 0.02);
  master.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);
  master.connect(active.destination);

  [
    { frequency: 880, start: 0, duration: 0.14 },
    { frequency: 1174.66, start: 0.12, duration: 0.2 },
  ].forEach(({ frequency, start, duration }) => {
    const oscillator = active.createOscillator();
    const gain = active.createGain();
    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(frequency, now + start);
    gain.gain.setValueAtTime(0.0001, now + start);
    gain.gain.exponentialRampToValueAtTime(1, now + start + 0.01);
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

    // Si el contexto sigue suspendido (autoplay), esperamos a reanudarlo antes
    // de programar las notas; así el primer aviso también suena.
    if (context.state === "suspended") {
      void context.resume().then(() => {
        if (context && context.state === "running") scheduleTone(context);
      }).catch(() => undefined);
      return;
    }

    scheduleTone(context);
  } catch {
    // Nunca debe romper la mensajería por un fallo de audio.
  }
}
