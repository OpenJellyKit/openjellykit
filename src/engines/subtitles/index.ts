/**
 * Subtitles engine: reads SubRip (SRT), WebVTT and ASS/SSA into one list of cues, writes any of
 * them (or plain text) back, and moves cue timings, either through the cue model or in place so
 * that everything else in the file survives. See README.md.
 */
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import {
  fromAssText,
  fromSrtText,
  fromVttText,
  toAssText,
  toPlainText,
  toSrtText,
  toVttText,
} from './markup';
import { s } from './strings';
import { formatTimestamp, MAX_TIME_MS, parseTimestamp, TIMING_LINE, type TimeMap } from './timing';

export { balanceTags } from './markup';
export {
  formatTimestamp,
  MAX_TIME_MS,
  offsetMap,
  parseTimeInput,
  parseTimestamp,
  syncPointMap,
  type SyncPoints,
  type TimeMap,
  type TimeStyle,
} from './timing';

export type SubtitleFormat = 'srt' | 'vtt' | 'ass';
export type OutputFormat = SubtitleFormat | 'txt';

/** One cue. Times in whole milliseconds; text uses `\n` and balanced `<i>`, `<b>`, `<u>` only. */
export type Cue = { start: number; end: number; text: string };

export type ParsedSubtitles = {
  format: SubtitleFormat;
  cues: Cue[];
  /** Cues whose timings were unreadable or ended before they started. */
  skipped: number;
};

export const FORMAT_EXTENSIONS: Record<OutputFormat, string> = {
  srt: 'srt',
  vtt: 'vtt',
  ass: 'ass',
  txt: 'txt',
};

export const FORMAT_MIME: Record<OutputFormat, string> = {
  srt: 'application/x-subrip',
  vtt: 'text/vtt',
  ass: 'text/x-ssa',
  txt: 'text/plain',
};

const BOM = /^﻿/;
// Searched across lines, so `\s` must not cross line breaks: a long run of blank lines would
// otherwise be rescanned from every line start, which stalls on a large file.
const INLINE_SPACE = String.raw`[^\S\r\n]`;
const ANY_TIMING = new RegExp(TIMING_LINE.source.replaceAll(String.raw`\s`, INLINE_SPACE), 'm');
const ASS_SECTION_ANYWHERE = /^[^\S\r\n]*\[(?:script info|events|v4\+? styles)\]/im;
const ASS_DIALOGUE_ANYWHERE = /^[^\S\r\n]*dialogue[^\S\r\n]*:/im;
const DIGITS = /^\s*\d+\s*$/;

function splitLines(text: string): string[] {
  return text.replace(BOM, '').split(/\r\n|\r|\n/);
}

/** Which subtitle format a text is in, or null when it is none of them. */
export function detectSubtitleFormat(text: string): SubtitleFormat | null {
  const body = text.replace(BOM, '').trimStart();
  if (/^WEBVTT(?:[ \t\r\n]|$)/.test(body)) return 'vtt';
  if (ASS_SECTION_ANYWHERE.test(body)) return 'ass';
  // SubRip first: a line of dialogue may itself begin with the word "Dialogue:".
  if (ANY_TIMING.test(body)) return 'srt';
  if (ASS_DIALOGUE_ANYWHERE.test(body)) return 'ass';
  return null;
}

/** Where the text of a SRT/VTT cue ends: a blank line, another timing line, or an index before one. */
function cueTextEnd(lines: readonly string[], from: number): number {
  let j = from;
  while (j < lines.length) {
    const line = lines[j] ?? '';
    if (line.trim() === '' || TIMING_LINE.test(line)) break;
    if (DIGITS.test(line) && TIMING_LINE.test(lines[j + 1] ?? '')) break;
    j += 1;
  }
  return j;
}

