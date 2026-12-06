import {
  characterStats,
  easeBand,
  graphemeCount,
  lineStats,
  paragraphSpans,
  rankWords,
  readability,
  readabilityCounts,
  secondsFor,
  sentenceSpans,
  tokensPerSpan,
  uniqueWordCount,
  wordTokens,
  type EaseBand,
  type Span,
  type WordToken,
} from '@/engines/text-stats';
import { formatNumber } from '@/lib/format';
import type { Readout, ReadoutRow, ReadoutSection } from '@/lib/readout';
import type { Options } from './options';
import { s } from './strings';

/** Rows shown in a per-paragraph or per-sentence table; the rest are summarised. */
export const TABLE_ROWS = 300;
/** Words quoted in a table's "Starts with" column. */
const PREVIEW_WORDS = 8;
/** Characters of the longest line quoted in full. */
const LINE_PREVIEW = 2000;

/** A pace typed out of range falls back into it, so a time is always shown. */
function pace(value: number, fallback: number, min: number, max: number): number {
  if (!Number.isFinite(value) || value <= 0) return fallback;
  return Math.min(max, Math.max(min, value));
}

export function formatTime(totalSeconds: number): string {
  const seconds = Math.round(totalSeconds);
  if (seconds < 60) return s.durationSeconds(totalSeconds > 0 ? Math.max(1, seconds) : 0);
  if (seconds < 3600) return s.durationMinutes(Math.floor(seconds / 60), seconds % 60);
  const minutes = Math.round(seconds / 60);
  return s.durationHours(Math.floor(minutes / 60), minutes % 60);
}

const count = (value: number) => formatNumber(value, 0);
const one = (value: number) => formatNumber(value, 1);

const BAND: Record<EaseBand, string> = {
  veryEasy: s.bandVeryEasy,
  easy: s.bandEasy,
  fairlyEasy: s.bandFairlyEasy,
  standard: s.bandStandard,
  fairlyDifficult: s.bandFairlyDifficult,
  difficult: s.bandDifficult,
  veryDifficult: s.bandVeryDifficult,
};

function preview(inside: readonly WordToken[]): string {
  const words = inside
    .slice(0, PREVIEW_WORDS)
    .map((token) => token.word)
    .join(' ');
  return inside.length > PREVIEW_WORDS ? s.ellipsis(words) : words;
}

/** Tokens inside each span, found in one pass because both lists are in order. */
function tokensBySpan(spans: readonly Span[], tokens: readonly WordToken[]): WordToken[][] {
  const groups: WordToken[][] = spans.map(() => []);
  let index = 0;
  spans.forEach((span, which) => {
    while (index < tokens.length && tokens[index]!.end <= span.start) index += 1;
    while (index < tokens.length && tokens[index]!.start < span.end) {
      groups[which]!.push(tokens[index]!);
      index += 1;
    }
  });
  return groups;
}

function spanTable(
  title: string,
  numberHeading: string,
  spans: readonly Span[],
  groups: readonly WordToken[][],
  extra?: { heading: string; values: readonly number[] },
): ReadoutSection[] {
  const shown = spans.slice(0, TABLE_ROWS);
  const columns = [numberHeading, s.wordsColumn];
  if (extra) columns.push(extra.heading);
  columns.push(s.startsWith);
  const rows = shown.map((_, index) => {
    const group = groups[index] ?? [];
    const row = [count(index + 1), count(group.length)];
    if (extra) row.push(count(extra.values[index] ?? 0));
    row.push(preview(group));
    return row;
  });
  const sections: ReadoutSection[] = [
    { kind: 'table', title, columns, rows, numeric: extra ? [0, 1, 2] : [0, 1] },
  ];
  if (spans.length > TABLE_ROWS) {
    sections.push({ kind: 'note', tone: 'info', text: s.shownFirst(TABLE_ROWS, spans.length) });
  }
  return sections;
}

function readabilitySections(tokens: readonly WordToken[], sentences: number): ReadoutSection[] {
  const scores = readability(readabilityCounts(tokens, sentences));
  if (!scores) return [{ kind: 'note', tone: 'info', text: s.noReadability }];
  const grade = (label: string, value: number, hint = s.gradeHint): ReadoutRow => ({
    label,
    value: one(value),
    hint,
  });
  return [
    {
      kind: 'rows',
      title: s.readabilityTitle,
      rows: [
        {
          label: s.fleschEase,
          value: one(scores.fleschReadingEase),
          hint: BAND[easeBand(scores.fleschReadingEase)],
        },
        grade(s.fleschKincaid, scores.fleschKincaidGrade),
        grade(s.gunningFog, scores.gunningFog),
        grade(s.smog, scores.smog, s.smogHint),
        grade(s.colemanLiau, scores.colemanLiau),
        grade(s.ari, scores.automatedReadabilityIndex),
        { label: s.wordsPerSentence, value: one(scores.wordsPerSentence) },
        { label: s.syllablesPerWord, value: formatNumber(scores.syllablesPerWord, 2) },
      ],
    },
    { kind: 'note', tone: 'info', text: s.readabilityNote },
  ];
}

