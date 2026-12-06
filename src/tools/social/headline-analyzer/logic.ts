import { graphemeCount, isCommonWord, syllables, wordTokens } from '@/engines/text-stats';
import { ToolError } from '@/lib/errors';
import { formatFixed, formatNumber } from '@/lib/format';
import type { Readout, ReadoutRow, ReadoutSection, Tone } from '@/lib/readout';
import type { Options } from './options';
import { s } from './strings';

export const MAX_HEADLINES = 50;

let power: Set<string> | null = null;
let emotional: Set<string> | null = null;

function listOf(text: string): Set<string> {
  return new Set(text.split(/\s+/).filter(Boolean));
}

/** The word as listed, or its singular when the plural is not listed. */
function inList(list: Set<string>, word: string): boolean {
  return list.has(word) || (word.length > 3 && word.endsWith('s') && list.has(word.slice(0, -1)));
}

export function isPowerWord(word: string): boolean {
  power ??= listOf(s.powerList);
  return inList(power, word.toLowerCase());
}

export function isEmotionalWord(word: string): boolean {
  emotional ??= listOf(s.emotionalList);
  return inList(emotional, word.toLowerCase());
}

export type Part = { key: PartKey; got: number; max: number; tone: Tone; note: string };
export type PartKey =
  | 'wordCount'
  | 'charCount'
  | 'commonShare'
  | 'powerWords'
  | 'emotionalWords'
  | 'readability'
  | 'form';

export type Analysis = {
  headline: string;
  words: number;
  characters: number;
  score: number;
  parts: Part[];
  warnings: string[];
};

const HAS_LETTER = /\p{L}/u;
const HAS_DIGIT = /\p{Nd}/u;
const LEADS = /^(?:how|why|what|when|where|which|who|can|should|is|are|do|does)\b/i;

function tone(got: number, max: number): Tone {
  if (got >= max * 0.8) return 'ok';
  if (got >= max * 0.4) return 'warn';
  return 'danger';
}

function part(key: PartKey, got: number, max: number, note: string): Part {
  return { key, got, max, tone: tone(got, max), note };
}

export function analyseHeadline(raw: string, goal: Options['goal']): Analysis {
  const headline = raw.trim().replace(/\s+/g, ' ');
  const tokens = wordTokens(headline).filter(
    (t) => HAS_LETTER.test(t.word) || HAS_DIGIT.test(t.word),
  );
  if (tokens.length === 0) throw new ToolError(s.noHeadline);
  const words = tokens.map((t) => t.word);
  const lower = words.map((w) => w.toLowerCase());
  const n = words.length;
  const characters = graphemeCount(headline);
  const parts: Part[] = [];

  if (n >= 6 && n <= 12) parts.push(part('wordCount', 20, 20, s.wordsIdeal(n)));
  else if (n < 6) parts.push(part('wordCount', n >= 4 ? 12 : 4, 20, s.wordsShort(n)));
  else parts.push(part('wordCount', n <= 15 ? 12 : 4, 20, s.wordsLong(n)));

  if (goal === 'search') {
    if (characters >= 40 && characters <= 60) {
      parts.push(part('charCount', 20, 20, s.charsSearchIdeal(characters)));
    } else if (characters < 40) {
      parts.push(part('charCount', characters >= 25 ? 14 : 8, 20, s.charsSearchShort(characters)));
    } else {
      parts.push(part('charCount', characters <= 70 ? 10 : 3, 20, s.charsSearchLong(characters)));
    }
  } else if (characters >= 40 && characters <= 100) {
    parts.push(part('charCount', 20, 20, s.charsSocialIdeal(characters)));
  } else if (characters < 40) {
    parts.push(part('charCount', characters >= 25 ? 14 : 8, 20, s.charsSocialShort(characters)));
  } else {
    parts.push(part('charCount', characters <= 130 ? 10 : 3, 20, s.charsSocialLong(characters)));
  }

  const common = lower.filter((w) => isCommonWord(w)).length;
  const commonPct = Math.round((common / n) * 100);
  if (commonPct >= 20 && commonPct <= 50) {
    parts.push(part('commonShare', 10, 10, s.commonBalanced(commonPct)));
  } else if (commonPct < 20) {
    parts.push(part('commonShare', n <= 4 ? 6 : 4, 10, s.commonFew(commonPct)));
  } else {
    parts.push(part('commonShare', 4, 10, s.commonMany(commonPct)));
  }

  const unique = (list: string[]) => [...new Set(list)];
  const powerFound = unique(lower.filter(isPowerWord));
  parts.push(
    powerFound.length > 0
      ? part('powerWords', 10, 10, s.powerFound(powerFound.join(', ')))
      : part('powerWords', 0, 10, s.powerNone),
  );
  const emotionalFound = unique(lower.filter(isEmotionalWord));
  parts.push(
    emotionalFound.length > 0
      ? part('emotionalWords', 10, 10, s.emotionalFound(emotionalFound.join(', ')))
      : part('emotionalWords', 0, 10, s.emotionalNone),
  );

  const lettered = words.filter((w) => HAS_LETTER.test(w));
  const average =
    lettered.length > 0 ? lettered.reduce((sum, w) => sum + syllables(w), 0) / lettered.length : 1;
  const avg = formatFixed(average, 1);
  if (average <= 1.6) parts.push(part('readability', 15, 15, s.readEasy(avg)));
  else if (average <= 2) parts.push(part('readability', 9, 15, s.readMedium(avg)));
  else parts.push(part('readability', 3, 15, s.readHard(avg)));

  const notes: string[] = [];
  let form = 0;
  if (HAS_DIGIT.test(headline)) {
    form += 6;
    notes.push(s.formNumber);
  }
  if (LEADS.test(headline) || headline.endsWith('?')) {
    form += 5;
    notes.push(s.formHowTo);
  }
  if (lower.includes('you') || lower.includes('your')) {
    form += 4;
    notes.push(s.formYou);
  }
  parts.push(part('form', Math.min(15, form), 15, notes.length ? notes.join(' ') : s.formNone));

  const warnings: string[] = [];
  let penalty = 0;
  const letters = headline.replace(/[^\p{L}]/gu, '');
  if (
    letters.length >= 6 &&
    letters === letters.toUpperCase() &&
    letters !== letters.toLowerCase()
  ) {
    warnings.push(s.shouting);
    penalty += 10;
  }
  if ((headline.match(/!/g)?.length ?? 0) > 1) {
    warnings.push(s.exclamations);
    penalty += 5;
  }

  const total = parts.reduce((sum, p) => sum + p.got, 0) - penalty;
  return {
    headline,
    words: n,
    characters,
    score: Math.max(0, Math.min(100, total)),
    parts,
    warnings,
  };
}

