/**
 * Timing for a clip played more than once, and for a boomerang. Pure arithmetic on sample tables
 * (tested in Node); the runner uses it to copy samples again with shifted times, and to know how
 * long one unit of a re-encoded repeat or boomerang lasts.
 */
import { ToolError } from '@/lib/errors';
import type { TrackSamples } from './demux';
import type { CopyJob, Sink, DecoderConfigMeta } from './mux';
import { s } from './strings';
import {
  copyTiming,
  presentationTime,
  sampleDuration,
  TIME_EPSILON,
  videoRange,
  type CopyTiming,
  type EditTiming,
  type SampleRange,
} from './timeline';
import type { Plan, SampleTable } from './types';

/**
 * The video samples to repeat from the keyframe at `start`, and how long one pass lasts. The range
 * is closed under reordering: every sample shown before its end is in it, and nothing in it is
 * shown after (a P-frame decoded before the B-frames it carries is shown later, so the end moves
 * on to the end of that frame). Null when the samples do not tile time from `start` (an open group
 * of pictures, whose leading frames are shown before their keyframe): those cannot be repeated
 * without re-encoding.
 */
export function repeatVideoRange(
  table: SampleTable,
  start: number,
  end: number,
): { range: SampleRange; period: number } | null {
  let until = end;
  for (let round = 0; round < 64; round += 1) {
    const range = videoRange(table, start, until);
    let first = Infinity;
    let last = -Infinity;
    let total = 0;
    for (let i = range.first; i <= range.last; i += 1) {
      const t = presentationTime(table, i);
      const d = sampleDuration(table, i);
      first = Math.min(first, t);
      last = Math.max(last, t + d);
      total += d;
    }
    if (last > until + TIME_EPSILON) {
      until = last;
      continue;
    }
    if (first < start - TIME_EPSILON) return null;
    if (Math.abs(total - (last - first)) > TIME_EPSILON * (range.last - range.first + 2)) {
      return null;
    }
    return { range, period: Math.max(last, end) - start };
  }
  return null;
}

/** Copy timing for a track whose samples are written `count` times, `index` naming each source. */
export type RepeatTiming = CopyTiming & { index: Uint32Array };

/**
 * Timing for writing the video samples of `range` `count` times, each pass `period` seconds after
 * the one before, decode times from zero and one edit for the whole: the shift is the same for
 * every sample of a pass, so B-frames keep their order and each pass starts on its keyframe.
 */
export function repeatVideoTiming(
  table: SampleTable,
  range: SampleRange,
  start: number,
  period: number,
  count: number,
): RepeatTiming {
  const once = copyTiming(table, range, start, period);
  const n = once.dts.length;
  const total = n * count;
  const out: RepeatTiming = {
    dts: new Float64Array(total),
    pts: new Float64Array(total),
    duration: new Float64Array(total),
    index: new Uint32Array(total),
    edit: repeatEdit(once.edit, period, count),
  };
  for (let k = 0; k < count; k += 1) {
    for (let j = 0; j < n; j += 1) {
      const at = k * n + j;
      out.dts[at] = (once.dts[j] ?? 0) + k * period;
      out.pts[at] = (once.pts[j] ?? 0) + k * period;
      out.duration[at] = once.duration[j] ?? 0;
      out.index[at] = range.first + j;
    }
  }
  return out;
}

function repeatEdit(once: EditTiming, period: number, count: number): EditTiming {
  return { ...once, duration: once.duration + (count - 1) * period };
}

/**
 * Timing for the sound of a repeat, copied packet by packet (no decoding). Packets do not divide
 * a pass exactly, so each pass takes the packets whose middle falls inside it: every pass starts
 * within half a packet (about 11 ms of AAC at 48 kHz) of its picture, and the error never adds up
 * from one pass to the next. Packets are written back to back, so players agree on their timing;
 * where the sound stops before a pass ends, the next pass waits for its picture. The first pass
 * keeps `preroll` seconds of packets before `start`, hidden by the edit as in a cut.
 */
