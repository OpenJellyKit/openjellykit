import { ToolError } from '@/lib/errors';
import {
  MAX_BARS,
  MAX_BPM,
  MAX_TRACK_SECONDS,
  MIN_BPM,
  SIGNATURES,
  type SignatureKey,
} from './limits';
import { s } from './strings';

export type Signature = { beats: number; unit: number; label: string };

export function parseSignature(key: string): Signature {
  if (!Object.hasOwn(SIGNATURES, key)) throw new ToolError(s.badSignature);
  const [beats, unit] = key.split('-').map(Number);
  return { beats: beats ?? 4, unit: unit ?? 4, label: SIGNATURES[key as SignatureKey] };
}

export function checkBpm(bpm: number): void {
  if (!Number.isFinite(bpm) || bpm < MIN_BPM || bpm > MAX_BPM) {
    throw new ToolError(s.badBpm(MIN_BPM, MAX_BPM));
  }
}

/** Seconds between beats. */
export function beatSeconds(bpm: number): number {
  return 60 / bpm;
}

/**
 * Where the scheduler is. Beat times are worked out from an anchor by
 * multiplication, never by adding an interval again and again, so they do
 * not drift however long the metronome runs.
 */
export type Cursor = {
  /** Audio-clock time of beat `anchorIndex`. */
  anchorTime: number;
  anchorIndex: number;
  /** The next beat not yet scheduled. */
  nextIndex: number;
  /** The beat that counts as beat one of a bar. Moves when the signature changes. */
  barStart: number;
};

export type Click = { time: number; index: number; beatInBar: number; accent: boolean };

export function startCursor(time: number): Cursor {
  return { anchorTime: time, anchorIndex: 0, nextIndex: 0, barStart: 0 };
}

export function beatTime(cursor: Cursor, index: number, bpm: number): number {
  return cursor.anchorTime + (index - cursor.anchorIndex) * beatSeconds(bpm);
}

/** The clicks due before `until`, and the cursor after them. */
export function dueClicks(
  cursor: Cursor,
  bpm: number,
  beats: number,
  accent: boolean,
  until: number,
): { clicks: Click[]; cursor: Cursor } {
  const clicks: Click[] = [];
  let next = cursor.nextIndex;
  for (;;) {
    const time = beatTime(cursor, next, bpm);
    if (time >= until) break;
    const beatInBar = (((next - cursor.barStart) % beats) + beats) % beats;
    clicks.push({ time, index: next, beatInBar, accent: accent && beatInBar === 0 && beats > 1 });
    next++;
  }
  return { clicks, cursor: { ...cursor, nextIndex: next } };
}

/**
 * A tempo change takes effect from the next unscheduled beat: that beat keeps
 * the time the old tempo gave it, and the beats after it follow the new one.
 */
export function changeTempo(cursor: Cursor, oldBpm: number): Cursor {
  return {
    ...cursor,
    anchorTime: beatTime(cursor, cursor.nextIndex, oldBpm),
    anchorIndex: cursor.nextIndex,
  };
}

/** A new time signature starts a new bar on the next unscheduled beat. */
export function changeSignature(cursor: Cursor): Cursor {
  return { ...cursor, barStart: cursor.nextIndex };
}

/** Taps further apart than this start a new count. */
export const TAP_RESET_MS = 2000;
export const TAP_MEMORY = 8;

/**
 * Adds a tap (a time in milliseconds) and works out the tempo from the
 * average gap between the taps kept. Returns null for the tempo until there
 * are two taps; the result is rounded to a whole BPM and kept in range.
 */
export function tapTempo(
  taps: readonly number[],
  now: number,
): { taps: number[]; bpm: number | null } {
  const last = taps.at(-1);
  const kept =
    last === undefined || now - last > TAP_RESET_MS || now <= last
      ? [now]
      : [...taps, now].slice(-TAP_MEMORY);
  if (kept.length < 2) return { taps: kept, bpm: null };
  const span = (kept.at(-1) ?? now) - (kept[0] ?? now);
  const bpm = Math.round(60000 / (span / (kept.length - 1)));
  return { taps: kept, bpm: Math.min(MAX_BPM, Math.max(MIN_BPM, bpm)) };
}

/** Length of one click. */
export const CLICK_SECONDS = 0.04;

/**
 * One click: a short sine burst with a fast attack and an exponential decay.
 * The accented click is an octave higher and a little louder, so it is told
 * apart by pitch as well as by level.
 */
export function clickWave(sampleRate: number, accent: boolean): Float32Array {
  const length = Math.round(CLICK_SECONDS * sampleRate);
  const frequency = accent ? 2000 : 1000;
  const peak = accent ? 0.9 : 0.6;
  const attack = 0.001 * sampleRate;
  const decay = 0.008 * sampleRate;
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const envelope = Math.min(1, i / attack) * Math.exp(-i / decay);
    out[i] = peak * envelope * Math.sin((2 * Math.PI * frequency * i) / sampleRate);
  }
  return out;
}

export type TrackRequest = {
  bpm: number;
  signature: string;
  accent: boolean;
  bars: number;
  sampleRate: number;
  /** 0 to 100. */
  volume: number;
};

export function trackSeconds(bpm: number, beatsPerBar: number, bars: number): number {
  return bars * beatsPerBar * beatSeconds(bpm);
}

/** Checks a click-track request before anything is allocated. */
export function checkTrack(request: TrackRequest): Signature {
  checkBpm(request.bpm);
  const signature = parseSignature(request.signature);
  if (!Number.isInteger(request.bars) || request.bars < 1 || request.bars > MAX_BARS) {
    throw new ToolError(s.badBars(MAX_BARS));
  }
  if (request.sampleRate !== 44100 && request.sampleRate !== 48000) throw new ToolError(s.badRate);
  if (trackSeconds(request.bpm, signature.beats, request.bars) > MAX_TRACK_SECONDS) {
    throw new ToolError(s.tooLong(MAX_TRACK_SECONDS / 60));
  }
  return signature;
}

/**
 * A mono click track. Beat n starts at sample round(n × 60 × rate / bpm), so
 * the placement is exact to the sample however long the track is, and the
 * file is exactly the length of its bars, ready to loop.
 */
export function renderClickTrack(request: TrackRequest): Float32Array {
  const signature = checkTrack(request);
  const { bpm, accent, bars, sampleRate } = request;
  const gain = Math.min(100, Math.max(0, request.volume)) / 100;
  const total = bars * signature.beats;
  const length = Math.round((total * 60 * sampleRate) / bpm);
  const out = new Float32Array(length);
  const normal = clickWave(sampleRate, false);
  const strong = clickWave(sampleRate, true);
  for (let n = 0; n < total; n++) {
    const start = Math.round((n * 60 * sampleRate) / bpm);
    const wave = accent && signature.beats > 1 && n % signature.beats === 0 ? strong : normal;
    const end = Math.min(length, start + wave.length);
    for (let i = start; i < end; i++) out[i] = (wave[i - start] ?? 0) * gain;
  }
  return out;
}

/** `click-track-120bpm-4-4.wav` */
export function trackName(bpm: number, signature: string): string {
  return `click-track-${bpm}bpm-${signature}.wav`;
}
