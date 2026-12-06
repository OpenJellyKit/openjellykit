import { code } from '@/lib/strings';

/**
 * The piano's pure parts: pitch, the keyboard's layout, the computer-key
 * mapping, the sound of each timbre as plain numbers, and the rules for
 * held, sustained and stolen notes. Tool.tsx turns these into Web Audio.
 */

export type Timbre = 'piano' | 'electric' | 'organ' | 'synth';

/** Lowest and highest notes the keyboard can show (A0 to C8, the range of a grand piano). */
export const LOWEST_MIDI = 21;
export const HIGHEST_MIDI = 108;
/** The keyboard shows two octaves and the C above them. */
export const SHOWN_SEMITONES = 25;
/** Notes sounding at once; the oldest gives way beyond this. */
export const MAX_VOICES = 24;

/** Equal temperament: MIDI 69 is A4. */
export function noteFrequency(midi: number, a4 = 440): number {
  return a4 * 2 ** ((midi - 69) / 12);
}

const PITCH_CLASSES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'] as const;
const BLACK = [false, true, false, true, false, false, true, false, true, false, true, false];

/** Scientific pitch name: middle C (MIDI 60) is C4. */
export function noteName(midi: number): { pitch: string; octave: number } {
  const pitchClass = ((midi % 12) + 12) % 12;
  return { pitch: PITCH_CLASSES[pitchClass] ?? 'C', octave: Math.floor(midi / 12) - 1 };
}

export function isBlack(midi: number): boolean {
  return BLACK[((midi % 12) + 12) % 12] ?? false;
}

export type PianoKey = {
  midi: number;
  black: boolean;
  /** For a white key, its place among the white keys; for a black key, the white key to its left. */
  whiteIndex: number;
};

/** The keys from `low` for `count` semitones, with where each sits. */
export function keyboardLayout(low: number, count = SHOWN_SEMITONES): PianoKey[] {
  const keys: PianoKey[] = [];
  let white = -1;
  for (let midi = low; midi < low + count; midi += 1) {
    const black = isBlack(midi);
    if (!black) white += 1;
    keys.push({ midi, black, whiteIndex: Math.max(0, white) });
  }
  return keys;
}

/**
 * Physical key positions (KeyboardEvent.code, so the layout of the person's
 * keyboard does not matter) to semitones above the lowest C shown: the home
 * row plays white keys, the row above it black keys.
 */
export const KEY_OFFSETS: Readonly<Record<string, number>> = {
  KeyA: 0,
  KeyW: 1,
  KeyS: 2,
  KeyE: 3,
  KeyD: 4,
  KeyF: 5,
  KeyT: 6,
  KeyG: 7,
  KeyY: 8,
  KeyH: 9,
  KeyU: 10,
  KeyJ: 11,
  KeyK: 12,
  KeyO: 13,
  KeyL: 14,
  KeyP: 15,
  Semicolon: 16,
  Quote: 17,
};

/** What a QWERTY keyboard prints on each of those keys, for the labels on the piano. */
export const KEY_CAPS: Readonly<Record<string, string>> = {
  KeyA: 'A',
  KeyW: 'W',
  KeyS: 'S',
  KeyE: 'E',
  KeyD: 'D',
  KeyF: 'F',
  KeyT: 'T',
  KeyG: 'G',
  KeyY: 'Y',
  KeyH: 'H',
  KeyU: 'U',
  KeyJ: 'J',
  KeyK: 'K',
  KeyO: 'O',
  KeyL: 'L',
  KeyP: 'P',
  Semicolon: ';',
  Quote: "'",
};

export const OCTAVE_DOWN = code`KeyZ`;
export const OCTAVE_UP = code`KeyX`;

/** The note a computer key plays, or null for a key that plays nothing. */
export function midiForCode(code: string, lowest: number): number | null {
  const offset = KEY_OFFSETS[code];
  if (offset === undefined) return null;
  const midi = lowest + offset;
  return midi >= LOWEST_MIDI && midi <= HIGHEST_MIDI ? midi : null;
}

/** The computer key label for a note, if one plays it. */
export function capForMidi(midi: number, lowest: number): string | null {
  for (const [code, offset] of Object.entries(KEY_OFFSETS)) {
    if (lowest + offset === midi) return KEY_CAPS[code] ?? null;
  }
  return null;
}

/** The lowest C shown for a starting octave, kept so the whole keyboard fits A0 to C8. */
export function lowestC(octave: number): number {
  const midi = (Math.round(octave) + 1) * 12;
  return Math.min(HIGHEST_MIDI - (SHOWN_SEMITONES - 1), Math.max(12, midi));
}

export type Partial = {
  frequency: number;
  /** Peak level of this partial. The levels of a voice add up to VOICE_LEVEL. */
  gain: number;
  /** Time constant of the decay in seconds; null holds the level while the key is down. */
  decay: number | null;
};

export type Voice = { partials: Partial[]; attack: number; release: number };

/** Headroom: two dozen loud notes together still stay near full scale after the limiter. */
export const VOICE_LEVEL = 0.2;

type Recipe = {
  attack: number;
  release: number;
  partials: (f: number) => { ratio: number; gain: number; decay: number | null }[];
};

/** Low notes ring for longer than high ones, as strings and tines do. */
function ring(frequency: number, base: number): number {
  return Math.min(base * 3, Math.max(base / 6, base * Math.sqrt(261.63 / frequency)));
}

