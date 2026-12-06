import { formatNumber } from '@/lib/format';
import { lazyLib } from '@/lib/lazy';
import type { Readout, ReadoutSection, Tone } from '@/lib/readout';
import { code, currentLocale } from '@/lib/strings';
import { asciiLookalike } from './lookalikes';
import type { Options } from './options';
import { s } from './strings';

export type { Options };

/** Rows a table lists; the counts always cover the whole text. */
export const MAX_ROWS = 1000;
/** Mixed-script words named one by one before the rest are counted. */
const MAX_WORDS_NAMED = 5;

/** The Unicode tables the analysis reads, injected so tests need not load them. */
export type UnicodeData = {
  version: string;
  properties: (codePoint: number) => {
    generalCategory: string;
    script: string;
    scriptExtensions: string[];
    block: string | undefined;
  };
  name: (codePoint: number) => string | undefined;
  aliases: (codePoint: number) => ReadonlyArray<{ alias: string; type: string }>;
};

const loadProperties = lazyLib(() => import('unicode-character-properties'));
const loadNames = lazyLib(() => import('unicode-character-name'));

/** Loads both Unicode tables (about 180 KB compressed) the first time they are needed. */
export async function loadUnicodeData(): Promise<UnicodeData> {
  const [properties, names] = await Promise.all([loadProperties(), loadNames()]);
  return {
    version: properties.VERSION,
    properties: properties.getProperties,
    name: names.getName,
    aliases: names.getAliases,
  };
}

type Flag =
  | 'invisible'
  | 'space'
  | 'control'
  | 'bidi'
  | 'combining'
  | 'sequence'
  | 'privateUse'
  | 'unassigned'
  | 'surrogate'
  | 'noncharacter'
  | 'mixedScript';

export type CharInfo = {
  codePoint: number;
  /** The code point as a one-character string (a lone surrogate stays one). */
  char: string;
  category: string;
  script: string;
  scriptExtensions: string[];
  block: string | undefined;
  /** Index of the grapheme cluster this code point belongs to. */
  grapheme: number;
  lookalike: string | undefined;
  flags: Set<Flag>;
};

export type Analysis = {
  chars: CharInfo[];
  /** Each grapheme cluster as indexes into `chars`. */
  graphemes: number[][];
  /** Words whose letters come from scripts that are never written together. */
  mixedWords: { word: string; scripts: string[] }[];
  segmented: boolean;
  utf16Units: number;
  utf8Bytes: number;
};

// Code points that render as nothing although they are not Cf: variation
// selectors, the combining grapheme joiner, Hangul fillers, Khmer inherent
// vowels, Mongolian variation selectors and the blank Braille pattern.
const BLANK_RANGES: ReadonlyArray<readonly [number, number]> = [
  [0x034f, 0x034f],
  [0x115f, 0x1160],
  [0x17b4, 0x17b5],
  [0x180b, 0x180f],
  [0x2800, 0x2800],
  [0x3164, 0x3164],
  [0xfe00, 0xfe0f],
  [0xffa0, 0xffa0],
  [0xe0100, 0xe01ef],
];

const ZWNJ = 0x200c;
const ZWJ = 0x200d;

function inRanges(codePoint: number, ranges: ReadonlyArray<readonly [number, number]>): boolean {
  return ranges.some(([start, end]) => codePoint >= start && codePoint <= end);
}

function isVariationSelector(cp: number): boolean {
  return (cp >= 0xfe00 && cp <= 0xfe0f) || (cp >= 0xe0100 && cp <= 0xe01ef);
}

function isTag(cp: number): boolean {
  return cp >= 0xe0020 && cp <= 0xe007f;
}

function isRegionalIndicator(cp: number): boolean {
  return cp >= 0x1f1e6 && cp <= 0x1f1ff;
}

function isEmojiModifier(cp: number): boolean {
  return cp >= 0x1f3fb && cp <= 0x1f3ff;
}

/** Embeddings, overrides and isolates: they change the order text is shown in. */
export function isBidiControl(cp: number): boolean {
  return (cp >= 0x202a && cp <= 0x202e) || (cp >= 0x2066 && cp <= 0x2069);
}

