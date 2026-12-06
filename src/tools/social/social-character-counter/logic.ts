import { graphemeLength, xLength, type Counting } from '@/engines/post-length';
import { formatNumber } from '@/lib/format';
import type { Readout } from '@/lib/readout';
import { s } from './strings';

/** When the limits below were last checked against the platforms' own help pages. */
export const LIMITS_CHECKED = '2026-12';

type Measure = Counting | 'hashtags';

export type PlatformLimit = {
  label: string;
  limit: number;
  measure: Measure;
  /** A guideline rather than a hard limit: text over it is shortened, not refused. */
  soft?: boolean;
};

/** Platform limits, versioned by LIMITS_CHECKED. Revise both together. */
export const LIMITS: readonly PlatformLimit[] = [
  { label: s.xPost, limit: 280, measure: 'x' },
  { label: s.threadsPost, limit: 500, measure: 'graphemes' },
  { label: s.blueskyPost, limit: 300, measure: 'graphemes' },
  { label: s.instagramCaption, limit: 2200, measure: 'graphemes' },
  { label: s.instagramHashtags, limit: 30, measure: 'hashtags' },
  { label: s.instagramBio, limit: 150, measure: 'graphemes' },
  { label: s.linkedinPost, limit: 3000, measure: 'graphemes' },
  { label: s.linkedinHeadline, limit: 220, measure: 'graphemes' },
  { label: s.tiktokCaption, limit: 4000, measure: 'graphemes' },
  { label: s.youtubeTitle, limit: 100, measure: 'graphemes' },
  { label: s.youtubeDescription, limit: 5000, measure: 'graphemes' },
  { label: s.pinterestDescription, limit: 500, measure: 'graphemes' },
  { label: s.metaDescription, limit: 160, measure: 'graphemes', soft: true },
];

