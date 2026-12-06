import type { Readout } from '@/lib/readout';
import { s } from './strings';

/*
 * Words per minute follow the usual convention: a "word" is five characters,
 * spaces and punctuation included. The headline speed counts only characters
 * that match the text; the raw speed counts every character typed. Accuracy
 * counts keys: a wrong key stays a mistake after it has been corrected.
 */

export const CHARS_PER_WORD = 5;

/** The built-in passages, in order. */
export function passages(): string[] {
  return [
    s.passage1,
    s.passage2,
    s.passage3,
    s.passage4,
    s.passage5,
    s.passage6,
    s.passage7,
    s.passage8,
  ];
}

const TYPOGRAPHY: [RegExp, string][] = [
  [/[\u2018\u2019\u201a\u201b\u2032]/g, "'"],
  [/[\u201c\u201d\u201e\u201f\u2033]/g, '"'],
  [/[\u2010-\u2015\u2212]/g, '-'],
  [/\u2026/g, '...'],
  [/[\u00a0\u2007\u202f]/g, ' '],
];

/**
 * Typographic quotes, dashes and ellipses as the plain keys that type them.
 * Phones turn ' into ’ as you type, so typed text is normalised the same way.
 */
export function plainKeys(text: string): string {
  return TYPOGRAPHY.reduce((value, [pattern, plain]) => value.replace(pattern, plain), text);
}

/** Practice text as one line: whitespace runs become single spaces. */
export function practiceText(text: string): string {
  return plainKeys(text).replace(/\s+/g, ' ').trim();
}

/**
 * The passages from `start` on, joined until there are at least `minWords`
 * words or every passage has been used once.
 */
export function buildText(list: readonly string[], start: number, minWords: number): string {
  const count = list.length;
  if (count === 0) return '';
  const first = ((Math.floor(start) % count) + count) % count;
  const parts: string[] = [];
  let words = 0;
  for (let i = 0; i < count && (parts.length === 0 || words < minWords); i += 1) {
    const passage = practiceText(list[(first + i) % count] ?? '');
    parts.push(passage);
    words += passage.split(' ').length;
  }
  return parts.join(' ');
}

/** Enough words that a fast typist does not run out: 200 words per minute. */
export function wordsFor(durationSeconds: number): number {
  return Math.ceil((durationSeconds / 60) * 200);
}

export type CharState = 'correct' | 'wrong' | 'pending';
export type Segment = { text: string; state: CharState; current: boolean };

/** The text in runs of correct, wrong and untyped characters; the next character is its own run. */
export function segmentsOf(target: string, typed: string): Segment[] {
  const want = Array.from(target);
  const got = Array.from(typed);
  const segments: Segment[] = [];
  want.forEach((char, i) => {
    const typedChar = got[i];
    const state: CharState =
      typedChar === undefined ? 'pending' : typedChar === char ? 'correct' : 'wrong';
    const current = i === got.length;
    const last = segments.at(-1);
    if (last && last.state === state && !last.current && !current) last.text += char;
    else segments.push({ text: char, state, current });
  });
  return segments;
}

/**
 * The keys behind a change of the typed text: characters added after the
 * part that stayed the same, and how many of those did not match the text.
 */
export function keysTyped(
  before: string,
  after: string,
  target: string,
): { keys: number; mistakes: number } {
  const old = Array.from(before);
  const now = Array.from(after);
  const want = Array.from(target);
  let same = 0;
  while (same < old.length && same < now.length && old[same] === now[same]) same += 1;
  let mistakes = 0;
  for (let i = same; i < now.length; i += 1) if (now[i] !== want[i]) mistakes += 1;
  return { keys: now.length - same, mistakes };
}

/** Typed text cut to the length of the target, in characters. */
export function clampTyped(typed: string, target: string): string {
  const chars = Array.from(plainKeys(typed));
  const limit = Array.from(target).length;
  return chars.length > limit ? chars.slice(0, limit).join('') : chars.join('');
}

export type Score = {
  netWpm: number;
  grossWpm: number;
  /** Percent of keys right the first time, or null when no key was pressed. */
  accuracy: number | null;
  correct: number;
  wrong: number;
  keys: number;
  mistakes: number;
  seconds: number;
};

export function score(input: {
  target: string;
  typed: string;
  elapsedMs: number;
  keys: number;
  mistakes: number;
}): Score {
  const want = Array.from(input.target);
  const got = Array.from(input.typed);
  let correct = 0;
  got.forEach((char, i) => {
    if (char === want[i]) correct += 1;
  });
  const seconds = Math.max(0, input.elapsedMs) / 1000;
  const minutes = seconds / 60;
  const perMinute = (chars: number) => (minutes > 0 ? chars / CHARS_PER_WORD / minutes : 0);
  const keys = Math.max(0, input.keys);
  const mistakes = Math.min(Math.max(0, input.mistakes), keys);
  return {
    netWpm: perMinute(correct),
    grossWpm: perMinute(got.length),
    accuracy: keys > 0 ? ((keys - mistakes) / keys) * 100 : null,
    correct,
    wrong: got.length - correct,
    keys,
    mistakes,
    seconds,
  };
}

/** The finished test, and the session's earlier runs (oldest first), as a readout. */
export function resultReadout(result: Score, history: readonly Score[]): Readout {
  const accuracy = result.accuracy === null ? s.dash : s.percent(result.accuracy);
  const readout: Readout = {
    summary:
      result.accuracy === null
        ? { tone: 'info', text: s.summaryNoKeys }
        : { tone: 'ok', text: s.summary(Math.round(result.netWpm), accuracy) },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.netWpm, value: s.wpm(result.netWpm), hint: s.netWpmHint },
          { label: s.grossWpm, value: s.wpm(result.grossWpm), hint: s.grossWpmHint },
          { label: s.accuracy, value: accuracy, hint: s.accuracyHint },
          { label: s.mistakes, value: s.mistakeCount(result.mistakes) },
          { label: s.time, value: s.secondsValue(result.seconds) },
        ],
      },
    ],
  };
  if (history.length > 0) {
    readout.sections.push(
      {
        kind: 'table',
        title: s.historyTitle,
        columns: [s.run, s.wpmColumn, s.accuracyColumn, s.timeColumn],
        rows: history.map((run, i) => [
          String(i + 1),
          s.wpm(run.netWpm),
          run.accuracy === null ? s.dash : s.percent(run.accuracy),
          s.secondsValue(run.seconds),
        ]),
        numeric: [0, 1, 2, 3],
      },
      { kind: 'note', tone: 'info', text: s.historyNote },
    );
  }
  return readout;
}
