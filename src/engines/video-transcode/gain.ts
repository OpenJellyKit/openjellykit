/**
 * Changing the level of a video's sound: the boost a request asks for, held back where it would
 * clip, applied to decoded samples, and what happened, as facts. Pure (tested in Node); the
 * encoder in `transcode.ts` measures the decoded sound first and applies the change as it feeds it.
 */
import { GAIN_CEILING_DB } from './extras';
import type { JobReport } from './types';

export const dbToLinear = (db: number): number => 10 ** (db / 20);
export const linearToDb = (value: number): number => 20 * Math.log10(value);

/**
 * The gain to apply for `requestedDb` to sound whose loudest sample is `peak` (linear, 0 to 1 or
 * more). With the guard on, a boost stops where that sample reaches `GAIN_CEILING_DB`, never below
 * no change (sound already that loud is left as it is); a cut is never held back.
 */
export function decideGain(
  requestedDb: number,
  peak: number,
  guard: boolean,
): { appliedDb: number; limited: boolean } {
  if (!guard || requestedDb <= 0 || !(peak > 0)) return { appliedDb: requestedDb, limited: false };
  const room = GAIN_CEILING_DB - linearToDb(peak);
  if (requestedDb <= room + 1e-9) return { appliedDb: requestedDb, limited: false };
  return { appliedDb: Math.max(0, Math.floor(room * 100) / 100), limited: true };
}

/**
 * One change of level over a whole clip: `measure` every piece first (or none, to apply blindly
 * what was asked), then `apply` to each piece. Samples pushed past full scale are clipped there and
 * counted; with the guard on there are none.
 */
export class LevelChange {
  private peak = 0;
  private clipped = 0;
  private gain = 1;
  decided: { appliedDb: number; limited: boolean } | null = null;

  constructor(
    readonly requestedDb: number,
    readonly guard: boolean,
  ) {}

  measure(planes: readonly Float32Array[]): void {
    let peak = this.peak;
    for (const plane of planes) {
      for (let i = 0; i < plane.length; i += 1) {
        const value = Math.abs(plane[i] ?? 0);
        if (value > peak) peak = value;
      }
    }
    this.peak = peak;
  }

  decide(): { appliedDb: number; limited: boolean } {
    this.decided = decideGain(this.requestedDb, this.peak, this.guard);
    this.gain = dbToLinear(this.decided.appliedDb);
    return this.decided;
  }

  /** Applies the change in place. */
  apply(planes: Float32Array[]): void {
    if (!this.decided) this.decide();
    const gain = this.gain;
    let clipped = 0;
    for (const plane of planes) {
      for (let i = 0; i < plane.length; i += 1) {
        const value = (plane[i] ?? 0) * gain;
        if (value > 1) {
          plane[i] = 1;
          clipped += 1;
        } else if (value < -1) {
          plane[i] = -1;
          clipped += 1;
        } else plane[i] = value;
      }
    }
    this.clipped += clipped;
  }

  report(): NonNullable<JobReport['audio']> {
    const decided = this.decided ?? this.decide();
    return {
      requestedDb: this.requestedDb,
      appliedDb: decided.appliedDb,
      limited: decided.limited,
      peakDb: this.peak > 0 ? linearToDb(this.peak) : null,
      clippedSamples: this.clipped,
    };
  }
}