function timeRows(words: number, options: Options): ReadoutRow[] {
  const reading = pace(options.readingWpm, 230, 50, 1000);
  const speaking = pace(options.speakingWpm, 140, 50, 400);
  return [
    {
      label: s.readingTime,
      value: formatTime(secondsFor(words, reading)),
      hint: s.atPace(reading),
    },
    {
      label: s.speakingTime,
      value: formatTime(secondsFor(words, speaking)),
      hint: s.atPace(speaking),
    },
  ];
}

function fullReport(text: string, options: Options): Readout {
  const tokens = wordTokens(text);
  const sentences = sentenceSpans(text).length;
  const characters = characterStats(text);
  const paragraphs = paragraphSpans(text).length;
  let longest = '';
  let longestLength = 0;
  let letters = 0;
  for (const { word } of tokens) {
    const length = graphemeCount(word);
    letters += length;
    if (length > longestLength) {
      longest = word;
      longestLength = length;
    }
  }
  const frequent = rankWords(tokens, { limit: 15, includeCommon: options.includeCommon });
  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        { label: s.words, value: count(tokens.length) },
        { label: s.uniqueWords, value: count(uniqueWordCount(tokens)) },
        { label: s.characters, value: count(characters.characters) },
        { label: s.withoutSpaces, value: count(characters.withoutWhitespace) },
        { label: s.sentences, value: count(sentences) },
        { label: s.paragraphs, value: count(paragraphs) },
      ],
    },
    { kind: 'rows', rows: timeRows(tokens.length, options) },
    ...readabilitySections(tokens, sentences),
    {
      kind: 'rows',
      title: s.shapeTitle,
      rows: [
        {
          label: s.averageWordLength,
          value: s.charactersValue(one(tokens.length ? letters / tokens.length : 0)),
        },
        ...(longest ? [{ label: s.longestWord, value: longest }] : []),
      ],
    },
  ];
  if (frequent.length) {
    sections.push({
      kind: 'table',
      title: options.includeCommon ? s.topWordsTitle : s.topWordsTitleExcluding,
      columns: [s.word, s.count, s.share],
      rows: frequent.map((entry) => [
        entry.word,
        count(entry.count),
        s.percent(one(entry.share * 100)),
      ]),
      numeric: [1, 2],
    });
  }
  return {
    summary: {
      tone: tokens.length ? 'info' : 'neutral',
      text: tokens.length ? s.summaryFull(tokens.length, sentences) : s.noWords,
    },
    sections,
  };
}

function charactersReport(text: string): Readout {
  const stats = characterStats(text);
  return {
    summary: { tone: 'info', text: s.summaryCharacters(stats.characters) },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.characters, value: count(stats.characters) },
          { label: s.withoutSpaces, value: count(stats.withoutWhitespace) },
          { label: s.words, value: count(wordTokens(text).length) },
          { label: s.utf8, value: count(stats.utf8Bytes) },
        ],
      },
      {
        kind: 'rows',
        title: s.breakdownTitle,
        rows: [
          { label: s.letters, value: count(stats.letters) },
          { label: s.digits, value: count(stats.digits) },
          { label: s.spaces, value: count(stats.whitespace) },
          { label: s.punctuation, value: count(stats.punctuation) },
          { label: s.other, value: count(stats.other) },
        ],
      },
      {
        kind: 'rows',
        title: s.encodingTitle,
        rows: [
          { label: s.codePoints, value: count(stats.codePoints), hint: s.codePointsHint },
          { label: s.utf16, value: count(stats.utf16Units), hint: s.utf16Hint },
          { label: s.utf8, value: count(stats.utf8Bytes), hint: s.utf8Hint },
        ],
      },
      { kind: 'note', tone: 'info', text: s.charactersNote },
    ],
  };
}