const HASHTAG = /(^|[^\p{L}\p{N}\p{M}_&#])#([\p{L}\p{N}\p{M}_]+)/gu;
const DIGITS_ONLY = /^\p{N}+$/u;

/** Hashtags as the networks link them: a # then letters, digits or underscores, not all digits. */
export function countHashtags(text: string): number {
  let count = 0;
  for (const match of text.matchAll(HASHTAG)) {
    if (!DIGITS_ONLY.test(match[2] ?? '')) count += 1;
  }
  return count;
}

export function countWords(text: string): number {
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    let count = 0;
    for (const part of new Intl.Segmenter(undefined, { granularity: 'word' }).segment(text)) {
      if (part.isWordLike) count += 1;
    }
    return count;
  }
  return text.split(/\s+/u).filter(Boolean).length;
}

// GSM 03.38: the default alphabet (escape excluded) and the extension table.
const GSM_BASIC = new Set(
  '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà',
);
const GSM_EXTENDED = new Set('\f^{}\\[~]|€');

export type SmsInfo = {
  encoding: 'gsm' | 'ucs2';
  /** Septets for GSM-7, UTF-16 code units for UCS-2. */
  units: number;
  segments: number;
  singleLimit: number;
  multiLimit: number;
  /** Units left before another segment is needed. */
  leftInLast: number;
  /** Characters that forced UCS-2, in order of first appearance. */
  nonGsm: string[];
  /** GSM extension characters used, which take two septets each. */
  extended: string[];
};

/** How a text is sent as SMS: its encoding, and how many segments it is split into. */
export function smsInfo(text: string): SmsInfo {
  // Sets keep insertion order; an array lookup per character froze on long CJK text.
  const nonGsmSeen = new Set<string>();
  const extendedSeen = new Set<string>();
  for (const char of text) {
    if (GSM_BASIC.has(char)) continue;
    if (GSM_EXTENDED.has(char)) extendedSeen.add(char);
    else nonGsmSeen.add(char);
  }
  const nonGsm = [...nonGsmSeen];
  const extended = [...extendedSeen];

  const gsm = nonGsm.length === 0;
  const sizes: number[] = [];
  for (const char of text) {
    if (gsm) sizes.push(GSM_EXTENDED.has(char) ? 2 : 1);
    else sizes.push(char.length);
  }
  const singleLimit = gsm ? 160 : 70;
  const multiLimit = gsm ? 153 : 67;
  const units = sizes.reduce((sum, size) => sum + size, 0);

  if (units === 0) {
    return {
      encoding: 'gsm',
      units: 0,
      segments: 0,
      singleLimit,
      multiLimit,
      leftInLast: singleLimit,
      nonGsm,
      extended,
    };
  }
  if (units <= singleLimit) {
    return {
      encoding: gsm ? 'gsm' : 'ucs2',
      units,
      segments: 1,
      singleLimit,
      multiLimit,
      leftInLast: singleLimit - units,
      nonGsm,
      extended,
    };
  }

  // A two-septet escape or a surrogate pair is never split across segments.
  let segments = 1;
  let used = 0;
  for (const size of sizes) {
    if (used + size > multiLimit) {
      segments += 1;
      used = 0;
    }
    used += size;
  }
  return {
    encoding: gsm ? 'gsm' : 'ucs2',
    units,
    segments,
    singleLimit,
    multiLimit,
    leftInLast: multiLimit - used,
    nonGsm,
    extended,
  };
}

export type Counts = {
  characters: number;
  x: number;
  words: number;
  lines: number;
  hashtags: number;
  utf16: number;
};

export function countAll(text: string): Counts {
  return {
    characters: graphemeLength(text),
    x: xLength(text).length,
    words: countWords(text),
    lines: text === '' ? 0 : text.split('\n').length,
    hashtags: countHashtags(text),
    utf16: text.length,
  };
}

function usedFor(measure: Measure, counts: Counts): number {
  if (measure === 'x') return counts.x;
  if (measure === 'hashtags') return counts.hashtags;
  return counts.characters;
}

export type LimitRow = PlatformLimit & { used: number; over: boolean };

export function checkLimits(counts: Counts): LimitRow[] {
  return LIMITS.map((entry) => {
    const used = usedFor(entry.measure, counts);
    return { ...entry, used, over: used > entry.limit };
  });
}

const n = (value: number) => formatNumber(value, 0);

function quoteChars(chars: string[]): string {
  return chars
    .slice(0, 6)
    .map((char) => (char === '\n' ? '↵' : char))
    .map((char) => `“${char}”`)
    .join(' ');
}

export function inspect(text: string): Readout {
  const normalized = text.replace(/\r\n?/gu, '\n');
  const counts = countAll(normalized);
  const rows = checkLimits(counts);
  const sms = smsInfo(normalized);
  const hardOver = rows.filter((row) => row.over && !row.soft).length;

  const smsNotes: Readout['sections'] = [];
  if (sms.encoding === 'ucs2') {
    smsNotes.push({ kind: 'note', tone: 'info', text: s.ucs2Because(quoteChars(sms.nonGsm)) });
  } else if (sms.extended.length > 0) {
    smsNotes.push({ kind: 'note', tone: 'info', text: s.extendedChars(quoteChars(sms.extended)) });
  }

  return {
    summary:
      hardOver === 0
        ? { tone: 'ok', text: s.summaryFits(n(counts.characters)) }
        : { tone: 'warn', text: s.summaryOver(n(counts.characters), hardOver) },
    sections: [
      {
        kind: 'stats',
        title: s.overview,
        stats: [
          { label: s.characters, value: n(counts.characters), hint: s.charactersHint },
          { label: s.xWeighted, value: n(counts.x), hint: s.xWeightedHint },
          { label: s.words, value: n(counts.words) },
          { label: s.lines, value: n(counts.lines) },
          { label: s.hashtags, value: n(counts.hashtags) },
          { label: s.utf16, value: n(counts.utf16), hint: s.utf16Hint },
        ],
      },
      {
        kind: 'table',
        title: s.limitsTitle,
        columns: [s.platform, s.used, s.limit, s.left, s.status],
        numeric: [1, 2, 3],
        rows: rows.map((row) => [
          row.label,
          n(row.used),
          row.soft ? s.guideline(n(row.limit)) : n(row.limit),
          n(row.limit - row.used),
          row.over ? (row.soft ? s.mayBeCut : s.overBy(n(row.used - row.limit))) : s.fits,
        ]),
      },
      {
        kind: 'rows',
        title: s.smsTitle,
        rows: [
          { label: s.smsEncoding, value: sms.encoding === 'gsm' ? s.gsm : s.ucs2 },
          {
            label: s.smsUnits,
            value: sms.encoding === 'gsm' ? s.septets(sms.units) : s.codeUnits(sms.units),
          },
          { label: s.segments, value: s.segmentsValue(sms.segments) },
          { label: s.perSegment, value: s.perSegmentValue(sms.singleLimit, sms.multiLimit) },
          { label: s.leftInSegment, value: n(sms.leftInLast) },
        ],
      },
      ...smsNotes,
      { kind: 'note', tone: 'neutral', text: s.limitsAsOf(LIMITS_CHECKED) },
    ],
  };
}
