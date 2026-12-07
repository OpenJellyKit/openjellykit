import { reducePeaks, waveformPeaks, type Peaks } from '@/engines/audio-analysis';
import {
  dbToGain,
  downmixToStereo,
  durationOf,
  fade,
  formatTimecode,
  frameCount,
  parseTimecode,
  peak,
  trim,
  type AudioData,
  type AudioOp,
} from '@/engines/audio-buffer';
import { ToolError } from '@/lib/errors';
import { baseName } from '@/lib/files';
import { clamp } from '@/lib/format';
import { code } from '@/lib/strings';
import { mp3Bitrate, mp3SampleRate } from '@/lib/vendor/mp3-format';
import type { Options } from './options';
import { s } from './strings';

/** The part of the track that becomes the ringtone, in seconds from its start. */
export type Selection = { start: number; end: number };

/** The shortest ringtone the handles allow, in seconds. */
export const MIN_LENGTH = 0.5;
/** Many phones play no more of a ringtone than this, so a longer one gets a note. */
export const PHONE_SECONDS = 40;
/** The length a new track's selection starts at. */
export const START_LENGTH = 30;
/** The lengths offered as one-tap choices, in seconds. */
export const LENGTH_CHOICES = [15, 30, 40] as const;
/** The loudest peak of a normalized ringtone, in dBFS: just under full scale. */
export const PEAK_DB = -1;
/** How far one arrow key moves a handle, alone and with Shift, in seconds. */
export const NUDGE = 0.1;
export const BIG_NUDGE = 1;
/** How far Page Up and Page Down move a handle, in seconds. */
export const PAGE_NUDGE = 5;
/** Fades are drawn with the curve that sounds even: a quarter sine. */
export const FADE_CURVE = 'equal-power' as const;
/** Points per second of the preview's volume curve. */
const ENVELOPE_RATE = 100;

/** Times are kept to the millisecond, so that what is shown is what is cut. */
function tidy(seconds: number): number {
  return Math.round(seconds * 1000) / 1000;
}

/** The shortest selection a track of this length can hold: a very short track is taken whole. */
function shortest(duration: number): number {
  return Math.min(MIN_LENGTH, duration);
}

/** The selection a newly opened track starts with: its first 30 seconds, or all of a shorter one. */
export function startingSelection(duration: number): Selection {
  return { start: 0, end: tidy(Math.min(duration, START_LENGTH)) };
}

/** Holds a selection inside the track, in order, and at least the shortest length long. */
export function clampSelection(selection: Selection, duration: number): Selection {
  const least = shortest(duration);
  const start = clamp(finite(selection.start, 0), 0, Math.max(0, duration - least));
  const end = clamp(finite(selection.end, duration), start + least, duration);
  return { start: tidy(start), end: tidy(end) };
}

