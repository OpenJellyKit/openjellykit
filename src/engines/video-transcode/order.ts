/**
 * Decode times for an encoder's output. A video encoder hands its chunks over in decode order;
 * with B-frames (Firefox's H.264 encoder on Linux makes them, at its default quality) their
 * presentation times are not in that order, and an MP4 needs a decode time for every sample that
 * rises from sample to sample and never passes the sample's presentation time. Using the
 * presentation time as the decode time, as before, made mp4-muxer refuse every reordered frame:
 * they were lost from the file. Pure: tested in Node.
 *
 * Chunks are held back one group of pictures at a time (from a keyframe to the next), which is
 * all the reordering an encoder does: the decode times of a group are its presentation times in
 * order, moved back by the reordering delay of the first group. Every time is then moved forward
 * by that delay, so the first decode time is zero; the track's edit list starts playback at the
 * delay (`shift`), so the picture still starts at zero.
 */
import { ToolError } from '@/lib/errors';
import { s } from './strings';

export type OrderedChunk<T> = {
  /** Presentation time in seconds, `shift` added. */
  pts: number;
  /** Decode time in seconds, `shift` added: rising, and never after `pts`. */
  dts: number;
  key: boolean;
  payload: T;
};

type Pending<T> = { pts: number; key: boolean; payload: T };

/** A microsecond: the resolution the muxer keeps. */
const STEP = 1e-6;

export class DecodeOrder<T> {
  private group: Pending<T>[] = [];
  private delay: number | null = null;
  private lastDts = -Infinity;

  constructor(private readonly emit: (chunk: OrderedChunk<T>) => void) {}

  /** How far every time is moved forward: where the track's edit must start playback. */
  get shift(): number {
    return this.delay ?? 0;
  }

  /** Takes the next chunk in decode order. */
  push(pts: number, key: boolean, payload: T): void {
    if (key && this.group.length > 0) this.release();
    this.group.push({ pts, key, payload });
  }

  /** Releases what is held: call once the encoder has been flushed. */
  flush(): void {
    if (this.group.length > 0) this.release();
  }

  private release(): void {
    const group = this.group;
    this.group = [];
    const sorted = group.map((chunk) => chunk.pts).sort((a, b) => a - b);
    if (this.delay === null) {
      let delay = 0;
      group.forEach((chunk, j) => {
        delay = Math.max(delay, (sorted[j] ?? 0) - chunk.pts);
      });
      this.delay = Math.round(delay / STEP) * STEP;
    }
    const delay = this.delay;
    // The latest each decode time may be: no later than its own presentation time, and early
    // enough that every later one can still rise above it without passing its own. A later group
    // that reorders more deeply than the first is fitted under these.
    const highest = new Array<number>(group.length);
    let next = Infinity;
    for (let j = group.length - 1; j >= 0; j -= 1) {
      next = Math.min(group[j]?.pts ?? Infinity, next - STEP);
      highest[j] = next;
    }
    group.forEach((chunk, j) => {
      const high = highest[j] ?? chunk.pts;
      const dts = Math.max(Math.min((sorted[j] ?? 0) - delay, high), this.lastDts + STEP);
      // Only an encoder whose pictures reach back past an earlier keyframe could cause this.
      if (dts > high + STEP / 2) {
        throw new ToolError(s.encodeFailed, { detail: s.encodeFailedDetail });
      }
      this.lastDts = dts;
      this.emit({
        pts: chunk.pts + delay,
        dts: dts + delay,
        key: chunk.key,
        payload: chunk.payload,
      });
    });
  }
}