export function repeatAudioTiming(
  table: SampleTable,
  start: number,
  period: number,
  count: number,
  preroll: number,
): RepeatTiming | null {
  // The packet that holds `start`, else the first one after it inside the first pass.
  let anchor = -1;
  let anchorTime = -Infinity;
  for (let i = 0; i < table.count; i += 1) {
    const t = presentationTime(table, i);
    if (t <= start + TIME_EPSILON && t > anchorTime) {
      anchor = i;
      anchorTime = t;
    }
  }
  if (anchor < 0) {
    for (let i = 0; i < table.count; i += 1) {
      if (presentationTime(table, i) < start + period - TIME_EPSILON) {
        anchor = i;
        anchorTime = presentationTime(table, i);
        break;
      }
    }
  }
  if (anchor < 0) return null;
  let first = anchor;
  while (first > 0 && presentationTime(table, first - 1) >= anchorTime - preroll - TIME_EPSILON) {
    first -= 1;
  }

  const index: number[] = [];
  const at: number[] = [];
  const length: number[] = [];
  // Output clock: zero where the first pass shows `start`.
  for (let i = first; i < anchor; i += 1) {
    index.push(i);
    at.push(presentationTime(table, i) - start);
    length.push(sampleDuration(table, i));
  }
  const offset = anchorTime - start;
  let cursor = offset;
  const totalEnd = count * period;
  for (let k = 0; k < count; k += 1) {
    const ideal = k * period + offset;
    // Back to back with the pass before, unless the sound ran out before it ended.
    const previous = length.length > 0 ? cursor : ideal;
    const half = (sampleDuration(table, anchor) || 0) / 2;
    cursor = previous < ideal - half - TIME_EPSILON ? ideal : previous;
    const next = (k + 1) * period + offset;
    for (let i = anchor; i < table.count; i += 1) {
      const d = sampleDuration(table, i);
      const last = k === count - 1;
      if (last ? cursor >= totalEnd - TIME_EPSILON : cursor + d / 2 > next + TIME_EPSILON) break;
      index.push(i);
      at.push(cursor);
      length.push(d);
      cursor += d;
    }
  }
  const base = at[0] ?? 0;
  const n = index.length;
  const out: RepeatTiming = {
    dts: new Float64Array(n),
    pts: new Float64Array(n),
    duration: new Float64Array(n),
    index: Uint32Array.from(index),
    edit: { empty: 0, mediaTime: 0, duration: 0 },
  };
  let mediaEnd = 0;
  for (let j = 0; j < n; j += 1) {
    const t = (at[j] ?? 0) - base;
    out.dts[j] = t;
    out.pts[j] = t;
    // A gap before the next packet is held by this one, so durations agree with decode times.
    const nextAt = at[j + 1];
    out.duration[j] = nextAt !== undefined ? nextAt - (at[j] ?? 0) : (length[j] ?? 0);
    mediaEnd = Math.max(mediaEnd, t + (length[j] ?? 0));
  }
  const mediaTime = -base;
  out.edit =
    mediaTime >= 0
      ? {
          empty: 0,
          mediaTime,
          duration: Math.max(0, Math.min(totalEnd, mediaEnd - mediaTime)),
        }
      : {
          empty: -mediaTime,
          mediaTime: 0,
          duration: Math.max(0, Math.min(totalEnd + mediaTime, mediaEnd)),
        };
  return out;
}

/**
 * Where a boomerang turns, from the frames shown in `[start, end)`: the end of the first frame and
 * the start of the last (source seconds). The backward pass plays the frames between them, so the
 * turn frame and the first frame are not shown twice in a row and the unit loops without a stall.
 */