function finite(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

/** Moves the start. It stops short of the end, which stays where it is. */
export function moveStart(selection: Selection, start: number, duration: number): Selection {
  const limit = selection.end - shortest(duration);
  return {
    start: tidy(clamp(finite(start, selection.start), 0, Math.max(0, limit))),
    end: selection.end,
  };
}

/** Moves the end. It stops short of the start, which stays where it is. */
export function moveEnd(selection: Selection, end: number, duration: number): Selection {
  const limit = selection.start + shortest(duration);
  return {
    start: selection.start,
    end: tidy(clamp(finite(end, selection.end), Math.min(limit, duration), duration)),
  };
}

/** Slides the whole selection along the track, keeping its length. */
export function slideSelection(selection: Selection, start: number, duration: number): Selection {
  const length = selection.end - selection.start;
  const from = clamp(finite(start, selection.start), 0, Math.max(0, duration - length));
  return { start: tidy(from), end: tidy(from + length) };
}

/**
 * Sets the length from where the selection starts: the end handle moves, the
 * start stays. A length that runs past the end of the track stops there.
 */
export function withLength(selection: Selection, seconds: number, duration: number): Selection {
  return moveEnd(selection, selection.start + seconds, duration);
}

export function lengthOf(selection: Selection): number {
  return tidy(selection.end - selection.start);
}

/** The one-tap length that matches the selection, if any. */
export function matchingLength(selection: Selection): number | null {
  const length = lengthOf(selection);
  return LENGTH_CHOICES.find((choice) => Math.abs(choice - length) < 0.0005) ?? null;
}

/** Where a key moves a handle to, or null for a key that does not move one. */
export function nudged(
  value: number,
  key: string,
  shift: boolean,
  range: { min: number; max: number },
): number | null {
  const step = shift ? BIG_NUDGE : NUDGE;
  switch (key) {
    case 'ArrowLeft':
    case 'ArrowDown':
      return value - step;
    case 'ArrowRight':
    case 'ArrowUp':
      return value + step;
    case 'PageDown':
      return value - PAGE_NUDGE;
    case 'PageUp':
      return value + PAGE_NUDGE;
    case 'Home':
      return range.min;
    case 'End':
      return range.max;
    default:
      return null;
  }
}

/**
 * A time a pointer has dragged to, on the grid the readouts show: tenths of a
 * second, or hundredths on a track too short for tenths to be fine enough.
 */
export function dragTime(seconds: number, duration: number): number {
  const grid = duration >= 10 ? 10 : 100;
  return Math.round(finite(seconds, 0) * grid) / grid;
}

/** "0:07.5", "1:02.0", "1:02:03.4": a time to the tenth of a second, always with its tenth. */
export function clockText(totalSeconds: number): string {
  const tenths = Math.round(Math.max(0, finite(totalSeconds, 0)) * 10);
  const hours = Math.floor(tenths / 36_000);
  const minutes = Math.floor((tenths % 36_000) / 600);
  const seconds = Math.floor((tenths % 600) / 10);
  const pad = (value: number) => String(value).padStart(2, '0');
  const tail = code`${pad(seconds)}.${tenths % 10}`;
  return hours > 0 ? code`${hours}:${pad(minutes)}:${tail}` : code`${minutes}:${tail}`;
}

/**
 * A time as a field shows it: to the tenth where that is all of it ("0:12.5"),
 * and in full where it was typed finer ("0:12.34"), so reading it back gives
 * the same time.
 */
export function fieldTime(seconds: number): string {
  const tenths = seconds * 10;
  return Math.abs(tenths - Math.round(tenths)) < 1e-6
    ? clockText(seconds)
    : formatTimecode(seconds);
}

/** "12.5 s", "1 min 5 s": a length in words, to the tenth of a second. */
export function lengthText(totalSeconds: number): string {
  const tenths = Math.round(Math.max(0, finite(totalSeconds, 0)) * 10);
  const minutes = Math.floor(tenths / 600);
  const seconds = (tenths % 600) / 10;
  const shown = Number.isInteger(seconds) ? String(seconds) : seconds.toFixed(1);
  return minutes > 0 ? s.minutesSeconds(minutes, shown) : s.secondsOnly(shown);
}

/**
 * Reads a typed time ("12.5", "0:12.5", "1:02:03") as seconds. An empty field
 * and anything unreadable throw a ToolError that says how to write a time.
 */
export function readTime(text: string): number {
  const seconds = parseTimecode(text);
  if (seconds === null) throw new ToolError(s.timeNeeded, { detail: s.timeFormats });
  return seconds;
}

/** What to say about a typed start that cannot be used, or null when it can. */
export function startProblem(start: number, selection: Selection, duration: number): string | null {
  if (start >= duration) return s.startPastEnd(clockText(duration));
  if (start > selection.end - shortest(duration)) return s.startAfterEnd;
  return null;
}

/** What to say about a typed end that cannot be used, or null when it can. */
export function endProblem(end: number, selection: Selection, duration: number): string | null {
  if (end > duration + 0.0005) return s.endPastEnd(clockText(duration));
  if (end < selection.start + shortest(duration)) return s.endBeforeStart;
  return null;
}

/** A gentle word about a selection longer than many phones will play, or null. */
export function lengthNote(selection: Selection): string | null {
  return lengthOf(selection) > PHONE_SECONDS + 0.0005 ? s.longNote(PHONE_SECONDS) : null;
}

/** The whole seconds a fade option stands for: 0 for anything that is not a positive number. */
function fadeSeconds(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

/**
 * The selection as a clip of its own: cut at the nearest sample, and with
 * more than two channels folded down to stereo, the most a ringtone (and an
 * MP3) holds. The track itself is left as it is.
 */
export function cutClip(audio: AudioData, selection: Selection): AudioData {
  const clip = trim(audio, selection.start, selection.end);
  if (frameCount(clip) === 0) throw new ToolError(s.emptySelection);
  return clip.channels.length > 2 ? downmixToStereo(clip) : clip;
}

/**
 * The gain that puts a clip's loudest peak on -1 dBFS, as a factor. A silent
 * clip has no peak to move, so it is left alone.
 */
export function normalizeGain(peakValue: number): number {
  return peakValue > 0 && Number.isFinite(peakValue) ? dbToGain(PEAK_DB) / peakValue : 1;
}

/** The loudest sample of the selection, as a gain factor, without copying it. */
export function selectionPeak(audio: AudioData, selection: Selection): number {
  const from = Math.max(0, Math.round(selection.start * audio.sampleRate));
  const to = Math.min(frameCount(audio), Math.round(selection.end * audio.sampleRate));
  return peak({
    sampleRate: audio.sampleRate,
    channels: audio.channels.map((channel) => channel.subarray(from, to)),
  });
}

/**
 * The finishing steps for a cut clip, in the order they are applied: the
 * volume first, then the fades, so a fade always ends in silence.
 */
export function finishingOps(
  options: Pick<Options, 'fadeIn' | 'fadeOut' | 'normalize'>,
): AudioOp[] {
  const ops: AudioOp[] = [];
  if (options.normalize) ops.push({ op: 'normalize', peakDb: PEAK_DB });
  const fadeIn = fadeSeconds(options.fadeIn);
  const fadeOut = fadeSeconds(options.fadeOut);
  if (fadeIn > 0 || fadeOut > 0) ops.push({ op: 'fade', fadeIn, fadeOut, curve: FADE_CURVE });
  return ops;
}

/**
 * The volume over the length of a clip that its fades give it, as evenly
 * spaced points from its first moment to its last: what the preview plays
 * through. It is made by the engine's own fade, so the preview and the saved
 * file rise and fall the same way, overlapping fades included. Null when
 * neither fade is set.
 */
export function fadeEnvelope(
  seconds: number,
  options: Pick<Options, 'fadeIn' | 'fadeOut'>,
): Float32Array | null {
  const fadeIn = fadeSeconds(options.fadeIn);
  const fadeOut = fadeSeconds(options.fadeOut);
  if ((fadeIn === 0 && fadeOut === 0) || !(seconds > 0)) return null;
  const points = Math.max(2, Math.round(seconds * ENVELOPE_RATE) + 1);
  const level = new Float32Array(points).fill(1);
  // One point per step of the clip, so the fades keep their share of it.
  const faded = fade(
    { sampleRate: (points - 1) / seconds, channels: [level] },
    { fadeIn, fadeOut, curve: FADE_CURVE },
  );
  return faded.channels[0] ?? null;
}

export type Format = Options['format'];

export const MIME: Record<Format, string> = { mp3: 'audio/mpeg', wav: 'audio/wav' };

/** "song.flac" -> "song-ringtone.mp3". A name with nothing before its extension becomes "ringtone". */
export function outputName(sourceName: string, format: Format): string {
  const base = baseName(sourceName).trim();
  return base ? code`${base}-ringtone.${format}` : code`ringtone.${format}`;
}

/**
 * The bitrate an MP3 of a track at this sample rate really gets, in kbps: the
 * one chosen where MP3 allows it, else the nearest it does (a recording at
 * 8 kHz holds 64 kbps at most).
 */
export function mp3Kbps(sampleRate: number, chosenKbps: number): number {
  return mp3Bitrate(mp3SampleRate(Math.round(sampleRate)), chosenKbps);
}

/** About how large the ringtone will be, in bytes, before it is made. */
export function estimateBytes(
  seconds: number,
  format: Format,
  facts: { bitrateKbps: number; sampleRate: number; channels: number },
): number {
  if (format === 'mp3') {
    return Math.round((seconds * mp3Kbps(facts.sampleRate, facts.bitrateKbps) * 1000) / 8);
  }
  return 44 + Math.round(seconds * facts.sampleRate) * Math.min(2, facts.channels) * 2;
}

/** Facts about an opened track, for the line under its waveform. */
export function describeTrack(audio: AudioData): string {
  const channels = audio.channels.length;
  const layout = channels === 1 ? s.mono : channels === 2 ? s.stereo : s.channelCount(channels);
  const kilohertz = audio.sampleRate / 1000;
  const rate = Number.isInteger(kilohertz) ? String(kilohertz) : kilohertz.toFixed(1);
  return s.trackFacts(lengthText(durationOf(audio)), layout, rate);
}

/** How many stretches of the track are summarised between pauses, so a long one never holds the page. */
const PEAK_PARTS = 24;

/**
 * The waveform of a track as `buckets` peaks, worked out a stretch at a time
 * with a pause between stretches (`pause` resolves when the page has had its
 * turn), so drawing a long track never freezes the page. Every channel is
 * averaged, as the waveform is one line.
 */
export async function trackPeaks(
  audio: AudioData,
  buckets: number,
  pause: () => Promise<void>,
  signal?: AbortSignal,
): Promise<Peaks> {
  const frames = frameCount(audio);
  const count = Math.max(1, Math.floor(buckets));
  const min = new Float32Array(count);
  const max = new Float32Array(count);
  const rms = new Float32Array(count);
  const parts = Math.min(PEAK_PARTS, count);
  for (let part = 0; part < parts; part += 1) {
    signal?.throwIfAborted();
    const firstBucket = Math.floor((part * count) / parts);
    const lastBucket = Math.floor(((part + 1) * count) / parts);
    const from = Math.floor((firstBucket * frames) / count);
    const to = Math.floor((lastBucket * frames) / count);
    const piece = waveformPeaks(
      audio.channels.map((channel) => channel.subarray(from, Math.max(from, to))),
      lastBucket - firstBucket,
    );
    min.set(piece.min, firstBucket);
    max.set(piece.max, firstBucket);
    rms.set(piece.rms, firstBucket);
    if (part < parts - 1) await pause();
  }
  return { min, max, rms };
}

/**
 * The waveform as one height per bar, 0 to 1, with the track's loudest moment
 * at 1 so a quiet recording still fills the stage.
 */
export function barLevels(peaks: Peaks, bars: number): Float32Array {
  const reduced = reducePeaks(peaks, bars);
  const levels = new Float32Array(reduced.max.length);
  let top = 0;
  for (let index = 0; index < levels.length; index += 1) {
    const level = Math.max(Math.abs(reduced.min[index] ?? 0), Math.abs(reduced.max[index] ?? 0));
    levels[index] = Number.isFinite(level) ? level : 0;
    top = Math.max(top, levels[index] ?? 0);
  }
  if (top > 0) {
    for (let index = 0; index < levels.length; index += 1) {
      levels[index] = (levels[index] ?? 0) / top;
    }
  }
  return levels;
}

/** The volume a fade envelope gives at a point of the clip, `fraction` of the way through it. */
export function envelopeAt(envelope: Float32Array | null, fraction: number): number {
  if (!envelope || envelope.length === 0) return 1;
  const index = Math.round(clamp(fraction, 0, 1) * (envelope.length - 1));
  return envelope[index] ?? 1;
}

const TICK_STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600];

/** Round times to label along the track: at most `most` of them, evenly spaced from zero. */
export function rulerTicks(duration: number, most: number): number[] {
  if (!(duration > 0) || most < 1) return [];
  const step =
    TICK_STEPS.find((candidate) => Math.floor(duration / candidate) + 1 <= most) ??
    Math.ceil(duration / most / 3600) * 3600;
  const ticks: number[] = [];
  for (let time = 0; time <= duration + 0.0005; time += step) ticks.push(time);
  return ticks;
}
