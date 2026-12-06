import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import type { Readout, ReadoutSection, ReadoutSegment } from '@/lib/readout';
import { CONFUSABLES } from './confusables';
import { domainToAscii, domainToUnicode } from './punycode';
import { s } from './strings';

export type Kind =
  'lookalike' | 'wholeScript' | 'foreign' | 'compat' | 'invisible' | 'bidi' | 'space';

export type Finding = {
  /** 1-based position in code points. */
  position: number;
  char: string;
  codePoint: number;
  /** Script id, or null for characters that are not letters. */
  script: ScriptId | null;
  /** The ordinary character it imitates, when it imitates one. */
  target?: string;
  kind: Kind;
};

export type MixedWord = { word: string; scripts: ScriptId[] };

export type DomainInfo = {
  /** The host as written in the input. */
  input: string;
  /** The host with any xn-- labels shown as Unicode. */
  unicode: string;
  /** The Punycode form a browser sends, or null when the name is invalid. */
  ascii: string | null;
  /** The plain domain it reads as, when lookalikes make it read as something else. */
  imitates: string | null;
};

export type Analysis = {
  /** The text examined: the input with any xn-- domain shown as Unicode. */
  text: string;
  length: number;
  findings: Finding[];
  mixedWords: MixedWord[];
  scripts: [ScriptId, number][];
  /** The text with lookalikes replaced and hidden characters removed. */
  skeleton: string;
  domain: DomainInfo | null;
};

const SCRIPT_IDS = [
  'latin',
  'cyrillic',
  'greek',
  'armenian',
  'georgian',
  'cherokee',
  'lisu',
  'coptic',
  'hebrew',
  'arabic',
  'syriac',
  'thaana',
  'devanagari',
  'bengali',
  'gurmukhi',
  'gujarati',
  'tamil',
  'telugu',
  'kannada',
  'malayalam',
  'sinhala',
  'thai',
  'lao',
  'myanmar',
  'khmer',
  'tibetan',
  'ethiopic',
  'han',
  'hiragana',
  'katakana',
  'bopomofo',
  'hangul',
  'mongolian',
  'canadian_Aboriginal',
  'tifinagh',
  'runic',
  'ogham',
] as const;

export type ScriptId = (typeof SCRIPT_IDS)[number] | 'other';

export const SCRIPT_NAMES: Record<ScriptId, string> = {
  latin: s.scriptLatin,
  cyrillic: s.scriptCyrillic,
  greek: s.scriptGreek,
  armenian: s.scriptArmenian,
  georgian: s.scriptGeorgian,
  cherokee: s.scriptCherokee,
  lisu: s.scriptLisu,
  coptic: s.scriptCoptic,
  hebrew: s.scriptHebrew,
  arabic: s.scriptArabic,
  syriac: s.scriptSyriac,
  thaana: s.scriptThaana,
  devanagari: s.scriptDevanagari,
  bengali: s.scriptBengali,
  gurmukhi: s.scriptGurmukhi,
  gujarati: s.scriptGujarati,
  tamil: s.scriptTamil,
  telugu: s.scriptTelugu,
  kannada: s.scriptKannada,
  malayalam: s.scriptMalayalam,
  sinhala: s.scriptSinhala,
  thai: s.scriptThai,
  lao: s.scriptLao,
  myanmar: s.scriptMyanmar,
  khmer: s.scriptKhmer,
  tibetan: s.scriptTibetan,
  ethiopic: s.scriptEthiopic,
  han: s.scriptHan,
  hiragana: s.scriptHiragana,
  katakana: s.scriptKatakana,
  bopomofo: s.scriptBopomofo,
  hangul: s.scriptHangul,
  mongolian: s.scriptMongolian,
  canadian_Aboriginal: s.scriptCanadian,
  tifinagh: s.scriptTifinagh,
  runic: s.scriptRunic,
  ogham: s.scriptOgham,
  other: s.scriptOther,
};

