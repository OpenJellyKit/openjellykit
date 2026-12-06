import { ToolError } from '@/lib/errors';
import { checkBudget } from './budget';
import { frameCount, resample, type AudioData } from './dsp';
import { s } from './strings';

export const MAX_TRANSITION_SECONDS = 10;

/** What goes between two clips. */
export type Transition =
  { kind: 'none' } | { kind: 'gap'; seconds: number } | { kind: 'crossfade'; seconds: number };

/**
 * Joins clips in the order given. Clips at another rate are resampled to
 * `sampleRate` (left out: the highest rate among them). A clip with fewer
 * channels has its last channel repeated, so mono beside stereo plays in both
 * ears. A gap inserts silence; a crossfade overlaps the end of one clip with
 * the start of the next on an equal-power curve, shortened where a clip is too
 * short for it (never more than half of either clip).
 */
export function joinClips(
  clips: readonly AudioData[],
  transition: Transition,
  sampleRate?: number,
): AudioData {
  if (clips.length === 0) throw new ToolError(s.nothingToJoin);
  if (
    transition.kind !== 'none' &&
    !(transition.seconds >= 0 && transition.seconds <= MAX_TRANSITION_SECONDS)
  ) {
    throw new ToolError(s.badTransition(String(MAX_TRANSITION_SECONDS)));
  }
  const rate = sampleRate ?? Math.max(...clips.map((clip) => clip.sampleRate));
  const same = clips.map((clip) => (clip.sampleRate === rate ? clip : resample(clip, rate)));
  const width = Math.max(...same.map((clip) => clip.channels.length));
  const lengths = same.map(frameCount);

  const gap = transition.kind === 'gap' ? Math.round(transition.seconds * rate) : 0;
  const wanted = transition.kind === 'crossfade' ? Math.round(transition.seconds * rate) : 0;
  const overlaps = lengths.slice(1).map((length, index) => {
    const before = lengths[index] ?? 0;
    return Math.min(wanted, Math.floor(before / 2), Math.floor(length / 2));
  });
  const total =
    lengths.reduce((sum, length) => sum + length, 0) +
    gap * (same.length - 1) -
    overlaps.reduce((sum, overlap) => sum + overlap, 0);
  checkBudget(total * width);

  const channels = Array.from({ length: width }, () => new Float32Array(total));
  let offset = 0;
  same.forEach((clip, clipIndex) => {
    const overlap = clipIndex > 0 ? (overlaps[clipIndex - 1] ?? 0) : 0;
    if (clipIndex > 0) offset += gap - overlap;
    channels.forEach((target, channelIndex) => {
      const source = clip.channels[Math.min(channelIndex, clip.channels.length - 1)];
      if (!source) return;
      for (let k = 0; k < overlap; k += 1) {
        const t = ((k + 0.5) / overlap) * (Math.PI / 2);
        const at = offset + k;
        target[at] = (target[at] ?? 0) * Math.cos(t) + (source[k] ?? 0) * Math.sin(t);
      }
      target.set(source.subarray(overlap), offset + overlap);
    });
    offset += lengths[clipIndex] ?? 0;
  });
  return { sampleRate: rate, channels };
}
