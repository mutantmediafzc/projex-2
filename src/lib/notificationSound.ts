/**
 * Notification sounds, picked in Settings and saved on this browser. Every sound is made in the browser
 * (Web Audio), so there are no sound files to load.
 */
export type SoundId = "bell" | "chime" | "pop" | "ping" | "marimba" | "soft" | "off";
export type SoundPrefs = { notifications: SoundId; chat: SoundId };

type Note = { freq: number; at: number; length: number; wave?: OscillatorType; peak?: number };

export const SOUND_OPTIONS: { id: SoundId; label: string; notes: Note[] }[] = [
  { id: "bell", label: "Bell", notes: [{ freq: 1318.5, at: 0, length: 0.5 }, { freq: 1760, at: 0.12, length: 0.7 }] },
  { id: "chime", label: "Chime", notes: [{ freq: 880, at: 0, length: 0.35 }, { freq: 1318.5, at: 0.12, length: 0.35 }] },
  { id: "pop", label: "Pop", notes: [{ freq: 660, at: 0, length: 0.09, wave: "triangle", peak: 0.25 }, { freq: 990, at: 0.05, length: 0.12, wave: "triangle", peak: 0.2 }] },
  { id: "ping", label: "Ping", notes: [{ freq: 1568, at: 0, length: 0.3 }] },
  { id: "marimba", label: "Marimba", notes: [{ freq: 784, at: 0, length: 0.3, wave: "triangle" }, { freq: 1046.5, at: 0.1, length: 0.3, wave: "triangle" }, { freq: 1318.5, at: 0.2, length: 0.45, wave: "triangle" }] },
  { id: "soft", label: "Soft", notes: [{ freq: 523.25, at: 0, length: 0.6, peak: 0.1 }, { freq: 659.25, at: 0.15, length: 0.7, peak: 0.1 }] },
  { id: "off", label: "Off", notes: [] },
];

export const SOUND_PREFS_KEY = "cream-sounds";
export const SOUND_PREFS_EVENT = "cream-sounds-change";
const DEFAULTS: SoundPrefs = { notifications: "bell", chat: "chime" };
const isSound = (v: unknown): v is SoundId => SOUND_OPTIONS.some((o) => o.id === v);

export function parseSoundPrefs(raw: string | null): SoundPrefs {
  try {
    const value = raw ? (JSON.parse(raw) as Partial<SoundPrefs>) : {};
    return {
      notifications: isSound(value.notifications) ? value.notifications : DEFAULTS.notifications,
      chat: isSound(value.chat) ? value.chat : DEFAULTS.chat,
    };
  } catch {
    return DEFAULTS;
  }
}

export function readSoundPrefsRaw(): string | null {
  try {
    return localStorage.getItem(SOUND_PREFS_KEY);
  } catch {
    return null;
  }
}

export function readSoundPrefs(): SoundPrefs {
  return parseSoundPrefs(typeof window === "undefined" ? null : readSoundPrefsRaw());
}

export function saveSoundPrefs(prefs: SoundPrefs) {
  try {
    localStorage.setItem(SOUND_PREFS_KEY, JSON.stringify(prefs));
    window.dispatchEvent(new Event(SOUND_PREFS_EVENT));
  } catch {
    /* storage unavailable */
  }
}

export function subscribeSoundPrefs(onChange: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key === SOUND_PREFS_KEY) onChange();
  };
  window.addEventListener(SOUND_PREFS_EVENT, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(SOUND_PREFS_EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}

/** Plays a sound on an unlocked audio context. Sound is a nice-to-have, so audio errors are ignored. */
export function playSound(context: AudioContext | null, id: SoundId) {
  const sound = SOUND_OPTIONS.find((o) => o.id === id);
  if (!context || !sound || !sound.notes.length) return;
  try {
    if (context.state === "suspended") void context.resume();
    const start = context.currentTime + 0.01;
    sound.notes.forEach(({ freq, at, length, wave = "sine", peak = 0.18 }) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = wave;
      oscillator.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, start + at);
      gain.gain.exponentialRampToValueAtTime(peak, start + at + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + at + length);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(start + at);
      oscillator.stop(start + at + length + 0.05);
    });
  } catch {
    /* ignore */
  }
}

let previewContext: AudioContext | null = null;

/** For the Settings preview buttons (a click, so the browser allows sound). */
export function previewSound(id: SoundId) {
  if (typeof window === "undefined") return;
  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return;
  previewContext ??= new Ctor();
  playSound(previewContext, id);
}