/** Scripts that are written together in ordinary text, so mixing them is not suspicious. */
const ALLOWED_TOGETHER: ScriptId[][] = [
  ['latin', 'han', 'hiragana', 'katakana'],
  ['latin', 'han', 'hangul'],
  ['latin', 'han', 'bopomofo'],
];

const LETTER = /\p{L}/u;
const WORD_PART = /[\p{L}\p{M}\p{N}\p{Cf}]/u;
const FORMAT = /\p{Cf}/u;
const SPACE = /\p{Zs}/u;
const PICTOGRAPHIC = /\p{Extended_Pictographic}/u;
/** Blank letters that render as nothing, used to make names that look empty or identical. */
const BLANK_LETTERS = new Set([0x115f, 0x1160, 0x3164, 0xffa0, 0x2800]);
const BIDI = new Set([
  0x061c, 0x200e, 0x200f, 0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069,
]);

let scriptPatterns: [ScriptId, RegExp][] | null = null;
const scriptCache = new Map<number, ScriptId | null>();
const SHARED = /[\p{Script=Common}\p{Script=Inherited}]/u;

/**
 * The script of a letter, or null for a letter that several scripts share
 * (such as the Japanese long-vowel mark), which says nothing about mixing.
 */
export function scriptOf(char: string): ScriptId | null {
  const cp = char.codePointAt(0) ?? 0;
  if ((cp >= 0x41 && cp <= 0x5a) || (cp >= 0x61 && cp <= 0x7a)) return 'latin';
  const cached = scriptCache.get(cp);
  if (cached !== undefined) return cached;
  // Ids are the Unicode script names with a lower-case first letter.
  scriptPatterns ??= SCRIPT_IDS.map((id) => [
    id,
    new RegExp(`\\p{Script=${id.charAt(0).toUpperCase()}${id.slice(1)}}`, 'u'),
  ]);
  const found =
    scriptPatterns.find(([, pattern]) => pattern.test(char))?.[0] ??
    (SHARED.test(char) ? null : 'other');
  scriptCache.set(cp, found);
  return found;
}

/** The single ASCII letter or digit that a styled character (fullwidth, mathematical…) stands for. */
function compatTarget(char: string, cp: number): string | null {
  if (cp <= 0xff) return null;
  const normal = char.normalize('NFKC');
  return normal !== char && /^[A-Za-z0-9]$/.test(normal) ? normal : null;
}

export function codePointLabel(cp: number): string {
  return `U+${cp.toString(16).toUpperCase().padStart(4, '0')}`;
}

