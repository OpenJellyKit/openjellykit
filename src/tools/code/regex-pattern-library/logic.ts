import { findMatches } from '@/engines/regex-run';
import type { Readout, ReadoutSection, ReadoutSegment } from '@/lib/readout';
import type { Options } from './options';
import { s } from './strings';

export type PatternId = Options['pattern'];

export type LibraryPattern = {
  source: string;
  /** Flags other than g, which finding adds. */
  flags: string;
  name: string;
  matches: string;
  limits: string;
};

// eslint-disable-next-line toolbox/no-hardcoded-strings -- a regular expression, not language
const LABEL = String.raw`[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?`;
const OCTET = String.raw`(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)`;
const CA_LETTER = String.raw`[ABCEGHJ-NPRSTV-Z]`;

/** Our own patterns, written without lookbehind (older Safari lacks it) and with bounded backtracking. */
export const PATTERNS: Readonly<Record<PatternId, LibraryPattern>> = {
  email: {
    // The local part is capped at 64 characters, the most an address may have (RFC 5321). With
    // `+` instead, every start inside a long run of such characters rescanned the rest of the
    // run looking for an @, so the time grew with the square of the text's length.
    // eslint-disable-next-line toolbox/no-hardcoded-strings -- a regular expression, not language
    source: String.raw`\b[A-Za-z0-9._%+-]{1,64}@${LABEL}(?:\.${LABEL})*\.[A-Za-z]{2,63}\b`,
    flags: '',
    name: s.emailName,
    matches: s.emailMatches,
    limits: s.emailLimits,
  },
  url: {
    // The lookahead stops a host it does not accept (user@, user:pass@, non-ASCII) yielding a stub.
    source: String.raw`\bhttps?:\/\/[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*(?::\d{1,5})?(?!\.?[A-Za-z0-9@\u0080-￿-]|:[^\s/@]*@)(?:[/?#](?:[^\s<>"']*[^\s<>"'.,;:!?)\]])?)?`,
    flags: 'i',
    name: s.urlName,
    matches: s.urlMatches,
    limits: s.urlLimits,
  },
  ipv4: {
    source: String.raw`\b${OCTET}(?:\.${OCTET}){3}\b`,
    flags: '',
    name: s.ipv4Name,
    matches: s.ipv4Matches,
    limits: s.ipv4Limits,
  },
  isoDate: {
    source: String.raw`\b\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])\b`,
    flags: '',
    name: s.isoDateName,
    matches: s.isoDateMatches,
    limits: s.isoDateLimits,
  },
  time: {
    source: String.raw`\b(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?\b`,
    flags: '',
    name: s.timeName,
    matches: s.timeMatches,
    limits: s.timeLimits,
  },
  hexColor: {
    source: String.raw`#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b`,
    flags: 'i',
    name: s.hexColorName,
    matches: s.hexColorMatches,
    limits: s.hexColorLimits,
  },
  uuid: {
    source: String.raw`\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b`,
    flags: 'i',
    name: s.uuidName,
    matches: s.uuidMatches,
    limits: s.uuidLimits,
  },
  e164: {
    source: String.raw`\+[1-9]\d{6,14}\b`,
    flags: '',
    name: s.e164Name,
    matches: s.e164Matches,
    limits: s.e164Limits,
  },
  usZip: {
    source: String.raw`\b\d{5}(?:-\d{4})?\b`,
    flags: '',
    name: s.usZipName,
    matches: s.usZipMatches,
    limits: s.usZipLimits,
  },
  ukPostcode: {
    // eslint-disable-next-line toolbox/no-hardcoded-strings -- a regular expression, not language
    source: String.raw`\b(?:[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}|GIR ?0AA)\b`,
    flags: 'i',
    name: s.ukPostcodeName,
    matches: s.ukPostcodeMatches,
    limits: s.ukPostcodeLimits,
  },
  caPostal: {
    // eslint-disable-next-line toolbox/no-hardcoded-strings -- a regular expression, not language
    source: String.raw`\b[ABCEGHJ-NPRSTVXY]\d${CA_LETTER} ?\d${CA_LETTER}\d\b`,
    flags: 'i',
    name: s.caPostalName,
    matches: s.caPostalMatches,
    limits: s.caPostalLimits,
  },
};

