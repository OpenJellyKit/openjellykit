import { noteOf, type Pitch } from '@/engines/audio-analysis';
import { formatFixed } from '@/lib/format';
import { code } from '@/lib/strings';
import type { TuningId } from './options';
import { s } from './strings';

/** A reading within this many cents of the target counts as in tune. */
export const IN_TUNE_CENTS = 3;
/** The needle's travel each side of the target, in cents. */
export const METER_CENTS = 50;
/** How long the last reading stays on screen after the sound fades. */
export const HOLD_MS = 1500;
/** After this long without a fresh reading, the display says it is holding. */
export const STALE_MS = 200;
/** A reading this far from the one shown is a different note (or a stray octave), not a peg turn. */
export const JUMP_CENTS = 50;
/** How many agreeing readings a different note needs before it is shown. */
export const CONFIRM_READINGS = 3;
/** Readings older than this cannot confirm a different note. */
export const CONFIRM_WINDOW_MS = 300;
/** Time constant of the smoothing that steadies the needle while it follows the peg. */
export const SMOOTHING_MS = 90;
/** Readings less periodic than this are ignored: a pluck's attack, a voice, a noise. */
export const MIN_CONFIDENCE = 0.8;

const SHARP_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const FLAT_NAMES = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];

type Tuning = {
  /** MIDI note numbers of the open strings, lowest-pitched first. */
  midi: readonly number[];
  /** Name the notes with flats (E♭), as players of that tuning do. */
  flats?: boolean;
};

export const TUNINGS: Record<Exclude<TuningId, 'chromatic'>, Tuning> = {
  'guitar-standard': { midi: [40, 45, 50, 55, 59, 64] },
  'guitar-half-down': { midi: [39, 44, 49, 54, 58, 63], flats: true },
  'guitar-drop-d': { midi: [38, 45, 50, 55, 59, 64] },
  'guitar-dadgad': { midi: [38, 45, 50, 55, 57, 62] },
  'guitar-open-g': { midi: [38, 43, 50, 55, 59, 62] },
  'bass-standard': { midi: [28, 33, 38, 43] },
  'bass-drop-d': { midi: [26, 33, 38, 43] },
  // Re-entrant: the G is above middle C, so the strings do not rise in order.
  'ukulele-standard': { midi: [67, 60, 64, 69] },
  'ukulele-low-g': { midi: [55, 60, 64, 69] },
};

/** "E2", "C♯4", "B♭3": a MIDI note in scientific pitch notation. */
export function noteLabel(midi: number, flats = false): string {
  const names = flats ? FLAT_NAMES : SHARP_NAMES;
  const name = names[((midi % 12) + 12) % 12] ?? 'C';
  return `${name}${Math.floor(midi / 12) - 1}`;
}

/** Equal-tempered frequency of a MIDI note for a given A4. */
export function frequencyOf(midi: number, a4 = 440): number {
  return a4 * 2 ** ((midi - 69) / 12);
}

/** Cents from `target` to `frequency`: positive is sharp. */
export function centsFrom(frequency: number, target: number): number {
  return 1200 * Math.log2(frequency / target);
}

export type TuningString = { number: number; label: string; frequency: number };

/**
 * The strings of a tuning as a player numbers them: string 1 is the
 * highest-pitched course on a guitar or bass, the A on a ukulele.
 */
export function tuningStrings(tuning: TuningId, a4: number): TuningString[] {
  if (tuning === 'chromatic') return [];
  const { midi, flats } = TUNINGS[tuning];
  return midi.map((note, index) => ({
    number: midi.length - index,
    label: noteLabel(note, flats),
    frequency: frequencyOf(note, a4),
  }));
}

export type Verdict = 'in-tune' | 'flat' | 'sharp';

export type Reading = {
  frequency: number;
  /** The nearest note of the chromatic scale to what was heard. */
  note: string;
  /** Offset from the target, in whole cents. */
  cents: number;
  target: { label: string; frequency: number };
  /** Index into tuningStrings() of the string nearest the sound; null in chromatic mode. */
  stringIndex: number | null;
  verdict: Verdict;
};

export function verdictOf(cents: number): Verdict {
  if (Math.abs(cents) <= IN_TUNE_CENTS) return 'in-tune';
  return cents < 0 ? 'flat' : 'sharp';
}