function parseTimed(text: string, format: 'srt' | 'vtt'): ParsedSubtitles {
  const lines = splitLines(text);
  const cues: Cue[] = [];
  let skipped = 0;
  let i = 0;
  while (i < lines.length) {
    const match = TIMING_LINE.exec(lines[i] ?? '');
    if (!match) {
      i += 1;
      continue;
    }
    const end = cueTextEnd(lines, i + 1);
    const start = parseTimestamp(match[1] ?? '');
    const finish = parseTimestamp(match[2] ?? '');
    const body = lines.slice(i + 1, end);
    i = end;
    if (start === null || finish === null || finish < start || finish > MAX_TIME_MS) {
      skipped += 1;
      continue;
    }
    const cueText = format === 'vtt' ? fromVttText(body) : fromSrtText(body);
    cues.push({ start, end: finish, text: cueText });
  }
  return { format, cues, skipped };
}

const DEFAULT_EVENT_FORMAT = [
  'layer',
  'start',
  'end',
  'style',
  'name',
  'marginl',
  'marginr',
  'marginv',
  'effect',
  'text',
];

/** Splits on the first `count - 1` commas: the last field (the text) may contain commas. */
function splitFields(text: string, count: number): string[] {
  const fields: string[] = [];
  let rest = text;
  for (let k = 1; k < count; k += 1) {
    const comma = rest.indexOf(',');
    if (comma < 0) break;
    fields.push(rest.slice(0, comma));
    rest = rest.slice(comma + 1);
  }
  fields.push(rest);
  return fields;
}

type AssColumns = { count: number; start: number; end: number; text: number };

function assColumns(format: readonly string[]): AssColumns | null {
  const start = format.indexOf('start');
  const end = format.indexOf('end');
  const text = format.indexOf('text');
  if (start < 0 || end < 0 || text !== format.length - 1) return null;
  return { count: format.length, start, end, text };
}

const ASS_SECTION = /^\s*\[([^\]]+)\]\s*$/;
const ASS_FORMAT = /^\s*format\s*:(.*)$/i;
const ASS_EVENT = /^(\s*(dialogue|comment)\s*:\s*)(.*)$/i;

/** Walks the event lines of an ASS/SSA file, with the column layout in force for each. */
function* assEvents(lines: readonly string[]) {
  let section = '';
  let columns = assColumns(DEFAULT_EVENT_FORMAT);
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? '';
    const header = ASS_SECTION.exec(line);
    if (header) {
      section = (header[1] ?? '').trim().toLowerCase();
      continue;
    }
    if (section !== 'events' && section !== '') continue;
    const format = ASS_FORMAT.exec(line);
    if (format) {
      columns = assColumns((format[1] ?? '').split(',').map((f) => f.trim().toLowerCase()));
      continue;
    }
    const event = ASS_EVENT.exec(line);
    if (!event) continue;
    yield {
      index,
      prefix: event[1] ?? '',
      kind: (event[2] ?? '').toLowerCase(),
      rest: event[3] ?? '',
      columns,
    };
  }
}

function parseAss(text: string): ParsedSubtitles {
  const lines = splitLines(text);
  const cues: Cue[] = [];
  let skipped = 0;
  let sawEvents = false;
  for (const event of assEvents(lines)) {
    if (!event.columns) throw new ToolError(s.noEvents);
    sawEvents = true;
    if (event.kind !== 'dialogue') continue;
    const fields = splitFields(event.rest, event.columns.count);
    const start = parseTimestamp(fields[event.columns.start] ?? '');
    const end = parseTimestamp(fields[event.columns.end] ?? '');
    if (start === null || end === null || end < start || end > MAX_TIME_MS) {
      skipped += 1;
      continue;
    }
    cues.push({ start, end, text: fromAssText(fields[event.columns.text] ?? '') });
  }
  if (!sawEvents) throw new ToolError(s.noEvents);
  return { format: 'ass', cues, skipped };
}

/**
 * Reads subtitles in any of the three formats (detected unless `format` is given).
 * Throws when the text is not subtitles, or holds no cue with readable timings.
 */
export function parseSubtitles(text: string, format?: SubtitleFormat): ParsedSubtitles {
  const detected = format ?? detectSubtitleFormat(text);
  if (!detected) throw new ToolError(s.unrecognised);
  const parsed = detected === 'ass' ? parseAss(text) : parseTimed(text, detected);
  if (parsed.cues.length === 0) throw new ToolError(s.noCues);
  return parsed;
}

