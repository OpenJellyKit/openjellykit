import {
  mapCues,
  offsetMap,
  parseSubtitles,
  parseTimeInput,
  retimeSubtitles,
  type SubtitleFormat,
  syncPointMap,
  type TimeMap,
  writeSubtitles,
} from '@/engines/subtitles';
import { isToolError, ToolError } from '@/lib/errors';
import type { Options } from './options';
import { s } from './strings';

export type Shifted = {
  output: string;
  /** The format written, for the file name. */
  format: SubtitleFormat;
  notice: string;
  tone: 'info' | 'warn';
};

function readPoint(text: string, label: string): number {
  try {
    return parseTimeInput(text);
  } catch (error) {
    if (isToolError(error)) throw new ToolError(s.pointError(label, error.message));
    throw error;
  }
}

type Plan = { map: TimeMap; summary: (cues: number) => string };

/** Turns the options into a time map and the sentence that describes it. */
export function planShift(options: Options): Plan {
  if (options.mode === 'offset') {
    const ms = parseTimeInput(options.offset);
    return {
      map: offsetMap(ms),
      summary: (cues) =>
        ms === 0 ? s.unchanged(cues) : ms > 0 ? s.later(cues, ms) : s.earlier(cues, ms),
    };
  }
  const texts = [options.point1From, options.point1To, options.point2From, options.point2To];
  if (texts.some((text) => text.trim() === '')) throw new ToolError(s.enterPoints);
  const { map, scale } = syncPointMap({
    from1: readPoint(options.point1From, s.point1From),
    to1: readPoint(options.point1To, s.point1To),
    from2: readPoint(options.point2From, s.point2From),
    to2: readPoint(options.point2To, s.point2To),
  });
  return { map, summary: (cues) => s.stretched(cues, scale * 100) };
}

/**
 * Moves every cue. Kept in its own format, the file is changed only where a time is written;
 * converted, it goes through the cue model.
 */
export function shiftSubtitles(input: string, options: Options): Shifted {
  const plan = planShift(options);
  let output: string;
  let format: SubtitleFormat;
  let result: { cues: number; dropped: number; clamped: number };
  if (options.output === 'keep') {
    const retimed = retimeSubtitles(input, plan.map);
    output = retimed.text;
    format = retimed.format;
    result = retimed;
  } else {
    const parsed = parseSubtitles(input);
    const mapped = mapCues(parsed.cues, plan.map);
    format = options.output;
    output = writeSubtitles(mapped.list, format);
    result = mapped;
  }
  let notice = plan.summary(result.cues);
  if (result.dropped > 0) notice = s.withDropped(notice, result.dropped);
  if (result.clamped > 0) notice = s.withClamped(notice, result.clamped);
  return {
    output,
    format,
    notice,
    tone: result.dropped > 0 || result.clamped > 0 ? 'warn' : 'info',
  };
}