function linesReport(text: string): Readout {
  const stats = lineStats(text);
  const longest = stats.longest;
  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        { label: s.lines, value: count(stats.total) },
        { label: s.nonEmptyLines, value: count(stats.nonEmpty) },
        { label: s.blankLines, value: count(stats.blank) },
      ],
    },
    {
      kind: 'rows',
      rows: [
        ...(longest
          ? [
              {
                label: s.longestLine,
                value: s.longestLineValue(longest.number, longest.characters),
              },
            ]
          : []),
        { label: s.averageLineLength, value: s.charactersValue(one(stats.averageCharacters)) },
        { label: s.endsWithBreak, value: stats.endsWithLineBreak ? s.yes : s.no },
        {
          label: s.lineEndings,
          value: s.endingsValue(stats.endings.lf, stats.endings.crlf, stats.endings.cr),
        },
      ],
    },
  ];
  if (longest && longest.characters > 0) {
    const quoted = [...longest.text].slice(0, LINE_PREVIEW).join('');
    sections.push({
      kind: 'code',
      title: s.longestLineTitle,
      text: quoted.length < longest.text.length ? s.ellipsis(quoted) : quoted,
      wrap: true,
    });
  }
  sections.push({ kind: 'note', tone: 'info', text: s.linesNote });
  return { summary: { tone: 'info', text: s.summaryLines(stats.total, stats.blank) }, sections };
}

function paragraphsReport(text: string): Readout {
  const tokens = wordTokens(text);
  const spans = paragraphSpans(text);
  const groups = tokensBySpan(spans, tokens);
  const sentenceCounts = tokensPerSpan(spans, sentenceSpans(text));
  let longest = -1;
  groups.forEach((group, index) => {
    if (longest < 0 || group.length > (groups[longest]?.length ?? 0)) longest = index;
  });
  return {
    summary: { tone: 'info', text: s.summaryParagraphs(spans.length) },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.paragraphs, value: count(spans.length) },
          { label: s.words, value: count(tokens.length) },
          {
            label: s.averageWordsPerParagraph,
            value: one(spans.length ? tokens.length / spans.length : 0),
          },
        ],
      },
      ...(longest >= 0
        ? [
            {
              kind: 'rows' as const,
              rows: [
                {
                  label: s.longestParagraph,
                  value: s.paragraphValue(longest + 1, groups[longest]?.length ?? 0),
                },
              ],
            },
          ]
        : []),
      ...spanTable(s.paragraphTableTitle, s.paragraphNumber, spans, groups, {
        heading: s.sentencesColumn,
        values: sentenceCounts,
      }),
    ],
  };
}

function sentencesReport(text: string): Readout {
  const tokens = wordTokens(text);
  const spans = sentenceSpans(text);
  const groups = tokensBySpan(spans, tokens);
  let longest = -1;
  let shortest = -1;
  groups.forEach((group, index) => {
    if (longest < 0 || group.length > (groups[longest]?.length ?? 0)) longest = index;
    if (shortest < 0 || group.length < (groups[shortest]?.length ?? 0)) shortest = index;
  });
  const extremes: ReadoutRow[] =
    longest >= 0 && shortest >= 0
      ? [
          {
            label: s.longestSentence,
            value: s.sentenceValue(longest + 1, groups[longest]?.length ?? 0),
          },
          {
            label: s.shortestSentence,
            value: s.sentenceValue(shortest + 1, groups[shortest]?.length ?? 0),
          },
        ]
      : [];
  const scores = readability(readabilityCounts(tokens, spans.length));
  return {
    summary: { tone: 'info', text: s.summarySentences(spans.length) },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.sentences, value: count(spans.length) },
          { label: s.words, value: count(tokens.length) },
          {
            label: s.wordsPerSentence,
            value: one(spans.length ? tokens.length / spans.length : 0),
          },
          ...(scores
            ? [
                { label: s.fleschKincaid, value: one(scores.fleschKincaidGrade) },
                {
                  label: s.fleschEase,
                  value: one(scores.fleschReadingEase),
                  hint: BAND[easeBand(scores.fleschReadingEase)],
                },
              ]
            : []),
        ],
      },
      ...(extremes.length ? [{ kind: 'rows' as const, rows: extremes }] : []),
      ...spanTable(s.sentenceTableTitle, s.sentenceNumber, spans, groups),
      { kind: 'note', tone: 'info', text: s.sentencesNote },
    ],
  };
}

function readingReport(text: string, options: Options): Readout {
  const words = wordTokens(text).length;
  const rows = timeRows(words, options);
  return {
    summary: { tone: 'info', text: s.summaryReading(rows[0]!.value, rows[1]!.value) },
    sections: [
      {
        kind: 'stats',
        stats: [
          ...rows.map((row) => ({ label: row.label, value: row.value, hint: row.hint })),
          { label: s.words, value: count(words) },
        ],
      },
      { kind: 'note', tone: 'info', text: s.readingNote },
    ],
  };
}

export function analyze(text: string, options: Options): Readout {
  switch (options.report) {
    case 'characters':
      return charactersReport(text);
    case 'lines':
      return linesReport(text);
    case 'paragraphs':
      return paragraphsReport(text);
    case 'sentences':
      return sentencesReport(text);
    case 'reading':
      return readingReport(text, options);
    default:
      return fullReport(text, options);
  }
}
