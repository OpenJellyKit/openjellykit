/**
 * Pure arithmetic on sample tables: where samples are shown, which keyframe a cut starts from,
 * which samples a range needs, and the timing of the samples written out. No I/O.
 */
import type { SampleTable } from './types';

/** Times closer than this (seconds) are the same time: tables round, people type decimals. */
export const TIME_EPSILON = 1e-4;

/** Builds a table from plain arrays (tests, and readers that collect samples one by one). */
export function makeTable(input: {
  timescale: number;
  dts: ArrayLike<number>;
  cts: ArrayLike<number>;
  duration: ArrayLike<number>;
  sync: ArrayLike<boolean | number>;
  offset?: ArrayLike<number>;
  size?: ArrayLike<number>;
  mediaStart?: number;
  delay?: number;
  shown?: number | null;
}): SampleTable {
  const count = input.dts.length;
  const table: SampleTable = {
    timescale: input.timescale,
    count,
    dts: new Float64Array(count),
    cts: new Float64Array(count),
    duration: new Float64Array(count),
    offset: new Float64Array(count),
    size: new Uint32Array(count),
    sync: new Uint8Array(count),
    mediaStart: input.mediaStart ?? 0,
    delay: input.delay ?? 0,
    ...(input.shown != null ? { shown: input.shown } : {}),
  };
  for (let i = 0; i < count; i += 1) {
    table.dts[i] = input.dts[i] ?? 0;
    table.cts[i] = input.cts[i] ?? 0;
    table.duration[i] = input.duration[i] ?? 0;
    table.offset[i] = input.offset?.[i] ?? 0;
    table.size[i] = input.size?.[i] ?? 0;
    table.sync[i] = input.sync[i] ? 1 : 0;
  }
  return table;
}

/** When sample `i` is shown, in seconds of the presentation (edit list applied). */
export function presentationTime(table: SampleTable, i: number): number {
  return ((table.cts[i] ?? 0) - table.mediaStart) / table.timescale + table.delay;
}

/** When sample `i` is decoded, on the same clock as `presentationTime`. */
export function decodeTime(table: SampleTable, i: number): number {
  return ((table.dts[i] ?? 0) - table.mediaStart) / table.timescale + table.delay;
}

export function sampleDuration(table: SampleTable, i: number): number {
  return (table.duration[i] ?? 0) / table.timescale;
}

/** The end of the last sample shown, in seconds. */
export function tableEnd(table: SampleTable): number {
  let end = 0;
  for (let i = 0; i < table.count; i += 1) {
    end = Math.max(end, presentationTime(table, i) + sampleDuration(table, i));
  }
  return end;
}

/** Average samples per second over the table, or null for an empty one. */
export function averageRate(table: SampleTable): number | null {
  let total = 0;
  for (let i = 0; i < table.count; i += 1) total += table.duration[i] ?? 0;
  if (table.count === 0 || total <= 0) return null;
  return table.count / (total / table.timescale);
}

/** Presentation times of the keyframes, sorted. */
export function keyframeTimes(table: SampleTable): number[] {
  const times: number[] = [];
  for (let i = 0; i < table.count; i += 1) {
    if (table.sync[i]) times.push(presentationTime(table, i));
  }
  return times.sort((a, b) => a - b);
}

/**
 * The keyframe a cut at `time` starts from: the latest one shown at or before it. Before the
 * first keyframe, the first one. A table with no keyframe marked (some writers leave `stss` out,
 * which means every sample is one) never reaches here: readers mark every sample then.
 */
export function keyframeAtOrBefore(table: SampleTable, time: number): number {
  let best = -1;
  let bestTime = -Infinity;
  let first = -1;
  let firstTime = Infinity;
  for (let i = 0; i < table.count; i += 1) {
    if (!table.sync[i]) continue;
    const t = presentationTime(table, i);
    if (t <= time + TIME_EPSILON && t > bestTime) {
      best = i;
      bestTime = t;
    }
    if (t < firstTime) {
      first = i;
      firstTime = t;
    }
  }
  if (best >= 0) return best;
  return first >= 0 ? first : 0;
}

/** The last sample, in decode order, that is shown before `end`; never before `first`. */
export function lastShownBefore(table: SampleTable, first: number, end: number): number {
  let last = first;
  for (let i = first; i < table.count; i += 1) {
    if (presentationTime(table, i) < end - TIME_EPSILON) last = i;
  }
  return last;
}

/** Samples, inclusive, in decode order. */
export type SampleRange = { first: number; last: number };

/**
 * The video samples needed to show `[start, end)`: from the keyframe at or before `start`
 * through the last sample shown before `end`. Every sample between is included, because frames
 * shown before `end` may depend on frames decoded after them.
 */
export function videoRange(table: SampleTable, start: number, end: number): SampleRange {
  const first = keyframeAtOrBefore(table, start);
  return { first, last: lastShownBefore(table, first, end) };
}

/**
 * Seconds of sound decoded before a cut. Audio codecs overlap neighbouring packets (AAC by one
 * frame, Opus by up to 80 ms), so the packets just before the cut are kept and hidden by the edit.
 */
export const AUDIO_PREROLL = 0.1;

/**
 * The audio packets that overlap `[start, end)`, plus those starting within `preroll` seconds
 * before the packet that holds `start`.
 */
