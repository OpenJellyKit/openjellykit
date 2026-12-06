import { formatNumber } from '@/lib/format';
import { lazyLib } from '@/lib/lazy';
import type { Readout, ReadoutSection, Tone } from '@/lib/readout';
import { charCount } from '@/lib/text';
import { s } from './strings';

/** The checker analyses at most this many characters; it ignores the rest. */
export const MAX_ANALYSED = 256;

export type CrackSeconds = {
  onlineThrottled: number;
  onlineFast: number;
  offlineSlow: number;
  offlineFast: number;
};

export type PatternMatch = {
  pattern: string;
  token: string;
  dictionaryName?: string;
  matchedWord?: string;
  rank?: number;
  reversed?: boolean;
  l33t?: boolean;
  regexName?: string;
};

/** What the readout needs from a strength check, independent of the library's types. */
export type Strength = {
  score: number;
  guessesLog10: number;
  crack: CrackSeconds;
  warning: string | null;
  suggestions: string[];
  sequence: PatternMatch[];
  length: number;
  /** True when the password ran past what the checker analyses. */
  truncated: boolean;
};

/*
 * The dictionaries are about a megabyte, so they load only when the first
 * password is checked, and only once.
 */
const loadChecker = lazyLib(async () => {
  const [{ ZxcvbnFactory }, common, english] = await Promise.all([
    import('@zxcvbn-ts/core'),
    import('@zxcvbn-ts/language-common'),
    import('@zxcvbn-ts/language-en'),
  ]);
  return new ZxcvbnFactory({
    dictionary: { ...common.dictionary, ...english.dictionary },
    graphs: common.adjacencyGraphs,
    translations: english.translations,
    maxLength: MAX_ANALYSED,
  });
});

/** Splits the "words about you" field into the words the checker should treat as known. */
export function knownWords(text: string): string[] {
  return [
    ...new Set(
      text
        .split(/[\s,;]+/)
        .map((word) => word.trim().toLowerCase())
        .filter(Boolean),
    ),
  ].slice(0, 100);
}

export async function checkPassword(password: string, known: string[] = []): Promise<Strength> {
  const checker = await loadChecker();
  const result = checker.check(password, known);
  return {
    score: result.score,
    guessesLog10: result.guessesLog10,
    crack: {
      onlineThrottled: result.crackTimes.onlineThrottlingXPerHour.seconds,
      onlineFast: result.crackTimes.onlineNoThrottlingXPerSecond.seconds,
      offlineSlow: result.crackTimes.offlineSlowHashingXPerSecond.seconds,
      offlineFast: result.crackTimes.offlineFastHashingXPerSecond.seconds,
    },
    warning: result.feedback.warning,
    suggestions: result.feedback.suggestions,
    sequence: result.sequence.map((match) => ({
      pattern: String(match.pattern),
      token: match.token,
      dictionaryName: typeof match.dictionaryName === 'string' ? match.dictionaryName : undefined,
      matchedWord: typeof match.matchedWord === 'string' ? match.matchedWord : undefined,
      rank: typeof match.rank === 'number' ? match.rank : undefined,
      reversed: match.reversed === true,
      l33t: match.l33t === true,
      regexName: typeof match.regexName === 'string' ? match.regexName : undefined,
    })),
    length: charCount(password),
    // The checker counts UTF-16 code units, not characters.
    truncated: password.length > MAX_ANALYSED,
  };
}

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const MONTH = 30 * DAY;
const YEAR = 365 * DAY;
const CENTURY = 100 * YEAR;

/** A duration in seconds, in the largest whole unit that fits. */
export function humanTime(seconds: number): string {
  if (!(seconds >= 1)) return s.instantly;
  if (seconds < MINUTE) return s.seconds(Math.round(seconds));
  if (seconds < HOUR) return s.minutes(Math.round(seconds / MINUTE));
  if (seconds < DAY) return s.hours(Math.round(seconds / HOUR));
  if (seconds < MONTH) return s.days(Math.round(seconds / DAY));
  if (seconds < YEAR) return s.months(Math.round(seconds / MONTH));
  if (seconds < CENTURY) return s.years(Math.round(seconds / YEAR));
  return s.centuries;
}