export function isNoncharacter(cp: number): boolean {
  return (cp >= 0xfdd0 && cp <= 0xfdef) || (cp & 0xfffe) === 0xfffe;
}

export function isSurrogate(cp: number): boolean {
  return cp >= 0xd800 && cp <= 0xdfff;
}

/** Splits into code points; an unpaired surrogate becomes its own entry. */
function codePointsOf(text: string): number[] {
  const out: number[] = [];
  for (const char of text) out.push(char.codePointAt(0)!);
  return out;
}

export type Segmenter = (text: string) => string[] | undefined;

/** Grapheme clusters by the browser's own rules, or undefined where it has none. */
export const browserSegmenter: Segmenter = (text) => {
  if (typeof Intl.Segmenter !== 'function') return undefined;
  const segmenter = new Intl.Segmenter(currentLocale(), { granularity: 'grapheme' });
  return Array.from(segmenter.segment(text), (part) => part.segment);
};

/**
 * Groups code points into clusters without `Intl.Segmenter`: marks, joiners,
 * variation selectors, tags and skin-tone modifiers stay with what precedes
 * them, a character after a zero-width joiner joins its sequence, and
 * regional indicators pair into flags. Close to the full rules for the text
 * people paste, not identical.
 */
export function approximateGraphemes(
  codePoints: readonly number[],
  categories: readonly string[],
): number[][] {
  const clusters: number[][] = [];
  let pendingIndicator = false;
  for (let i = 0; i < codePoints.length; i++) {
    const cp = codePoints[i]!;
    const previous = i > 0 ? codePoints[i - 1]! : -1;
    const category = categories[i] ?? '';
    const extend: boolean =
      category.startsWith('M') ||
      cp === ZWJ ||
      cp === ZWNJ ||
      isVariationSelector(cp) ||
      isTag(cp) ||
      isEmojiModifier(cp) ||
      previous === ZWJ ||
      (isRegionalIndicator(cp) && pendingIndicator);
    pendingIndicator = isRegionalIndicator(cp) && !(extend && isRegionalIndicator(previous));
    const last = clusters[clusters.length - 1];
    if (extend && last) last.push(i);
    else clusters.push([i]);
  }
  return clusters;
}

// ISO 15924 codes. Scripts written together in one language share a combined code
// (Jpan, Kore, Hanb), as in UTS #39's mixed-script test.
const JAPANESE = code`Jpan`;
const KOREAN = code`Kore`;
const BOPOMOFO_HAN = code`Hanb`;
const AUGMENT: Record<string, string[]> = {
  Hani: [JAPANESE, KOREAN, BOPOMOFO_HAN],
  Hira: [JAPANESE],
  Kana: [JAPANESE],
  Hang: [KOREAN],
  Bopo: [BOPOMOFO_HAN],
};

/** Latin and the scripts that are not really scripts: a joiner after them has no shaping role. */
const LATIN_OR_NONE = new Set([code`Latn`, code`Zyyy`, code`Zinh`, code`Zzzz`]);

/** A letter's scripts, widened so Japanese and Korean writing count as one script each. */
function scriptSet(extensions: readonly string[]): Set<string> | undefined {
  const set = new Set<string>();
  for (const script of extensions) {
    if (script === 'Zyyy' || script === 'Zinh') return undefined;
    set.add(script);
    for (const extra of AUGMENT[script] ?? []) set.add(extra);
  }
  return set;
}

function isWordPart(category: string): boolean {
  return category.startsWith('L') || category.startsWith('M') || category === 'Nd';
}

function findMixedWords(chars: CharInfo[]): Analysis['mixedWords'] {
  const words: Analysis['mixedWords'] = [];
  let start = 0;
  const finish = (end: number) => {
    const letters = chars.slice(start, end).filter((info) => info.category.startsWith('L'));
    let common: Set<string> | undefined;
    const counts = new Map<string, number>();
    for (const letter of letters) {
      const set = scriptSet(letter.scriptExtensions);
      if (!set) continue;
      common = common ? new Set([...common].filter((script) => set.has(script))) : set;
      counts.set(letter.script, (counts.get(letter.script) ?? 0) + 1);
    }
    if (!common || common.size > 0) return;
    let main = '';
    let most = -1;
    for (const [script, count] of counts) {
      if (count > most) [main, most] = [script, count];
    }
    for (const letter of letters) {
      if (letter.script !== main && scriptSet(letter.scriptExtensions)) {
        letter.flags.add('mixedScript');
      }
    }
    words.push({
      word: chars
        .slice(start, end)
        .map((info) => info.char)
        .join(''),
      scripts: [...counts.keys()],
    });
  };
  for (let i = 0; i <= chars.length; i++) {
    const info = chars[i];
    if (info && isWordPart(info.category)) continue;
    if (i > start) finish(i);
    start = i + 1;
  }
  return words;
}