const ASS_HEADER = code`[Script Info]
ScriptType: v4.00+
WrapStyle: 0
ScaledBorderAndShadow: yes
PlayResX: 1920
PlayResY: 1080

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Arial,64,&H00FFFFFF,&H000000FF,&H00000000,&H80000000,0,0,0,0,100,100,0,0,1,3,1,2,80,80,60,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text`;

/** Writes cues in a subtitle format, or as plain text (one line per cue, no timings). */
export function writeSubtitles(cues: readonly Cue[], format: OutputFormat): string {
  if (format === 'txt') {
    const lines = cues.map((cue) => toPlainText(cue.text)).filter((line) => line !== '');
    return lines.length ? `${lines.join('\n')}\n` : '';
  }
  if (format === 'ass') {
    const events = cues.map(
      (cue) =>
        code`Dialogue: 0,${formatTimestamp(cue.start, 'ass')},${formatTimestamp(cue.end, 'ass')},Default,,0,0,0,,${toAssText(cue.text)}`,
    );
    return `${[ASS_HEADER, ...events].join('\n')}\n`;
  }
  const blocks = cues.map((cue, index) => {
    const timing = `${formatTimestamp(cue.start, format)} --> ${formatTimestamp(cue.end, format)}`;
    const body = format === 'srt' ? toSrtText(cue.text) : toVttText(cue.text);
    const head = format === 'srt' ? `${index + 1}\n${timing}` : timing;
    return body ? `${head}\n${body}` : head;
  });
  if (format === 'vtt') return `WEBVTT\n\n${blocks.join('\n\n')}\n`;
  return `${blocks.join('\n\n')}\n`;
}

/** Plain text to cues: every non-empty line becomes one cue of `durationMs`, back to back. */
export function cuesFromLines(text: string, durationMs: number): Cue[] {
  if (!(durationMs > 0) || !Number.isFinite(durationMs)) throw new ToolError(s.badDuration);
  const lines = splitLines(text)
    .map((line) => line.trim())
    .filter((line) => line !== '');
  if (lines.length === 0) throw new ToolError(s.noLines);
  const step = Math.round(durationMs);
  return lines.map((line, index) => ({
    start: index * step,
    end: (index + 1) * step,
    text: line,
  }));
}

export type Retimed = {
  /** Cues kept. */
  cues: number;
  /** Cues that would have ended before the start of the video, removed. */
  dropped: number;
  /** Cues that would have started before zero, now starting at zero. */
  clamped: number;
};

function moveCue(start: number, end: number, map: TimeMap) {
  const newStart = Math.round(map(start));
  const newEnd = Math.round(map(end));
  if (newEnd < 0 || (newEnd === 0 && end > 0)) return null;
  return { start: Math.max(0, newStart), end: newEnd, clamped: newStart < 0 };
}

/** Moves every cue through `map`, dropping cues that end before zero and clamping the rest. */
export function mapCues(cues: readonly Cue[], map: TimeMap): Retimed & { list: Cue[] } {
  const list: Cue[] = [];
  let dropped = 0;
  let clamped = 0;
  for (const cue of cues) {
    const moved = moveCue(cue.start, cue.end, map);
    if (!moved) {
      dropped += 1;
      continue;
    }
    if (moved.clamped) clamped += 1;
    list.push({ start: moved.start, end: moved.end, text: cue.text });
  }
  return { list, cues: list.length, dropped, clamped };
}

const INLINE_TIME = /<((?:\d{1,6}:)?\d{1,2}:\d{1,2}\.\d{3})>/g;