/** Finds a lone domain name or link in the input and returns its host, as written. */
export function findHost(text: string): string | null {
  const trimmed = text.trim();
  if (trimmed === '' || /\s/.test(trimmed)) return null;
  let rest = trimmed.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '');
  rest = rest.split(/[/?#\\]/)[0] ?? '';
  rest = rest.slice(rest.lastIndexOf('@') + 1).replace(/:\d*$/, '');
  if (!rest.includes('.') || rest.startsWith('.') || rest.includes('..')) return null;
  return rest;
}

function isAllowedMix(scripts: Set<ScriptId>): boolean {
  if (scripts.size <= 1) return true;
  return ALLOWED_TOGETHER.some((group) => [...scripts].every((id) => group.includes(id)));
}

export function analyse(input: string): Analysis {
  if (input.trim() === '') throw new ToolError(s.empty);

  let text = input;
  let domain: DomainInfo | null = null;
  const host = findHost(input);
  if (host) {
    const unicode = domainToUnicode(host);
    const shown = unicode ?? host;
    if (shown !== host) text = input.replace(host, () => shown);
    domain = {
      input: host,
      unicode: shown,
      ascii: unicode === null ? null : domainToAscii(shown),
      imitates: null,
    };
  }

  const chars = Array.from(text);
  const points = chars.map((c) => c.codePointAt(0) ?? 0);
  const scriptAt: (ScriptId | null)[] = chars.map((c) => (LETTER.test(c) ? scriptOf(c) : null));
  const counts = new Map<ScriptId, number>();
  for (const id of scriptAt) if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
  const latinContext = domain !== null || counts.has('latin');

  const kinds = new Map<number, { kind: Kind; target?: string }>();

  // Hidden characters, unusual spaces and styled variants, one character at a time.
  let inFlagTags = false;
  for (let i = 0; i < chars.length; i++) {
    const char = chars[i] ?? '';
    const cp = points[i] ?? 0;
    const prev = chars[i - 1] ?? '';
    const isTag = cp >= 0xe0020 && cp <= 0xe007f;
    // The tag characters after a flag emoji spell out which flag it is; they are part of the emoji.
    inFlagTags = isTag && (inFlagTags || PICTOGRAPHIC.test(prev));
    if (inFlagTags) continue;
    if (BIDI.has(cp)) {
      kinds.set(i, { kind: 'bidi' });
    } else if (FORMAT.test(char) || BLANK_LETTERS.has(cp)) {
      // A joiner between two emoji builds one emoji (a family, a profession) and is expected.
      const joinsEmoji =
        cp === 0x200d && PICTOGRAPHIC.test(prev) && PICTOGRAPHIC.test(chars[i + 1] ?? '');
      if (!joinsEmoji) kinds.set(i, { kind: 'invisible' });
    } else if (SPACE.test(char) && cp !== 0x20) {
      kinds.set(i, { kind: 'space' });
    } else if (scriptAt[i] === 'latin' && CONFUSABLES.has(cp)) {
      kinds.set(i, { kind: 'lookalike', target: CONFUSABLES.get(cp) });
    } else {
      const target = compatTarget(char, cp);
      if (target) kinds.set(i, { kind: 'compat', target });
    }
  }

  // Words: runs of letters, marks, digits and invisible characters.
  const mixedWords: MixedWord[] = [];
  let start = 0;
  while (start < chars.length) {
    if (!WORD_PART.test(chars[start] ?? '')) {
      start++;
      continue;
    }
    let end = start;
    while (end < chars.length && WORD_PART.test(chars[end] ?? '')) end++;
    const perScript = new Map<ScriptId, number>();
    let letters = 0;
    let lookalikeLetters = 0;
    for (let i = start; i < end; i++) {
      const id = scriptAt[i];
      if (!id) continue;
      perScript.set(id, (perScript.get(id) ?? 0) + 1);
      letters++;
      if (CONFUSABLES.has(points[i] ?? 0)) lookalikeLetters++;
    }
    const scripts = new Set(perScript.keys());
    if (!isAllowedMix(scripts)) {
      const word = chars
        .slice(start, end)
        .filter((_, k) => kinds.get(start + k)?.kind !== 'invisible')
        .join('');
      mixedWords.push({ word, scripts: [...scripts] });
      // The letters in the word's minority scripts are the ones out of place. On a tie, Latin
      // counts as the main script, since spoofed text imitates Latin.
      let main: ScriptId = 'latin';
      let best = perScript.get('latin') ?? 0;
      for (const [id, n] of perScript) {
        if (n > best) {
          main = id;
          best = n;
        }
      }
      for (let i = start; i < end; i++) {
        const id = scriptAt[i];
        if (!id || id === main) continue;
        const target = CONFUSABLES.get(points[i] ?? 0);
        kinds.set(i, target ? { kind: 'lookalike', target } : { kind: 'foreign' });
      }
    } else if (
      latinContext &&
      scripts.size === 1 &&
      !scripts.has('latin') &&
      letters > 0 &&
      lookalikeLetters === letters
    ) {
      for (let i = start; i < end; i++) {
        const cp = points[i] ?? 0;
        if (CONFUSABLES.has(cp)) kinds.set(i, { kind: 'wholeScript', target: CONFUSABLES.get(cp) });
      }
    }
    start = end;
  }

  const findings: Finding[] = [];
  const skeletonParts: string[] = [];
  for (let i = 0; i < chars.length; i++) {
    const char = chars[i] ?? '';
    const found = kinds.get(i);
    if (found) {
      findings.push({
        position: i + 1,
        char,
        codePoint: points[i] ?? 0,
        script: scriptAt[i] ?? null,
        target: found.target,
        kind: found.kind,
      });
    }
    if (found?.kind === 'invisible' || found?.kind === 'bidi') continue;
    skeletonParts.push(found?.target ?? (found?.kind === 'space' ? ' ' : char));
  }
  const skeleton = skeletonParts.join('');

  if (domain) {
    const imitated = Array.from(domain.unicode)
      .map((c) => {
        const cp = c.codePointAt(0) ?? 0;
        if (FORMAT.test(c)) return '';
        return CONFUSABLES.get(cp) ?? compatTarget(c, cp) ?? c;
      })
      .join('')
      .toLowerCase();
    if (imitated !== domain.unicode.toLowerCase() && /^[a-z0-9.-]+$/.test(imitated)) {
      domain.imitates = imitated;
    }
  }

  const scripts = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  return { text, length: chars.length, findings, mixedWords, scripts, skeleton, domain };
}

export const MAX_MARKED = 3000;
export const MAX_ROWS = 200;
export const MAX_WORDS = 100;

const KIND_LABEL: Record<Kind, string> = {
  lookalike: s.kindLookalike,
  wholeScript: s.kindWholeScript,
  foreign: s.kindForeign,
  compat: s.kindCompat,
  invisible: s.kindInvisible,
  bidi: s.kindBidi,
  space: s.kindSpace,
};

function shownChar(finding: Finding): string {
  if (finding.kind === 'invisible' || finding.kind === 'bidi') return s.invisibleGlyph;
  if (finding.kind === 'space') return s.spaceGlyph;
  return finding.char;
}

function markedSegments(analysis: Analysis): ReadoutSegment[] {
  const flagged = new Map(analysis.findings.map((f) => [f.position - 1, f]));
  const chars = Array.from(analysis.text).slice(0, MAX_MARKED);
  const segments: ReadoutSegment[] = [];
  let plain = '';
  chars.forEach((char, i) => {
    const finding = flagged.get(i);
    if (!finding) {
      plain += char;
      return;
    }
    if (plain) segments.push({ text: plain });
    plain = '';
    const hidden = finding.kind === 'invisible' || finding.kind === 'bidi';
    segments.push({
      text: hidden ? s.hiddenMarker(codePointLabel(finding.codePoint)) : char,
      tone: 'hit',
    });
  });
  if (plain) segments.push({ text: plain });
  return segments;
}

export function inspect(input: string): Readout {
  const analysis = analyse(input);
  const { findings, mixedWords, domain } = analysis;
  const count = (...kinds: Kind[]) => findings.filter((f) => kinds.includes(f.kind)).length;
  const lookalikes = count('lookalike', 'wholeScript');
  const hidden = count('invisible', 'bidi');
  const compat = count('compat');
  const spaces = count('space');

  const summary =
    lookalikes > 0
      ? { tone: 'danger' as const, text: s.summaryLookalikes(lookalikes) }
      : hidden > 0
        ? { tone: 'warn' as const, text: s.summaryHidden(hidden) }
        : mixedWords.length > 0
          ? { tone: 'warn' as const, text: s.summaryMixed(mixedWords.length) }
          : compat > 0
            ? { tone: 'info' as const, text: s.summaryCompat(compat) }
            : spaces > 0
              ? { tone: 'info' as const, text: s.summarySpaces(spaces) }
              : { tone: 'ok' as const, text: s.summaryClean };

  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        { label: s.lookalikes, value: formatNumber(lookalikes, 0) },
        { label: s.hidden, value: formatNumber(hidden, 0) },
        { label: s.scripts, value: formatNumber(analysis.scripts.length, 0) },
        { label: s.characters, value: formatNumber(analysis.length, 0) },
      ],
    },
  ];

  if (domain) {
    sections.push({
      kind: 'rows',
      title: s.domain,
      rows: [
        { label: s.domainUnicode, value: domain.unicode, mono: true },
        {
          label: s.domainAscii,
          value: domain.ascii ?? s.domainInvalid,
          mono: domain.ascii !== null,
          copy: domain.ascii !== null,
          tone: domain.ascii === null ? 'warn' : undefined,
        },
        ...(domain.imitates
          ? [
              {
                label: s.domainImitates,
                value: domain.imitates,
                mono: true,
                tone: 'danger' as const,
              },
            ]
          : []),
      ],
    });
    if (domain.imitates) {
      sections.push({ kind: 'note', tone: 'danger', text: s.domainSpoofNote(domain.imitates) });
    }
  }

  if (findings.length > 0) {
    sections.push({
      kind: 'segments',
      title: s.highlighted,
      segments: markedSegments(analysis),
      mono: true,
    });
    if (analysis.length > MAX_MARKED) {
      sections.push({ kind: 'note', tone: 'neutral', text: s.truncatedNote(MAX_MARKED) });
    }
    sections.push({
      kind: 'table',
      title: s.findings,
      columns: [s.colPosition, s.colCharacter, s.colCode, s.colScript, s.colLooksLike, s.colKind],
      numeric: [0],
      rows: findings
        .slice(0, MAX_ROWS)
        .map((f) => [
          formatNumber(f.position, 0),
          shownChar(f),
          codePointLabel(f.codePoint),
          f.script ? SCRIPT_NAMES[f.script] : s.scriptCommon,
          f.target ?? s.noTarget,
          KIND_LABEL[f.kind],
        ]),
    });
    if (findings.length > MAX_ROWS) {
      sections.push({
        kind: 'note',
        tone: 'neutral',
        text: s.moreFindings(MAX_ROWS, findings.length),
      });
    }
  }

  if (mixedWords.length > 0) {
    sections.push({
      kind: 'table',
      title: s.mixedWords,
      columns: [s.colWord, s.colScripts],
      rows: mixedWords
        .slice(0, MAX_WORDS)
        .map((w) => [w.word, w.scripts.map((id) => SCRIPT_NAMES[id]).join(s.plus)]),
    });
    if (mixedWords.length > MAX_WORDS) {
      sections.push({
        kind: 'note',
        tone: 'neutral',
        text: s.moreWords(MAX_WORDS, mixedWords.length),
      });
    }
  }

  if (analysis.scripts.length > 0) {
    sections.push({
      kind: 'rows',
      title: s.scriptsUsed,
      rows: analysis.scripts.map(([id, n]) => ({
        label: SCRIPT_NAMES[id],
        value: s.letterCount(n),
      })),
    });
  }

  if (analysis.skeleton !== analysis.text && (lookalikes > 0 || hidden > 0 || compat > 0)) {
    sections.push({ kind: 'code', title: s.readsAs, text: analysis.skeleton, wrap: true });
    sections.push({ kind: 'note', tone: 'neutral', text: s.readsAsNote });
  }

  if (count('bidi') > 0) sections.push({ kind: 'note', tone: 'warn', text: s.bidiNote });
  if (count('invisible') > 0) sections.push({ kind: 'note', tone: 'warn', text: s.invisibleNote });
  if (count('wholeScript') > 0)
    sections.push({ kind: 'note', tone: 'warn', text: s.wholeScriptNote });
  if (mixedWords.length > 0) sections.push({ kind: 'note', tone: 'info', text: s.mixedNote });
  if (domain?.ascii && domain.ascii !== domain.unicode.toLowerCase()) {
    sections.push({ kind: 'note', tone: 'info', text: s.domainPunycodeNote });
  }
  sections.push({ kind: 'note', tone: 'neutral', text: s.limitNote });

  return { summary, sections };
}