function utf8Length(cp: number): number {
  if (isSurrogate(cp)) return 3;
  return cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4;
}

/** Everything the readout needs, from the text and the Unicode tables. */
export function analyse(
  text: string,
  data: UnicodeData,
  segment: Segmenter = browserSegmenter,
): Analysis {
  const points = codePointsOf(text);
  const chars: CharInfo[] = points.map((codePoint) => {
    const props = data.properties(codePoint);
    const category = props.generalCategory;
    const flags = new Set<Flag>();
    if (isSurrogate(codePoint)) flags.add('surrogate');
    else if (isNoncharacter(codePoint)) flags.add('noncharacter');
    else if (category === 'Cn') flags.add('unassigned');
    if (category === 'Co') flags.add('privateUse');
    if (category === 'Cc') flags.add('control');
    if (isBidiControl(codePoint)) flags.add('bidi');
    else if (category === 'Cf' || inRanges(codePoint, BLANK_RANGES)) flags.add('invisible');
    if ((category === 'Zs' && codePoint !== 0x20) || category === 'Zl' || category === 'Zp') {
      flags.add('space');
    }
    if (category.startsWith('M')) flags.add('combining');
    return {
      codePoint,
      char: String.fromCodePoint(codePoint),
      category,
      script: props.script,
      scriptExtensions: props.scriptExtensions,
      block: props.block,
      grapheme: 0,
      lookalike: asciiLookalike(codePoint, category),
      flags,
    };
  });

  let graphemes: number[][];
  const segments = points.length > 0 ? segment(text) : [];
  if (segments) {
    graphemes = [];
    let index = 0;
    for (const part of segments) {
      const size = codePointsOf(part).length;
      graphemes.push(Array.from({ length: size }, (_, offset) => index + offset));
      index += size;
    }
  } else {
    graphemes = approximateGraphemes(
      points,
      chars.map((info) => info.category),
    );
  }

  graphemes.forEach((cluster, index) => {
    const base = chars[cluster[0]!];
    for (const position of cluster.slice(1)) {
      const info = chars[position]!;
      info.grapheme = index;
      if (!base) continue;
      const cp = info.codePoint;
      const previous = chars[position - 1]!;
      const emojiBase = base.category === 'So' || isRegionalIndicator(base.codePoint);
      const nonLatinBase = !LATIN_OR_NONE.has(base.script);
      // A real sequence has one selector after a character it applies to, and tags only in a
      // subdivision flag; anything more is the way text is hidden inside an emoji or a word.
      const afterSelector = isVariationSelector(previous.codePoint);
      let sequence = false;
      if (cp === ZWJ || cp === ZWNJ) sequence = emojiBase || nonLatinBase;
      else if (isTag(cp)) sequence = base.codePoint === 0x1f3f4;
      else if (cp === 0xfe0e || cp === 0xfe0f) {
        sequence = !afterSelector && /\p{Emoji}/u.test(previous.char);
      } else if (isVariationSelector(cp)) sequence = !afterSelector && nonLatinBase;
      if (sequence) info.flags.add('sequence');
    }
  });

  return {
    chars,
    graphemes,
    mixedWords: findMixedWords(chars),
    segmented: Boolean(segments),
    utf16Units: text.length,
    utf8Bytes: points.reduce((sum, cp) => sum + utf8Length(cp), 0),
  };
}

const WHITESPACE_CONTROLS = new Set([0x09, 0x0a, 0x0d]);