function retimeTimed(
  lines: string[],
  format: 'srt' | 'vtt',
  map: TimeMap,
): Retimed & { out: string[] } {
  const out: string[] = [];
  let kept = 0;
  let dropped = 0;
  let clamped = 0;
  let i = 0;
  while (i < lines.length) {
    const line = lines[i] ?? '';
    const match = TIMING_LINE.exec(line);
    if (!match) {
      out.push(line);
      i += 1;
      continue;
    }
    const end = cueTextEnd(lines, i + 1);
    const previous = out.at(-1);
    const hasId =
      previous !== undefined &&
      previous.trim() !== '' &&
      !previous.startsWith('WEBVTT') &&
      (out.length === 1 || (out.at(-2) ?? '').trim() === '');
    const start = parseTimestamp(match[1] ?? '');
    const finish = parseTimestamp(match[2] ?? '');
    const moved = start === null || finish === null ? null : moveCue(start, finish, map);
    if (start !== null && finish !== null && !moved) {
      dropped += 1;
      if (hasId) out.pop();
      i = end;
      while (i < lines.length && (lines[i] ?? '').trim() === '') i += 1;
      continue;
    }
    if (moved) {
      kept += 1;
      if (moved.clamped) clamped += 1;
      // Renumber only once a cue is gone: otherwise the file's own numbering is left as it was.
      if (hasId && format === 'srt' && dropped > 0 && DIGITS.test(previous ?? ''))
        out[out.length - 1] = String(kept);
      out.push(
        `${formatTimestamp(moved.start, format)} --> ${formatTimestamp(moved.end, format)}${match[3] ?? ''}`,
      );
    } else {
      out.push(line);
    }
    for (const textLine of lines.slice(i + 1, end)) {
      out.push(
        format === 'vtt'
          ? textLine.replace(INLINE_TIME, (whole, time: string) => {
              const at = parseTimestamp(time);
              return at === null ? whole : `<${formatTimestamp(map(at), 'vtt')}>`;
            })
          : textLine,
      );
    }
    i = end;
  }
  return { out, cues: kept, dropped, clamped };
}

function retimeAss(lines: string[], map: TimeMap): Retimed & { out: string[] } {
  const out = [...lines];
  const remove = new Set<number>();
  let kept = 0;
  let dropped = 0;
  let clamped = 0;
  for (const event of assEvents(lines)) {
    if (!event.columns) throw new ToolError(s.noEvents);
    const fields = splitFields(event.rest, event.columns.count);
    const start = parseTimestamp(fields[event.columns.start] ?? '');
    const end = parseTimestamp(fields[event.columns.end] ?? '');
    if (start === null || end === null) continue;
    const moved = moveCue(start, end, map);
    if (!moved) {
      remove.add(event.index);
      if (event.kind === 'dialogue') dropped += 1;
      continue;
    }
    if (event.kind === 'dialogue') {
      kept += 1;
      if (moved.clamped) clamped += 1;
    }
    fields[event.columns.start] = formatTimestamp(moved.start, 'ass');
    fields[event.columns.end] = formatTimestamp(moved.end, 'ass');
    out[event.index] = `${event.prefix}${fields.join(',')}`;
  }
  return { out: out.filter((_line, index) => !remove.has(index)), cues: kept, dropped, clamped };
}

/**
 * Moves every timing in the file through `map` and changes nothing else: styles, positions,
 * WebVTT notes and settings, ASS headers and comments all stay as they were. SRT cues are
 * renumbered when some are removed. Line endings follow the input.
 */
export function retimeSubtitles(
  text: string,
  map: TimeMap,
  format?: SubtitleFormat,
): Retimed & { format: SubtitleFormat; text: string } {
  const detected = format ?? detectSubtitleFormat(text);
  if (!detected) throw new ToolError(s.unrecognised);
  const eol = /\r\n/.test(text) ? '\r\n' : '\n';
  const bom = BOM.test(text) ? '﻿' : '';
  const lines = splitLines(text);
  const result = detected === 'ass' ? retimeAss(lines, map) : retimeTimed(lines, detected, map);
  if (result.cues === 0 && result.dropped === 0) throw new ToolError(s.noCues);
  return {
    format: detected,
    text: bom + result.out.join(eol),
    cues: result.cues,
    dropped: result.dropped,
    clamped: result.clamped,
  };
}
