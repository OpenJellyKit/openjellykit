import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

export type Chapter = { seconds: number; title: string };

export const MAX_CHAPTERS = 1000;

const TIME = String.raw`\d{1,3}(?::\d{1,2}){1,2}`;
/** A time at the start of a line, in brackets or not, then the title. */
const LEADING = new RegExp(String.raw`^[\[(]?(${TIME})[\])]?(?=\s|$|[-–—|:.)\]])\s*(.*)$`, 'u');
/** A time at the end of the line; the title is what comes before it. */
const TRAILING = new RegExp(String.raw`(^|[^\d:])[\[(]?(${TIME})[\])]?$`, 'u');
const BULLET = /^(?:[-*•‣·]\s+|\d{1,3}[.)]\s+)/u;
const LEADING_PUNCTUATION = /^[\s\-–—|:.]+/u;
/** Tested one character at a time: a `[…]+$` regex rescans the rest from every run, in n². */
const TRAILING_PUNCTUATION = /[\s\-–—|:]/u;

/** Seconds in "m:ss" or "h:mm:ss", or null when a part is out of range. */
export function parseTime(text: string): number | null {
  const parts = text.split(':').map(Number);
  if (parts.some((part) => !Number.isInteger(part) || part < 0)) return null;
  const [a = 0, b = 0, c] = parts;
  if (parts.length === 2) return b > 59 ? null : a * 60 + b;
  if (parts.length === 3 && c !== undefined) return b > 59 || c > 59 ? null : a * 3600 + b * 60 + c;
  return null;
}

export type TimeStyle = Options['style'];

const two = (value: number) => String(value).padStart(2, '0');

/** A time as YouTube reads it: 0:00, 4:05, 1:02:30, or padded / with hours on request. */
export function formatTime(seconds: number, style: TimeStyle, withHours = false): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const sec = seconds % 60;
  const hours = h > 0 || (style !== 'short' && withHours);
  if (style === 'padded')
    return hours ? `${two(h)}:${two(m)}:${two(sec)}` : `${two(m)}:${two(sec)}`;
  return hours ? `${h}:${two(m)}:${two(sec)}` : `${m}:${two(sec)}`;
}

function cleanTitle(text: string): string {
  const title = text.replace(/\s+/gu, ' ').replace(LEADING_PUNCTUATION, '');
  let end = title.length;
  while (end > 0 && TRAILING_PUNCTUATION.test(title.charAt(end - 1))) end -= 1;
  return title.slice(0, end).trim();
}

export type Parsed = { chapters: Chapter[]; skipped: number };

/** Every line with a time in it, in the order written. Lines without one are counted. */
export function parseChapters(input: string): Parsed {
  const chapters: Chapter[] = [];
  let skipped = 0;
  const lines = input.split(/\r\n|\r|\n/);
  lines.forEach((raw, index) => {
    const line = raw.trim().replace(BULLET, '');
    if (!line) return;
    let time: string | undefined;
    let title = '';
    const leading = LEADING.exec(line);
    if (leading) {
      time = leading[1];
      title = leading[2] ?? '';
    } else {
      const trailing = TRAILING.exec(line);
      if (trailing) {
        time = trailing[2];
        title = line.slice(0, trailing.index + (trailing[1]?.length ?? 0));
      }
    }
    if (time === undefined) {
      skipped += 1;
      return;
    }
    const seconds = parseTime(time);
    if (seconds === null) throw new ToolError(s.badTime(index + 1, time));
    chapters.push({ seconds, title: cleanTitle(title) });
    if (chapters.length > MAX_CHAPTERS) throw new ToolError(s.tooMany(MAX_CHAPTERS));
  });
  return { chapters, skipped };
}

/** The optional video length: m:ss or h:mm:ss. Empty means unknown. */
export function parseVideoLength(text: string): number | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const seconds = /^\d{1,3}(?::\d{1,2}){1,2}$/.test(trimmed) ? parseTime(trimmed) : null;
  if (seconds === null || seconds === 0) throw new ToolError(s.badLength(trimmed));
  return seconds;
}

const SEPARATORS: Record<Options['separator'], string> = {
  space: ' ',
  dash: ' - ',
  endash: ' – ',
  pipe: ' | ',
};

export type Formatted = {
  output: string;
  chapters: Chapter[];
  problems: string[];
  skipped: number;
};

export function formatChapters(input: string, options: Options): Formatted {
  const parsed = parseChapters(input);
  if (parsed.chapters.length === 0) throw new ToolError(s.noChapters);
  const length = parseVideoLength(options.videoLength);
  const problems: string[] = [];
  const style = options.style;

  const written = parsed.chapters;
  const chapters = options.sort ? [...written].sort((a, b) => a.seconds - b.seconds) : [...written];
  if (options.addIntro && chapters[0] && chapters[0].seconds > 0) {
    chapters.unshift({ seconds: 0, title: cleanTitle(options.introTitle) || s.defaultIntroTitle });
  }

  const withHours = chapters.some((chapter) => chapter.seconds >= 3600);
  const time = (seconds: number) => formatTime(seconds, style, withHours);

  if (chapters.length < 3) problems.push(s.fewerThanThree(chapters.length));
  const first = chapters[0];
  if (first && first.seconds !== 0) problems.push(s.notFromZero(time(first.seconds)));

  chapters.forEach((chapter, index) => {
    const next = chapters[index + 1];
    if (!chapter.title) problems.push(s.noTitle(time(chapter.seconds)));
    if (next) {
      if (next.seconds === chapter.seconds) problems.push(s.duplicate(time(chapter.seconds)));
      else if (next.seconds < chapter.seconds) problems.push(s.outOfOrder(time(next.seconds)));
      else if (next.seconds - chapter.seconds < options.minSeconds) {
        problems.push(
          s.tooShort(time(chapter.seconds), next.seconds - chapter.seconds, options.minSeconds),
        );
      }
    }
    if (length === null) return;
    if (chapter.seconds >= length) {
      problems.push(s.pastEnd(time(chapter.seconds), formatTime(length, 'short')));
    } else if (!next && length - chapter.seconds < options.minSeconds) {
      problems.push(
        s.tooShort(time(chapter.seconds), length - chapter.seconds, options.minSeconds),
      );
    }
  });

  const separator = SEPARATORS[options.separator];
  const output = chapters
    .map(
      (chapter) => code`${time(chapter.seconds)}${chapter.title ? separator : ''}${chapter.title}`,
    )
    .join('\n');
  return { output, chapters, problems, skipped: parsed.skipped };
}

export function transform(
  input: string,
  options: Options,
): { output: string; notice: { tone: 'ok' | 'warn'; text: string } } {
  const result = formatChapters(input, options);
  const notes = [...result.problems];
  if (result.skipped > 0) notes.push(s.skipped(result.skipped));
  return {
    output: result.output,
    notice:
      result.problems.length > 0
        ? { tone: 'warn', text: notes.join(' ') }
        : {
            tone: 'ok',
            text: [s.ready(result.chapters.length), ...notes].join(' '),
          },
  };
}