/** Whether a code point is worth a second look, in the terms of each note. */
function concerns(info: CharInfo) {
  const { flags } = info;
  return {
    bidi: flags.has('bidi'),
    control: flags.has('control') && !WHITESPACE_CONTROLS.has(info.codePoint),
    invisible: (flags.has('invisible') && !flags.has('sequence')) || flags.has('space'),
    lookalike: info.lookalike !== undefined,
    mixed: flags.has('mixedScript'),
    surrogate: flags.has('surrogate'),
    unassigned: flags.has('unassigned'),
    privateUse: flags.has('privateUse'),
    noncharacter: flags.has('noncharacter'),
  };
}

export function hex(cp: number): string {
  return code`U+${cp.toString(16).toUpperCase().padStart(4, '0')}`;
}

export function utf8Bytes(cp: number): number[] | undefined {
  if (isSurrogate(cp)) return undefined;
  if (cp < 0x80) return [cp];
  if (cp < 0x800) return [0xc0 | (cp >> 6), 0x80 | (cp & 0x3f)];
  if (cp < 0x10000) return [0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f)];
  return [
    0xf0 | (cp >> 18),
    0x80 | ((cp >> 12) & 0x3f),
    0x80 | ((cp >> 6) & 0x3f),
    0x80 | (cp & 0x3f),
  ];
}

export function utf16Units(cp: number): number[] {
  if (cp < 0x10000) return [cp];
  const offset = cp - 0x10000;
  return [0xd800 + (offset >> 10), 0xdc00 + (offset & 0x3ff)];
}

function hexBytes(values: readonly number[], width: number): string {
  return values.map((value) => value.toString(16).toUpperCase().padStart(width, '0')).join(' ');
}

const NAMED_ENTITIES = new Map<number, string>([
  [0x22, code`&quot;`],
  [0x26, code`&amp;`],
  [0x27, code`&apos;`],
  [0x3c, code`&lt;`],
  [0x3e, code`&gt;`],
  [0xa0, code`&nbsp;`],
]);

export type Escapes = { html: string; javascript: string; css: string; python: string };

/** How to write one code point in HTML, JavaScript, CSS and Python source. */
export function escapesFor(cp: number): Escapes {
  const upper = cp.toString(16).toUpperCase();
  const lower = cp.toString(16);
  const surrogate = isSurrogate(cp);
  return {
    html: surrogate ? s.cannotEncode : (NAMED_ENTITIES.get(cp) ?? code`&#x${upper};`),
    javascript: cp > 0xffff ? code`\\u{${upper}}` : code`\\u${upper.padStart(4, '0')}`,
    // Six digits end a CSS escape by themselves, so no space is needed after it.
    css: surrogate ? s.cannotEncode : code`\\${upper.padStart(6, '0')}`,
    python: cp > 0xffff ? code`\\U${lower.padStart(8, '0')}` : code`\\u${lower.padStart(4, '0')}`,
  };
}

function abbreviation(data: UnicodeData, cp: number): string | undefined {
  let best: string | undefined;
  for (const { alias, type } of data.aliases(cp)) {
    if (type === 'abbreviation' && (!best || alias.length < best.length)) best = alias;
  }
  return best;
}

/** The character's name, or a bracketed label for the code points that have none. */
export function nameOf(info: CharInfo, data: UnicodeData): string {
  const name = data.name(info.codePoint);
  if (name) return name;
  if (info.flags.has('surrogate')) return s.unnamedSurrogate;
  if (info.flags.has('noncharacter')) return s.unnamedNoncharacter;
  if (info.flags.has('privateUse')) return s.unnamedPrivateUse;
  if (info.flags.has('unassigned')) return s.unnamedUnassigned;
  const control = data.aliases(info.codePoint).find((alias) => alias.type === 'control');
  if (control) return s.unnamedControl(control.alias);
  return s.unnamedOther;
}

function needsStandIn(info: CharInfo): boolean {
  const { flags } = info;
  return (
    (flags.has('invisible') && !flags.has('sequence')) ||
    flags.has('bidi') ||
    flags.has('control') ||
    flags.has('space') ||
    flags.has('surrogate') ||
    flags.has('unassigned') ||
    flags.has('noncharacter') ||
    flags.has('privateUse')
  );
}

