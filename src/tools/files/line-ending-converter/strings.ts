import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

const STYLE_NAMES = { lf: 'LF', crlf: 'CRLF', cr: 'CR' } as const;
type Style = keyof typeof STYLE_NAMES;

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('files/line-ending-converter', {
  target: 'Convert to',
  lf: 'LF (macOS, Linux)',
  crlf: 'CRLF (Windows)',
  cr: 'CR (classic Mac)',
  action: 'Convert line endings',
  dropTitle: 'Drop text files here',
  reading: 'Reading',
  converting: 'Converting',
  onlyStyle: (style: Style, count: number) =>
    `${STYLE_NAMES[style]} only (${pluralize(count, 'line break')})`,
  mixedStyles: (parts: string) => `Mixed: ${parts}`,
  stylePart: (style: Style, count: number) => `${count} ${STYLE_NAMES[style]}`,
  noBreaks: 'No line breaks',
  alreadyStyle: (name: string, style: Style) =>
    `${name} already uses ${STYLE_NAMES[style]} line endings only, so there is nothing to change.`,
  noBreaksToChange: (name: string) => `${name} has no line breaks, so there is nothing to change.`,
  looksBinary: (name: string) =>
    `${name} does not look like a text file: it contains zero bytes. If it is UTF-16 or UTF-32 text without a byte order mark, add one first.`,
  oddLength: (name: string) =>
    `${name} is marked as UTF-16 or UTF-32, but its length does not fit that encoding, so it may be damaged.`,
});