const LABELS = [s.veryWeak, s.weak, s.fair, s.strong, s.veryStrong] as const;

export function scoreLabel(score: number): string {
  return LABELS[Math.max(0, Math.min(4, Math.round(score)))] ?? s.veryWeak;
}

function scoreTone(score: number): Tone {
  if (score <= 1) return 'danger';
  if (score === 2) return 'warn';
  return 'ok';
}

function kindOf(match: PatternMatch): string {
  switch (match.pattern) {
    case 'dictionary': {
      const list = match.dictionaryName ?? '';
      if (list.startsWith('passwords')) return s.commonPassword;
      if (list === 'userInputs') return s.yourWord;
      if (list.startsWith('firstnames') || list.startsWith('lastnames')) return s.name;
      return s.word;
    }
    case 'wordSequence':
      return match.dictionaryName === 'userInputs' ? s.yourWord : s.wordRun;
    case 'spatial':
      return s.keyboard;
    case 'repeat':
      return s.repeat;
    case 'sequence':
      return s.sequence;
    case 'date':
      return s.date;
    case 'regex':
      return match.regexName === 'recentYear' ? s.year : s.other;
    case 'bruteforce':
      return s.random;
    case 'separator':
      return s.separator;
    default:
      return s.other;
  }
}

function detailOf(match: PatternMatch): string {
  if (match.pattern !== 'dictionary') return '';
  const parts: string[] = [];
  if (match.matchedWord && match.matchedWord !== match.token.toLowerCase()) {
    parts.push(s.matched(match.matchedWord));
  }
  if (match.dictionaryName?.startsWith('passwords') && match.rank) {
    parts.push(s.rankedCommon(formatNumber(match.rank, 0)));
  }
  if (match.reversed) parts.push(s.reversed);
  if (match.l33t) parts.push(s.leet);
  return parts.join('; ');
}

export function strengthReadout(strength: Strength): Readout {
  const label = scoreLabel(strength.score);
  const bits = strength.guessesLog10 * Math.log2(10);
  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        { label: s.score, value: label, hint: s.scoreOutOf(strength.score) },
        {
          label: s.guesses,
          value: s.guessesPower(formatNumber(strength.guessesLog10, 1)),
        },
        { label: s.bits, value: s.bitsValue(formatNumber(bits, 0)) },
        { label: s.length, value: s.characters(strength.length) },
      ],
    },
  ];
  if (strength.warning) sections.push({ kind: 'note', tone: 'warn', text: strength.warning });
  for (const suggestion of strength.suggestions) {
    sections.push({ kind: 'note', tone: 'info', text: suggestion });
  }
  sections.push({
    kind: 'rows',
    title: s.crackTimes,
    rows: [
      {
        label: s.onlineThrottled,
        value: humanTime(strength.crack.onlineThrottled),
        hint: s.onlineThrottledHint,
      },
      { label: s.onlineFast, value: humanTime(strength.crack.onlineFast), hint: s.onlineFastHint },
      {
        label: s.offlineSlow,
        value: humanTime(strength.crack.offlineSlow),
        hint: s.offlineSlowHint,
      },
      {
        label: s.offlineFast,
        value: humanTime(strength.crack.offlineFast),
        hint: s.offlineFastHint,
      },
    ],
  });
  if (strength.sequence.length > 0) {
    sections.push({
      kind: 'table',
      title: s.patterns,
      columns: [s.part, s.kind, s.detail],
      rows: strength.sequence.map((match) => [match.token, kindOf(match), detailOf(match)]),
    });
  }
  if (strength.truncated) {
    sections.push({ kind: 'note', tone: 'info', text: s.lengthNote(MAX_ANALYSED) });
  }
  sections.push({ kind: 'note', tone: 'neutral', text: s.privacy });
  return {
    summary: {
      tone: scoreTone(strength.score),
      text: s.verdict(label, humanTime(strength.crack.offlineFast)),
    },
    sections,
  };
}