/** What to show in the character column: the character, or a label for one that will not show. */
export function displayChar(info: CharInfo, data: UnicodeData): string {
  if (needsStandIn(info))
    return s.standIn(abbreviation(data, info.codePoint) ?? hex(info.codePoint));
  if (info.flags.has('combining') && !info.flags.has('sequence')) return s.withBase(info.char);
  return info.char;
}

let scriptNames: Intl.DisplayNames | null | undefined;

export function scriptName(script: string): string {
  if (script === 'Zyyy') return s.scriptCommon;
  if (script === 'Zinh') return s.scriptInherited;
  if (script === 'Zzzz') return s.scriptUnknown;
  if (scriptNames === undefined) {
    try {
      scriptNames = new Intl.DisplayNames([currentLocale()], { type: 'script' });
    } catch {
      scriptNames = null;
    }
  }
  try {
    return scriptNames?.of(script) ?? script;
  } catch {
    return script;
  }
}

function listScripts(scripts: readonly string[]): string {
  const names = scripts.map(scriptName);
  if (names.length < 2) return names.join('');
  return s.scriptList(names.slice(0, -1).join(s.scriptListSeparator), names[names.length - 1]!);
}

function notesFor(info: CharInfo): string {
  const c = concerns(info);
  const out: string[] = [];
  if (c.mixed) out.push(s.noteMixedScript);
  if (c.lookalike) out.push(s.noteLookalike(info.lookalike!));
  if (c.bidi) out.push(s.noteBidi);
  if (c.control) out.push(s.noteControl);
  if (info.flags.has('space')) out.push(s.noteSpace);
  if (info.flags.has('invisible')) {
    out.push(info.flags.has('sequence') ? s.noteJoinerInSequence : s.noteInvisible);
  }
  if (info.flags.has('combining') && !info.flags.has('invisible')) out.push(s.noteCombining);
  if (c.surrogate) out.push(s.noteSurrogate);
  if (c.noncharacter) out.push(s.noteNoncharacter);
  if (c.unassigned) out.push(s.noteUnassigned);
  if (c.privateUse) out.push(s.notePrivateUse);
  return out.join(s.noteJoin);
}

function table(
  columns: string[],
  rows: string[][],
  numeric: number[],
): Extract<ReadoutSection, { kind: 'table' }> {
  return { kind: 'table', columns, rows, numeric };
}

function charactersTable(analysis: Analysis, data: UnicodeData) {
  const rows = analysis.chars
    .slice(0, MAX_ROWS)
    .map((info, index) => [
      String(index + 1),
      displayChar(info, data),
      hex(info.codePoint),
      nameOf(info, data),
      s.categoryLabel(s.categoryName(info.category), info.category),
      scriptName(info.script),
      info.block ?? s.noBlock,
      notesFor(info),
    ]);
  return table(
    [s.number, s.char, s.codePoint, s.name, s.category, s.script, s.block, s.notes],
    rows,
    [0],
  );
}

function graphemesTable(analysis: Analysis, data: UnicodeData) {
  const rows = analysis.graphemes.slice(0, MAX_ROWS).map((cluster, index) => {
    const infos = cluster.map((position) => analysis.chars[position]!);
    return [
      String(index + 1),
      infos.map((info) => (needsStandIn(info) ? displayChar(info, data) : info.char)).join(''),
      infos.map((info) => hex(info.codePoint)).join(' '),
      infos.map((info) => nameOf(info, data)).join(s.nameJoin),
    ];
  });
  return table([s.number, s.grapheme, s.codePoints, s.names], rows, [0]);
}

function encodingsTable(analysis: Analysis, data: UnicodeData) {
  const rows = analysis.chars.slice(0, MAX_ROWS).map((info, index) => {
    const utf8 = utf8Bytes(info.codePoint);
    return [
      String(index + 1),
      displayChar(info, data),
      hex(info.codePoint),
      utf8 ? hexBytes(utf8, 2) : s.cannotEncode,
      hexBytes(utf16Units(info.codePoint), 4),
      hexBytes([info.codePoint], 8),
    ];
  });
  return table([s.number, s.char, s.codePoint, s.utf8, s.utf16, s.utf32], rows, [0]);
}

