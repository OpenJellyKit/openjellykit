import {
  cuesFromLines,
  type OutputFormat,
  parseSubtitles,
  type SubtitleFormat,
  writeSubtitles,
} from '@/engines/subtitles';
import type { Options } from './options';
import { s } from './strings';

const FORMAT_NAMES: Record<OutputFormat, string> = {
  srt: s.formatSrt,
  vtt: s.formatVtt,
  ass: s.formatAss,
  txt: s.formatTxt,
};

const VTT_STYLING = /^(?:STYLE|REGION)\b|-->[ \t]*\S+[ \t]+\S|<(?!\/?[ibu]>)[A-Za-z/\d]/m;
const SRT_STYLING = /<font\b|\{\\/i;

function hasStyling(input: string, format: SubtitleFormat): boolean {
  if (format === 'ass') return true;
  return (format === 'vtt' ? VTT_STYLING : SRT_STYLING).test(input);
}

export type Conversion = { output: string; notice: string; tone: 'info' | 'warn' };

/** Subtitles (or plain text lines) in; subtitles in the chosen format, or plain text, out. */
export function convertSubtitles(input: string, options: Options): Conversion {
  if (options.from === 'text') {
    const cues = cuesFromLines(input, options.cueSeconds * 1000);
    return {
      output: writeSubtitles(cues, options.to),
      notice: s.fromLines(cues.length, FORMAT_NAMES[options.to]),
      tone: 'info',
    };
  }
  const parsed = parseSubtitles(input);
  const from = FORMAT_NAMES[parsed.format];
  const to = FORMAT_NAMES[options.to];
  // The cue model keeps line breaks, italics, bold and underline only. Every ASS file carries
  // fonts and colours in its styles; WebVTT and SubRip only when they use blocks, cue settings,
  // other tags or override codes. Plain text drops all styling by definition.
  const lossy = options.to !== 'txt' && hasStyling(input, parsed.format);
  const notice = lossy
    ? s.convertedLossy(parsed.cues.length, from, to)
    : s.converted(parsed.cues.length, from, to);
  return {
    output: writeSubtitles(parsed.cues, options.to),
    notice: parsed.skipped > 0 ? s.withSkipped(notice, parsed.skipped) : notice,
    tone: parsed.skipped > 0 ? 'warn' : 'info',
  };
}