export function splitHeadlines(text: string): string[] {
  const lines = text
    .split(/\r\n|\r|\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length > MAX_HEADLINES) throw new ToolError(s.tooMany(MAX_HEADLINES));
  return lines;
}

const LABELS: Record<PartKey, string> = {
  wordCount: s.wordCount,
  charCount: s.charCount,
  commonShare: s.commonShare,
  powerWords: s.powerWords,
  emotionalWords: s.emotionalWords,
  readability: s.readability,
  form: s.form,
};

function verdict(score: number): { tone: Tone; text: string } {
  if (score >= 75) return { tone: 'ok', text: s.verdictGreat(score) };
  if (score >= 50) return { tone: 'info', text: s.verdictGood(score) };
  return { tone: 'warn', text: s.verdictWeak(score) };
}

function details(analysis: Analysis, title: string): ReadoutSection[] {
  const rows: ReadoutRow[] = analysis.parts.map((p) => ({
    label: LABELS[p.key],
    value: s.points(p.got, p.max),
    tone: p.tone,
    hint: p.note,
    mono: true,
  }));
  return [
    {
      kind: 'stats',
      stats: [
        { label: s.score, value: s.scoreOutOf(analysis.score) },
        { label: s.words, value: formatNumber(analysis.words, 0) },
        { label: s.characters, value: formatNumber(analysis.characters, 0) },
      ],
    },
    { kind: 'rows', title, rows },
    ...analysis.warnings.map((text) => ({ kind: 'note' as const, tone: 'warn' as const, text })),
  ];
}

export function inspect(text: string, options: Options): Readout {
  const headlines = splitHeadlines(text);
  if (headlines.length === 0) throw new ToolError(s.noHeadline);
  const analyses = headlines.map((h) => analyseHeadline(h, options.goal));
  const note = { kind: 'note' as const, tone: 'neutral' as const, text: s.heuristic };
  const [only] = analyses;
  if (analyses.length === 1 && only) {
    return { summary: verdict(only.score), sections: [...details(only, s.breakdown), note] };
  }
  const ranked = [...analyses].sort((a, b) => b.score - a.score);
  const best = ranked[0] ?? only;
  if (!best) throw new ToolError(s.noHeadline);
  return {
    summary: { tone: verdict(best.score).tone, text: s.compared(analyses.length, best.score) },
    sections: [
      {
        kind: 'table',
        title: s.ranking,
        columns: [s.headline, s.score, s.words, s.characters],
        rows: ranked.map((a) => [
          a.headline,
          String(a.score),
          formatNumber(a.words, 0),
          formatNumber(a.characters, 0),
        ]),
        numeric: [1, 2, 3],
      },
      ...details(best, s.detailsFor(best.headline)),
      note,
    ],
  };
}