function escapesTable(analysis: Analysis, data: UnicodeData) {
  const rows = analysis.chars.slice(0, MAX_ROWS).map((info, index) => {
    const escapes = escapesFor(info.codePoint);
    return [
      String(index + 1),
      displayChar(info, data),
      escapes.html,
      escapes.javascript,
      escapes.css,
      escapes.python,
    ];
  });
  return table([s.number, s.char, s.html, s.javascript, s.css, s.python], rows, [0]);
}

/** Turns an analysis into the readout for the chosen view. */
export function buildReadout(analysis: Analysis, data: UnicodeData, options: Options): Readout {
  const totals = {
    bidi: 0,
    control: 0,
    invisible: 0,
    lookalike: 0,
    surrogate: 0,
    unassigned: 0,
    privateUse: 0,
    noncharacter: 0,
  };
  let flagged = 0;
  for (const info of analysis.chars) {
    const c = concerns(info);
    let any = false;
    for (const key of Object.keys(totals) as (keyof typeof totals)[]) {
      if (c[key]) {
        totals[key]++;
        any = true;
      }
    }
    if (any || c.mixed) flagged++;
  }

  const notes: ReadoutSection[] = [];
  const note = (tone: Tone, text: string) => notes.push({ kind: 'note', tone, text });
  for (const word of analysis.mixedWords.slice(0, MAX_WORDS_NAMED)) {
    note('danger', s.mixedScript(word.word, listScripts(word.scripts)));
  }
  if (analysis.mixedWords.length > MAX_WORDS_NAMED) {
    note('danger', s.moreMixed(analysis.mixedWords.length - MAX_WORDS_NAMED));
  }
  if (totals.bidi) note('danger', s.bidiFound(totals.bidi));
  if (totals.control) note('warn', s.controlFound(totals.control));
  if (totals.invisible) note('warn', s.invisibleFound(totals.invisible));
  if (totals.lookalike) note('warn', s.lookalikeFound(totals.lookalike));
  if (totals.surrogate) note('warn', s.surrogateFound(totals.surrogate));
  if (totals.unassigned) note('info', s.unassignedFound(totals.unassigned, data.version));
  if (totals.privateUse) note('info', s.privateUseFound(totals.privateUse));
  if (totals.noncharacter) note('info', s.noncharacterFound(totals.noncharacter));
  if (!analysis.segmented) note('info', s.noSegmenter);

  const rowCount = options.view === 'graphemes' ? analysis.graphemes.length : analysis.chars.length;
  if (rowCount > MAX_ROWS) note('info', s.rowsCapped(MAX_ROWS, rowCount));

  const detail =
    options.view === 'graphemes'
      ? graphemesTable(analysis, data)
      : options.view === 'encodings'
        ? encodingsTable(analysis, data)
        : options.view === 'escapes'
          ? escapesTable(analysis, data)
          : charactersTable(analysis, data);

  const graphemeCount = analysis.graphemes.length;
  const codePointCount = analysis.chars.length;
  const danger = analysis.mixedWords.length > 0 || totals.bidi > 0;
  const summary: Readout['summary'] =
    analysis.mixedWords.length > 0
      ? { tone: 'danger', text: s.summarySpoof(analysis.mixedWords.length) }
      : flagged > 0
        ? {
            tone: danger ? 'danger' : 'warn',
            text: s.summaryFlagged(graphemeCount, codePointCount, flagged),
          }
        : { tone: 'ok', text: s.summaryClean(graphemeCount, codePointCount) };

  return {
    summary,
    sections: [
      {
        kind: 'stats',
        stats: [
          {
            label: s.statGraphemes,
            value: formatNumber(graphemeCount, 0),
            hint: s.statGraphemesHint,
          },
          { label: s.statCodePoints, value: formatNumber(codePointCount, 0) },
          {
            label: s.statUtf16,
            value: formatNumber(analysis.utf16Units, 0),
            hint: s.statUtf16Hint,
          },
          { label: s.statUtf8, value: formatNumber(analysis.utf8Bytes, 0) },
        ],
      },
      ...notes,
      detail,
    ],
  };
}

/** Loads the Unicode tables on first use, then inspects the text. */
export async function inspectCharacters(text: string, options: Options): Promise<Readout> {
  const data = await loadUnicodeData();
  return buildReadout(analyse(text, data), data, options);
}