const RECIPES: Record<Timbre, Recipe> = {
  // A struck string: slightly stretched overtones, the higher ones dying faster.
  piano: {
    attack: 0.004,
    release: 0.18,
    partials: (f) =>
      Array.from({ length: 10 }, (_, index) => {
        const n = index + 1;
        return {
          ratio: n * Math.sqrt(1 + 0.0004 * n * n),
          gain: 1 / n ** 1.6,
          decay: ring(f, 2.4) / n ** 0.7,
        };
      }),
  },
  // A struck tine: a strong fundamental, a second partial and a short metallic bell.
  electric: {
    attack: 0.003,
    release: 0.25,
    partials: (f) => [
      { ratio: 1, gain: 1, decay: ring(f, 2.6) },
      { ratio: 2, gain: 0.35, decay: ring(f, 1.2) },
      { ratio: 3, gain: 0.1, decay: ring(f, 0.6) },
      { ratio: 14, gain: 0.12, decay: 0.08 },
    ],
  },
  // Pipes that sound as long as the key is down, at the sub-octave and four harmonics.
  organ: {
    attack: 0.012,
    release: 0.06,
    partials: () => [
      { ratio: 0.5, gain: 0.5, decay: null },
      { ratio: 1, gain: 1, decay: null },
      { ratio: 2, gain: 0.7, decay: null },
      { ratio: 3, gain: 0.35, decay: null },
      { ratio: 4, gain: 0.3, decay: null },
    ],
  },
  // A soft sawtooth: every harmonic at 1/n, slowly fading.
  synth: {
    attack: 0.02,
    release: 0.3,
    partials: () =>
      Array.from({ length: 16 }, (_, index) => ({
        ratio: index + 1,
        gain: 1 / (index + 1),
        decay: 6,
      })),
  },
};

/**
 * The partials of one note: frequencies under 90 % of Nyquist only (so
 * nothing folds back as a false tone), with the levels scaled to VOICE_LEVEL.
 */
export function voiceFor(timbre: Timbre, midi: number, sampleRate: number): Voice {
  const recipe = RECIPES[timbre];
  const fundamental = noteFrequency(midi);
  const ceiling = sampleRate * 0.45;
  const raw = recipe
    .partials(fundamental)
    .map((partial) => ({
      frequency: fundamental * partial.ratio,
      gain: partial.gain,
      decay: partial.decay,
    }))
    .filter((partial) => partial.frequency < ceiling && partial.frequency >= 16);
  const total = raw.reduce((sum, partial) => sum + partial.gain, 0);
  const partials = raw.map((partial) => ({
    ...partial,
    gain: total > 0 ? (partial.gain / total) * VOICE_LEVEL : 0,
  }));
  return { partials, attack: recipe.attack, release: recipe.release };
}

export type KeyboardState = {
  /** Notes whose key is held, by pointer or computer key. */
  down: readonly number[];
  /** Notes sounding, oldest first: held ones and those the pedal keeps. */
  sounding: readonly number[];
  pedal: boolean;
};

export type Change = { kind: 'start' | 'stop'; midi: number };

export const EMPTY_KEYBOARD: KeyboardState = { down: [], sounding: [], pedal: false };

/**
 * A key goes down. A note already sounding (under the pedal) is struck
 * again; past MAX_VOICES the oldest note not held is stopped first, or the
 * oldest of all.
 */
export function press(
  state: KeyboardState,
  midi: number,
): { state: KeyboardState; changes: Change[] } {
  const changes: Change[] = [];
  let sounding = [...state.sounding];
  if (sounding.includes(midi)) {
    changes.push({ kind: 'stop', midi });
    sounding = sounding.filter((note) => note !== midi);
  }
  while (sounding.length >= MAX_VOICES) {
    const victim = sounding.find((note) => !state.down.includes(note)) ?? sounding[0];
    if (victim === undefined) break;
    changes.push({ kind: 'stop', midi: victim });
    sounding = sounding.filter((note) => note !== victim);
  }
  changes.push({ kind: 'start', midi });
  sounding.push(midi);
  const down = state.down.includes(midi) ? [...state.down] : [...state.down, midi];
  return { state: { ...state, down, sounding }, changes };
}

/** A key comes up. Without the pedal its note stops. */
export function release(
  state: KeyboardState,
  midi: number,
): { state: KeyboardState; changes: Change[] } {
  if (!state.down.includes(midi)) return { state, changes: [] };
  const down = state.down.filter((note) => note !== midi);
  if (state.pedal || !state.sounding.includes(midi))
    return { state: { ...state, down }, changes: [] };
  return {
    state: { ...state, down, sounding: state.sounding.filter((note) => note !== midi) },
    changes: [{ kind: 'stop', midi }],
  };
}

/** The sustain pedal goes down or up. Up stops every note whose key is not held. */
export function pedal(
  state: KeyboardState,
  on: boolean,
): { state: KeyboardState; changes: Change[] } {
  if (on || !state.pedal) return { state: { ...state, pedal: on }, changes: [] };
  const stopped = state.sounding.filter((note) => !state.down.includes(note));
  return {
    state: {
      ...state,
      pedal: false,
      sounding: state.sounding.filter((note) => state.down.includes(note)),
    },
    changes: stopped.map((midi) => ({ kind: 'stop' as const, midi })),
  };
}

/** Everything up: keys, pedal and sound (focus lost, octave changed, page hidden). */
export function releaseAll(
  state: KeyboardState,
  keepPedal = state.pedal,
): { state: KeyboardState; changes: Change[] } {
  return {
    state: { down: [], sounding: [], pedal: keepPedal },
    changes: state.sounding.map((midi) => ({ kind: 'stop' as const, midi })),
  };
}
