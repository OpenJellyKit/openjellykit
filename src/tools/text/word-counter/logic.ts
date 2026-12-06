import { formatDuration, formatNumber } from '@/lib/format';
import type { Readout } from '@/lib/readout';
import { s } from './strings';

export type TextMetrics = {
  words: number;
  characters: number;
  charactersNoSpaces: number;
  sentences: number;
  paragraphs: number;
  lines: number;
  averageWordLength: number;
  longestWord: string;
  readingSeconds: number;
  speakingSeconds: number;
};

export const READING_WPM = 230;
export const SPEAKING_WPM = 140;

type Granularity = 'word' | 'grapheme' | 'sentence';

const segmenters = new Map<Granularity, Intl.Segmenter>();

/**
 * The segmenter for one granularity, or null where the browser has none.
 * Building a segmenter costs far more than running one on a word, so each is
 * built on first use and then kept.
 */
function segmenterFor(granularity: Granularity): Intl.Segmenter | null {
  if (typeof Intl === 'undefined' || !('Segmenter' in Intl)) return null;
  let segmenter = segmenters.get(granularity);
  if (!segmenter) {
    segmenter = new Intl.Segmenter(undefined, { granularity });
    segmenters.set(granularity, segmenter);
  }
  return segmenter;
}

/** Words in reading order. Hyphenated compounds and contractions stay whole. */
export function extractWords(text: string): string[] {
  const segmenter = segmenterFor('word');
  if (segmenter) {
    const words: string[] = [];
    let pending = '';
    let joiner = '';
    for (const part of segmenter.segment(text)) {
      if (part.isWordLike) {
        if (pending && joiner) {
          pending += joiner + part.segment;
        } else {
          if (pending) words.push(pending);
          pending = part.segment;
        }
        joiner = '';
      } else if (pending && !joiner && /^[-‐‑'’]$/.test(part.segment)) {
        // A single hyphen or apostrophe directly between two words joins them.
        joiner = part.segment;
      } else {
        if (pending) words.push(pending);
        pending = '';
        joiner = '';
      }
    }
    if (pending) words.push(pending);
    return words;
  }
  return text.match(/[\p{L}\p{N}]+(?:[-'’][\p{L}\p{N}]+)*/gu) ?? [];
}

function graphemeCount(text: string): number {
  const segmenter = segmenterFor('grapheme');
  if (segmenter) {
    let count = 0;
    for (const _ of segmenter.segment(text)) count += 1;
    return count;
  }
  return [...text].length;
}

export function countSentences(text: string): number {
  if (!text.trim()) return 0;
  const segmenter = segmenterFor('sentence');
  if (segmenter) {
    let count = 0;
    for (const part of segmenter.segment(text)) {
      if (/[\p{L}\p{N}]/u.test(part.segment)) count += 1;
    }
    return count;
  }
  return text.split(/[.!?…]+(?:\s+|$)/).filter((part) => /[\p{L}\p{N}]/u.test(part)).length;
}

export function measureText(text: string): TextMetrics {
  return measure(text, extractWords(text));
}

function measure(text: string, words: string[]): TextMetrics {
  let letters = 0;
  let longestWord = '';
  let longestLength = 0;
  for (const word of words) {
    const length = graphemeCount(word);
    letters += length;
    if (length > longestLength) {
      longestWord = word;
      longestLength = length;
    }
  }
  return {
    words: words.length,
    characters: graphemeCount(text),
    charactersNoSpaces: graphemeCount(text.replace(/\s+/gu, '')),
    sentences: countSentences(text),
    paragraphs: text.split(/\n\s*\n/).filter((block) => block.trim()).length,
    lines: text ? text.split('\n').length : 0,
    averageWordLength: words.length ? letters / words.length : 0,
    longestWord,
    readingSeconds: (words.length / READING_WPM) * 60,
    speakingSeconds: (words.length / SPEAKING_WPM) * 60,
  };
}

const COMMON_WORDS = new Set(s.aAboutAfterAll.split(/\s+/).filter(Boolean));

export type WordFrequency = { word: string; count: number; share: number };

/** The most frequent words, most frequent first, ties in alphabetical order. */
export function topWords(
  text: string,
  options: { limit?: number; includeCommon?: boolean } = {},
): WordFrequency[] {
  return rank(extractWords(text), options);
}

function rank(
  words: string[],
  options: { limit?: number; includeCommon?: boolean },
): WordFrequency[] {
  const { limit = 10, includeCommon = false } = options;
  const counts = new Map<string, number>();
  let total = 0;
  for (const raw of words) {
    const word = raw.toLocaleLowerCase();
    total += 1;
    if (!includeCommon && COMMON_WORDS.has(word)) continue;
    if (!/\p{L}/u.test(word)) continue;
    counts.set(word, (counts.get(word) ?? 0) + 1);
  }
  return [...counts]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([word, count]) => ({ word, count, share: total ? count / total : 0 }));
}

function duration(seconds: number): string {
  if (seconds <= 0) return '0 sec';
  if (seconds < 60) return s.sec(Math.max(1, Math.round(seconds)));
  return s.min(formatDuration(Math.round(seconds)));
}

export function wordCounterReadout(text: string, options: { includeCommon: boolean }): Readout {
  // The text is split into words once, for the counts and the frequency table alike.
  const words = extractWords(text);
  const metrics = measure(text, words);
  const frequent = rank(words, { limit: 10, includeCommon: options.includeCommon });
  return {
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.words, value: formatNumber(metrics.words, 0) },
          { label: s.characters, value: formatNumber(metrics.characters, 0) },
          { label: s.withoutSpaces, value: formatNumber(metrics.charactersNoSpaces, 0) },
          { label: s.sentences, value: formatNumber(metrics.sentences, 0) },
          { label: s.paragraphs, value: formatNumber(metrics.paragraphs, 0) },
          { label: s.lines, value: formatNumber(metrics.lines, 0) },
        ],
      },
      {
        kind: 'rows',
        title: s.timeAndShape,
        rows: [
          {
            label: s.readingTime,
            value: duration(metrics.readingSeconds),
            hint: s.atWordsPerMinute(READING_WPM),
          },
          {
            label: s.speakingTime,
            value: duration(metrics.speakingSeconds),
            hint: s.atWordsPerMinute2(SPEAKING_WPM),
          },
          {
            label: s.averageWordLength,
            value: s.characters2(formatNumber(metrics.averageWordLength, 1)),
          },
          ...(metrics.longestWord ? [{ label: s.longestWord, value: metrics.longestWord }] : []),
        ],
      },
      ...(frequent.length > 0
        ? [
            {
              kind: 'table' as const,
              title: options.includeCommon ? s.mostUsedWords : s.mostUsedWordsExcludingCommon,
              columns: [s.word, s.count, s.share],
              rows: frequent.map((entry) => [
                entry.word,
                String(entry.count),
                `${formatNumber(entry.share * 100, 1)}%`,
              ]),
              numeric: [1, 2],
            },
          ]
        : []),
    ],
  };
}