export function boomerangSpan(
  table: SampleTable,
  start: number,
  end: number,
): { firstEnd: number; lastStart: number; frames: number } {
  let firstStart = Infinity;
  let firstEnd = start;
  let lastStart = start;
  let frames = 0;
  for (let i = 0; i < table.count; i += 1) {
    const t = presentationTime(table, i);
    const d = sampleDuration(table, i);
    if (!(t < end - TIME_EPSILON && t + Math.max(d, TIME_EPSILON) > start + TIME_EPSILON)) continue;
    frames += 1;
    if (t < firstStart) {
      firstStart = t;
      firstEnd = Math.min(end, t + d);
    }
    lastStart = Math.max(lastStart, t);
  }
  return { firstEnd, lastStart, frames };
}

/** How a repeat or a boomerang is laid out in the output, worked out from the file's frames. */
export type PassShape = {
  count: number;
  /** One pass forwards, in output seconds. */
  pass: number;
  /** One unit (forwards, then backwards for a boomerang); the output is `count` units. */
  unit: number;
  total: number;
  /** A boomerang's backward pass: the source seconds whose frames are played in reverse. */
  backward: { from: number; to: number } | null;
  /** A copied repeat: the closed range of video samples written each pass. */
  range: SampleRange | null;
};

/**
 * The layout of a plan with `repeat`, from the video track's table (needed for a copy and for a
 * boomerang; a re-encoded repeat of a playing `<video>` uses the planned pass). Throws in words
 * when a copied repeat cannot keep its frames in order.
 */
export function passShape(plan: Plan, table: SampleTable | null): PassShape | null {
  const repeat = plan.repeat;
  if (!repeat) return null;
  const { count } = repeat;
  if (plan.video.mode === 'copy') {
    const closed = table ? repeatVideoRange(table, plan.start, plan.end) : null;
    if (!closed) throw new ToolError(s.repeatOpenGop, { detail: s.repeatOpenGopDetail });
    const unit = closed.period;
    return { count, pass: unit, unit, total: unit * count, backward: null, range: closed.range };
  }
  const pass = repeat.pass;
  let backward: PassShape['backward'] = null;
  if (repeat.boomerang && table) {
    const span = boomerangSpan(table, plan.start, plan.end);
    if (span.lastStart > span.firstEnd + TIME_EPSILON) {
      backward = { from: span.firstEnd, to: span.lastStart };
    }
  }
  const unit = pass + (backward ? backward.to - backward.from : 0);
  return { count, pass, unit, total: unit * count, backward, range: null };
}

/** A copy job writing the closed video range of `shape` `count` times. */
export function repeatVideoJob(track: TrackSamples, start: number, shape: PassShape): CopyJob {
  const range = shape.range ?? { first: 0, last: -1 };
  const timing = repeatVideoTiming(track.table, range, start, shape.unit, shape.count);
  return { track, first: range.first, timing, index: timing.index };
}

/** A copy job writing the sound under a repeat, tiled pass by pass; null when there is none. */
export function repeatAudioJob(
  track: TrackSamples,
  start: number,
  shape: PassShape,
  preroll: number,
): CopyJob | null {
  const timing = repeatAudioTiming(track.table, start, shape.unit, shape.count, preroll);
  if (!timing || timing.index.length === 0) return null;
  return { track, first: timing.index[0] ?? 0, timing, index: timing.index };
}

/**
 * A sink that passes everything on and remembers the video it was given, so that a unit encoded
 * once can be written again: `replay` adds it `count - 1` more times, each `unit` seconds later.
 */
export function recordingSink(sink: Sink): Sink & { replay(count: number, unit: number): void } {
  const video: { data: Uint8Array; key: boolean; pts: number; duration: number; dts: number }[] =
    [];
  return {
    addVideo(data, key, pts, duration, dts = pts, config?: DecoderConfigMeta) {
      video.push({ data, key, pts, duration, dts });
      sink.addVideo(data, key, pts, duration, dts, config);
    },
    addAudio(data, pts, duration, config) {
      sink.addAudio(data, pts, duration, config);
    },
    finish(edits) {
      return sink.finish(edits);
    },
    replay(count, unit) {
      for (let k = 1; k < count; k += 1) {
        for (const v of video) {
          sink.addVideo(v.data, v.key, v.pts + k * unit, v.duration, v.dts + k * unit);
        }
      }
    },
  };
}