/** Whether the whole value is one match of the pattern. */
export function isWholeMatch(id: PatternId, value: string): boolean {
  const pattern = PATTERNS[id];
  return new RegExp(`^(?:${pattern.source})$`, pattern.flags).test(value);
}

/** Every match of the pattern in a text. */
export function findIn(id: PatternId, text: string, limit = Infinity) {
  const pattern = PATTERNS[id];
  return findMatches(new RegExp(pattern.source, `g${pattern.flags}`), text, limit);
}

const TABLE_ROWS = 200;
const LINE_ROWS = 500;
const HIGHLIGHT_LIMIT = 100_000;

function describe(id: PatternId): ReadoutSection[] {
  const pattern = PATTERNS[id];
  return [
    {
      kind: 'rows',
      title: pattern.name,
      rows: [
        { label: s.regex, value: pattern.source, mono: true, copy: true },
        {
          label: s.literal,
          value: `/${pattern.source}/${pattern.flags}`,
          mono: true,
          copy: true,
        },
        { label: s.flags, value: pattern.flags || s.noFlags, mono: true },
        { label: s.matches, value: pattern.matches },
        { label: s.limits, value: pattern.limits },
      ],
    },
  ];
}

function inspectFind(id: PatternId, text: string): Readout {
  const { matches } = findIn(id, text);
  const sections: ReadoutSection[] = [];
  if (matches.length > 0) {
    if (text.length <= HIGHLIGHT_LIMIT) {
      const segments: ReadoutSegment[] = [];
      let cursor = 0;
      for (const match of matches) {
        if (match.index > cursor) segments.push({ text: text.slice(cursor, match.index) });
        segments.push({ text: match.text, tone: 'hit' });
        cursor = match.index + match.text.length;
      }
      if (cursor < text.length) segments.push({ text: text.slice(cursor) });
      sections.push({ kind: 'segments', title: s.matchesInContext, segments });
    } else {
      sections.push({ kind: 'note', tone: 'info', text: s.textTooLongToHighlight });
    }
    sections.push({
      kind: 'table',
      title: matches.length > TABLE_ROWS ? s.firstMatches(TABLE_ROWS) : s.allMatches,
      columns: ['#', s.position, s.match],
      rows: matches
        .slice(0, TABLE_ROWS)
        .map((match, index) => [String(index + 1), String(match.index), match.text]),
      numeric: [0, 1],
    });
  }
  return {
    summary:
      matches.length === 0
        ? { tone: 'warn', text: s.noMatches }
        : { tone: 'ok', text: s.found(matches.length) },
    sections: [...sections, ...describe(id)],
  };
}

function inspectLines(id: PatternId, text: string): Readout {
  const lines = text
    .split(/\r?\n/)
    .map((value, index) => ({ value, number: index + 1 }))
    .filter((line) => line.value.trim() !== '');
  if (lines.length === 0) {
    return { summary: { tone: 'warn', text: s.noLines }, sections: describe(id) };
  }
  const results = lines.map((line) => ({ ...line, ok: isWholeMatch(id, line.value) }));
  const valid = results.filter((line) => line.ok).length;
  return {
    summary: {
      tone: valid === results.length ? 'ok' : 'warn',
      text: s.linesValid(valid, results.length),
    },
    sections: [
      {
        kind: 'table',
        title: results.length > LINE_ROWS ? s.firstLines(LINE_ROWS) : s.allLines,
        columns: [s.line, s.value, s.result],
        rows: results
          .slice(0, LINE_ROWS)
          .map((line) => [String(line.number), line.value, line.ok ? s.valid : s.invalid]),
        numeric: [0],
      },
      ...describe(id),
    ],
  };
}

export function inspectText(text: string, options: Options): Readout {
  return options.mode === 'lines'
    ? inspectLines(options.pattern, text)
    : inspectFind(options.pattern, text);
}
