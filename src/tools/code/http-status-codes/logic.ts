import type { Readout, ReadoutSection } from '@/lib/readout';
import { code } from '@/lib/strings';
import type { Inputs } from './options';
import { s } from './strings';

/** Each code and the specification that defines it. The words for each live in strings.ts. */
const CODES: readonly [number, string][] = [
  [100, 'RFC 9110 §15.2.1'],
  [101, 'RFC 9110 §15.2.2'],
  [102, 'RFC 2518 §10.1'],
  [103, 'RFC 8297'],
  [200, 'RFC 9110 §15.3.1'],
  [201, 'RFC 9110 §15.3.2'],
  [202, 'RFC 9110 §15.3.3'],
  [203, 'RFC 9110 §15.3.4'],
  [204, 'RFC 9110 §15.3.5'],
  [205, 'RFC 9110 §15.3.6'],
  [206, 'RFC 9110 §15.3.7'],
  [207, 'RFC 4918 §11.1'],
  [208, 'RFC 5842 §7.1'],
  [226, 'RFC 3229 §10.4.1'],
  [300, 'RFC 9110 §15.4.1'],
  [301, 'RFC 9110 §15.4.2'],
  [302, 'RFC 9110 §15.4.3'],
  [303, 'RFC 9110 §15.4.4'],
  [304, 'RFC 9110 §15.4.5'],
  [305, 'RFC 9110 §15.4.6'],
  [307, 'RFC 9110 §15.4.8'],
  [308, 'RFC 9110 §15.4.9'],
  [400, 'RFC 9110 §15.5.1'],
  [401, 'RFC 9110 §15.5.2'],
  [402, 'RFC 9110 §15.5.3'],
  [403, 'RFC 9110 §15.5.4'],
  [404, 'RFC 9110 §15.5.5'],
  [405, 'RFC 9110 §15.5.6'],
  [406, 'RFC 9110 §15.5.7'],
  [407, 'RFC 9110 §15.5.8'],
  [408, 'RFC 9110 §15.5.9'],
  [409, 'RFC 9110 §15.5.10'],
  [410, 'RFC 9110 §15.5.11'],
  [411, 'RFC 9110 §15.5.12'],
  [412, 'RFC 9110 §15.5.13'],
  [413, 'RFC 9110 §15.5.14'],
  [414, 'RFC 9110 §15.5.15'],
  [415, 'RFC 9110 §15.5.16'],
  [416, 'RFC 9110 §15.5.17'],
  [417, 'RFC 9110 §15.5.18'],
  [418, 'RFC 9110 §15.5.19'],
  [421, 'RFC 9110 §15.5.20'],
  [422, 'RFC 9110 §15.5.21'],
  [423, 'RFC 4918 §11.3'],
  [424, 'RFC 4918 §11.4'],
  [425, 'RFC 8470 §5.2'],
  [426, 'RFC 9110 §15.5.22'],
  [428, 'RFC 6585 §3'],
  [429, 'RFC 6585 §4'],
  [431, 'RFC 6585 §5'],
  [451, 'RFC 7725'],
  [500, 'RFC 9110 §15.6.1'],
  [501, 'RFC 9110 §15.6.2'],
  [502, 'RFC 9110 §15.6.3'],
  [503, 'RFC 9110 §15.6.4'],
  [504, 'RFC 9110 §15.6.5'],
  [505, 'RFC 9110 §15.6.6'],
  [506, 'RFC 2295 §8.1'],
  [507, 'RFC 4918 §11.5'],
  [508, 'RFC 5842 §7.2'],
  [510, 'RFC 2774 §7'],
  [511, 'RFC 6585 §6'],
];

export type StatusCode = {
  code: number;
  name: string;
  meaning: string;
  use: string;
  causes: string;
  spec: string;
};

function word(prefix: 'n' | 'm' | 'u' | 'c', status: number): string {
  const value = s[code`${prefix}${status}` as keyof typeof s];
  return typeof value === 'string' ? value : '';
}

/** Every code, read from the strings table each time so a change of language applies. */
export function statusCodes(): StatusCode[] {
  return CODES.map(([status, spec]) => ({
    code: status,
    name: word('n', status),
    meaning: word('m', status),
    use: word('u', status),
    causes: word('c', status),
    spec,
  }));
}

/** At or below this many matches each code gets its full entry; above it, a table. */
export const DETAIL_LIMIT = 12;

export function findCodes(query: string, group: Inputs['group']): StatusCode[] {
  const wanted = query.trim().toLowerCase();
  const classMatch = /^([1-5])xx$/.exec(wanted);
  return statusCodes().filter((entry) => {
    const digits = String(entry.code);
    if (group !== 'all' && digits[0] !== group) return false;
    if (!wanted) return true;
    if (classMatch) return digits[0] === classMatch[1];
    if (/^\d+$/.test(wanted)) return digits.startsWith(wanted);
    const words = wanted.split(/\s+/);
    const haystack = [entry.name, entry.meaning, entry.use, entry.causes, digits]
      .join(' ')
      .toLowerCase();
    return words.every((term) => haystack.includes(term));
  });
}

const CLASS_TEXT: Record<string, () => string> = {
  '1': () => s.classInfo,
  '2': () => s.classSuccess,
  '3': () => s.classRedirect,
  '4': () => s.classClient,
  '5': () => s.classServer,
};

export function lookup(inputs: Inputs): Readout {
  const found = findCodes(inputs.query, inputs.group);
  const total = CODES.length;
  if (found.length === 0) {
    return {
      summary: { tone: 'warn', text: s.noMatch },
      sections: [{ kind: 'note', tone: 'info', text: s.noMatchHint }],
    };
  }
  const summary = { tone: 'neutral' as const, text: s.matches(found.length, total) };
  const sections: ReadoutSection[] = [];
  const classes = new Set(found.map((entry) => String(entry.code)[0] ?? ''));
  const only = classes.size === 1 ? [...classes][0] : undefined;
  if (only) sections.push({ kind: 'note', tone: 'info', text: CLASS_TEXT[only]?.() ?? '' });

  if (found.length > DETAIL_LIMIT) {
    sections.push(
      {
        kind: 'table',
        columns: [s.codeColumn, s.nameColumn, s.meaningColumn],
        rows: found.map((entry) => [String(entry.code), entry.name, entry.meaning]),
      },
      { kind: 'note', tone: 'neutral', text: s.narrowHint },
    );
    return { summary, sections };
  }
  for (const entry of found) {
    sections.push({
      kind: 'rows',
      title: s.title(entry.code, entry.name),
      rows: [
        { label: s.meaning, value: entry.meaning },
        { label: s.use, value: entry.use },
        { label: s.causes, value: entry.causes },
        { label: s.defined, value: entry.spec, mono: true },
      ],
    });
  }
  return { summary, sections };
}