/** What a frequency means against a tuning: the note, the target and how far off it is. */
export function readPitch(frequency: number, tuning: TuningId, a4: number): Reading | null {
  const nearest = noteOf(frequency, a4);
  if (!nearest) return null;
  const flats = tuning !== 'chromatic' && TUNINGS[tuning].flats === true;
  const note = noteLabel(nearest.midi, flats);
  let target = { label: note, frequency: frequencyOf(nearest.midi, a4) };
  let stringIndex: number | null = null;
  let closest = Infinity;
  for (const [index, string] of tuningStrings(tuning, a4).entries()) {
    const distance = Math.abs(centsFrom(frequency, string.frequency));
    if (distance < closest) {
      closest = distance;
      stringIndex = index;
      target = { label: string.label, frequency: string.frequency };
    }
  }
  // Rounded first, so that the verdict always agrees with the number shown.
  const cents = Math.round(centsFrom(frequency, target.frequency)) || 0;
  return { frequency, note, cents, target, stringIndex, verdict: verdictOf(cents) };
}

/** "Flat by 12 cents: tune up", in words, never by colour alone. */
export function verdictText(reading: Pick<Reading, 'cents' | 'verdict'>): string {
  if (reading.verdict === 'in-tune') return s.inTune;
  return reading.verdict === 'flat' ? s.flat(-reading.cents) : s.sharp(reading.cents);
}

/** "82.41" below 100 Hz, "329.6" above: about a cent of resolution either way. */
export function hertzText(frequency: number): string {
  return formatFixed(frequency, frequency < 100 ? 2 : 1);
}

/** "+5", "−12", "0": the sign always shown, with a true minus sign. */
export function signedCents(cents: number): string {
  if (cents > 0) return code`+${cents}`;
  if (cents < 0) return code`−${-cents}`;
  return code`0`;
}

/** Where the needle sits on a meter from 0 (50 cents flat) to 1 (50 cents sharp). */
export function needlePosition(cents: number): number {
  const clamped = Math.max(-METER_CENTS, Math.min(METER_CENTS, cents));
  return (clamped + METER_CENTS) / (2 * METER_CENTS);
}

export type Steady = { frequency: number; holding: boolean };

const toCents = (frequency: number) => 1200 * Math.log2(frequency / 440);
const fromCents = (cents: number) => 440 * 2 ** (cents / 1200);

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? (sorted[middle] ?? 0)
    : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

/**
 * Steadies a stream of raw pitch readings for display. Close readings are
 * smoothed, so the needle does not flicker but still follows a peg as it
 * turns; a reading far from the one shown (a new string, or one stray octave)
 * is shown only once several in a row agree; the last reading is held a
 * moment after the sound fades, then cleared. Time is passed in, in
 * milliseconds, so this is pure and testable.
 */
export class PitchSteadier {
  private shown: number | null = null;
  private lastHeard = -Infinity;
  private lastUpdate = -Infinity;
  private candidates: { cents: number; at: number }[] = [];

  push(pitch: Pitch | null, now: number): Steady | null {
    if (pitch && pitch.confidence >= MIN_CONFIDENCE && pitch.frequency > 0) {
      this.take(toCents(pitch.frequency), now);
    }
    if (this.shown === null) return null;
    if (now - this.lastHeard > HOLD_MS) {
      this.reset();
      return null;
    }
    return { frequency: fromCents(this.shown), holding: now - this.lastHeard > STALE_MS };
  }

  reset(): void {
    this.shown = null;
    this.lastHeard = -Infinity;
    this.lastUpdate = -Infinity;
    this.candidates = [];
  }

  private take(cents: number, now: number) {
    if (this.shown !== null && Math.abs(cents - this.shown) <= JUMP_CENTS) {
      const elapsed = Math.max(0, now - this.lastUpdate);
      const weight = 1 - Math.exp(-elapsed / SMOOTHING_MS);
      this.shown += (cents - this.shown) * weight;
      this.lastHeard = now;
      this.lastUpdate = now;
      this.candidates = [];
      return;
    }
    this.candidates = this.candidates.filter(
      (candidate) =>
        now - candidate.at <= CONFIRM_WINDOW_MS && Math.abs(candidate.cents - cents) <= JUMP_CENTS,
    );
    this.candidates.push({ cents, at: now });
    if (this.candidates.length >= CONFIRM_READINGS) {
      this.shown = median(this.candidates.map((candidate) => candidate.cents));
      this.lastHeard = now;
      this.lastUpdate = now;
      this.candidates = [];
    }
  }
}