export function audioRange(
  table: SampleTable,
  start: number,
  end: number,
  preroll = 0,
): SampleRange | null {
  let first = -1;
  let firstTime = -Infinity;
  for (let i = 0; i < table.count; i += 1) {
    const t = presentationTime(table, i);
    if (t <= start + TIME_EPSILON && t > firstTime) {
      first = i;
      firstTime = t;
    }
  }
  if (first < 0) {
    for (let i = 0; i < table.count; i += 1) {
      if (presentationTime(table, i) < end - TIME_EPSILON) {
        first = i;
        break;
      }
    }
  }
  if (first < 0) return null;
  const last = lastShownBefore(table, first, end);
  while (first > 0 && presentationTime(table, first - 1) >= firstTime - preroll - TIME_EPSILON) {
    first -= 1;
  }
  return { first, last };
}

/**
 * How a clip of a track begins in the file written: an empty stretch, then the media from
 * `mediaTime` (seconds on the written track's own clock), for `duration` seconds.
 */
export type EditTiming = { empty: number; mediaTime: number; duration: number };

/** Output timing of copied samples, in seconds, in decode order. */
export type CopyTiming = {
  dts: Float64Array;
  pts: Float64Array;
  duration: Float64Array;
  edit: EditTiming;
};

/**
 * Timing for copying `range` of a track into a new file whose presentation starts at the source's
 * `cutStart` and lasts `length` seconds. The written decode times start at zero, and the edit says
 * which media time is shown first, so the cut is exact even when the samples start earlier (a
 * keyframe before the cut, an audio packet that straddles it, B-frames, encoder priming). Every
 * track cut at the same `cutStart` stays in sync by construction.
 */
export function copyTiming(
  table: SampleTable,
  range: SampleRange,
  cutStart: number,
  length: number,
): CopyTiming {
  const n = range.last - range.first + 1;
  const dts = new Float64Array(n);
  const pts = new Float64Array(n);
  const duration = new Float64Array(n);
  const base = decodeTime(table, range.first);
  let minOffset = 0;
  for (let k = 0; k < n; k += 1) {
    const i = range.first + k;
    dts[k] = decodeTime(table, i) - base;
    pts[k] = presentationTime(table, i) - base;
    duration[k] = sampleDuration(table, i);
    minOffset = Math.min(minOffset, (pts[k] ?? 0) - (dts[k] ?? 0));
  }
  // A composition offset below zero cannot be written as is; showing every sample later by the
  // same amount, and the edit with it, keeps what is shown when.
  const shift = -minOffset;
  if (shift > 0) for (let k = 0; k < n; k += 1) pts[k] = (pts[k] ?? 0) + shift;
  const mediaTime = cutStart - base + shift;
  // A track shorter than the clip (sound that stops before the picture) is shown only as long as
  // it lasts, so the file is no longer than what it holds.
  let mediaEnd = 0;
  for (let k = 0; k < n; k += 1) mediaEnd = Math.max(mediaEnd, (pts[k] ?? 0) + (duration[k] ?? 0));
  const edit: EditTiming =
    mediaTime >= 0
      ? { empty: 0, mediaTime, duration: Math.max(0, Math.min(length, mediaEnd - mediaTime)) }
      : {
          empty: -mediaTime,
          mediaTime: 0,
          duration: Math.max(0, Math.min(length + mediaTime, mediaEnd)),
        };
  return { dts, pts, duration, edit };
}

/**
 * When a decoded frame shown at `time` (source seconds) is shown in the result: the clip starts
 * at `start`, and the speed factor divides time. A frame that began before the clip starts it.
 */
export function outputTime(time: number, start: number, speed = 1): number {
  return Math.max(0, time - start) / speed;
}

/**
 * The slots of a fixed-rate output that a frame shown over `[from, to)` (output seconds) fills:
 * slot k is at k / rate. Returns `[firstSlot, endSlot)`, empty when the frame falls between slots.
 */
export function frameSlots(from: number, to: number, rate: number): [number, number] {
  const first = Math.max(0, Math.ceil(from * rate - 1e-6));
  const end = Math.max(first, Math.ceil(to * rate - 1e-6));
  return [first, end];
}

/** An edit list entry as stored: duration on the movie clock, media time on the track's (-1: empty). */
export type EditEntry = { segmentDuration: number; mediaTime: number };

/**
 * Where a track's presentation starts, from its edit list: the media time shown first and the
 * empty stretch before it. Only the leading empty edits and the first real one matter for a cut;
 * later entries (rare outside editing software) are not followed.
 */
export function editStart(
  entries: readonly EditEntry[],
  movieTimescale: number,
): { mediaStart: number; delay: number } {
  let delay = 0;
  for (const entry of entries) {
    if (entry.mediaTime === -1) {
      if (movieTimescale > 0) delay += entry.segmentDuration / movieTimescale;
      continue;
    }
    return { mediaStart: Math.max(0, entry.mediaTime), delay };
  }
  return { mediaStart: 0, delay: 0 };
}

/**
 * How long a track is shown for, from its edit list: the length of its one real edit, in seconds.
 * Null when the list is absent, gives no length, or has more than one real edit (rare outside
 * editing software): the samples then say how long the track is.
 */
export function editShown(entries: readonly EditEntry[], movieTimescale: number): number | null {
  const real = entries.filter((entry) => entry.mediaTime !== -1);
  const only = real[0];
  if (real.length !== 1 || !only || !(only.segmentDuration > 0) || !(movieTimescale > 0)) {
    return null;
  }
  return only.segmentDuration / movieTimescale;
}

/** Whether a frame shown over `[time, time + duration)` appears in `[start, end)`. */
export function overlaps(time: number, duration: number, start: number, end: number): boolean {
  return (
    time < end - TIME_EPSILON && time + Math.max(duration, TIME_EPSILON) > start + TIME_EPSILON
  );
}
