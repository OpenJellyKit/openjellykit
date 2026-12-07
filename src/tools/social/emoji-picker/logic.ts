import type { Readout, ReadoutRow } from '@/lib/readout';
import { singular } from '@/lib/search';
import { code } from '@/lib/strings';
import { s } from './strings';

/** One entry of `unicode-emoji-json/data-by-emoji.json`, keyed by the emoji itself. */
export interface EmojiRecord {
  name: string;
  slug: string;
  group: string;
  emoji_version: string;
  unicode_version?: string;
  skin_tone_support: boolean;
  skin_tone_support_unicode_version?: string;
}

export type EmojiData = Readonly<Record<string, EmojiRecord>>;

/** The five Fitzpatrick modifiers, by the key the skin tone option uses. */
export const TONES = {
  light: 0x1f3fb,
  'medium-light': 0x1f3fc,
  medium: 0x1f3fd,
  'medium-dark': 0x1f3fe,
  dark: 0x1f3ff,
} as const;

export type ToneKey = keyof typeof TONES | 'none';

export interface Emoji {
  /** The emoji as the data has it: the default (yellow) form, with its variation selectors. */
  char: string;
  name: string;
  slug: string;
  /** The group's key, made from its name in the data: `smileys-emotion`. */
  group: string;
  version: string;
  /** The Emoji version that added skin tones to it, or null if it takes none. */
  toneVersion: string | null;
  /** The words of the name, folded for search. */
  words: string[];
  /** Its place in the data's order. */
  index: number;
}

export interface Group {
  key: string;
  /** The group's name as the data writes it, for a group this tool has no label for. */
  name: string;
  emoji: Emoji[];
}

export interface Catalog {
  emoji: Emoji[];
  groups: Group[];
  /** Code points that take a skin tone on their own (Emoji_Modifier_Base, as the data shows it). */
  bases: ReadonlySet<number>;
  /** Each emoji by its characters with variation selectors and skin tones removed. */
  byBare: ReadonlyMap<string, Emoji>;
}

const ZWJ = '‍';
const VS16 = '️';
const MODIFIERS = /[\u{1F3FB}-\u{1F3FF}]/gu;

const GROUP_LABELS: Readonly<Record<string, string>> = {
  'smileys-emotion': s.groupSmileys,
  'people-body': s.groupPeople,
  'animals-nature': s.groupAnimals,
  'food-drink': s.groupFood,
  'travel-places': s.groupTravel,
  activities: s.groupActivities,
  objects: s.groupObjects,
  symbols: s.groupSymbols,
  flags: s.groupFlags,
};

/** The groups of the installed data, in its order. */
export const GROUP_KEYS = Object.keys(GROUP_LABELS);

/** The key of a group from its name in the data. */
export function groupKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/** What the tool calls a group: its own label, or the data's name for a group added later. */
export function groupLabel(group: Group): string {
  return Object.hasOwn(GROUP_LABELS, group.key)
    ? (GROUP_LABELS[group.key] ?? group.name)
    : group.name;
}

/** Folds text for comparison: no accents, lower case, no apostrophes. */
export function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/['’]/g, '');
}

/** The searchable words of a name: each word, and words joined by hyphens or dots run together. */
export function nameWords(name: string): string[] {
  const folded = fold(name);
  const words = new Set<string>();
  for (const word of folded.split(/[^\p{L}\p{N}]+/u)) if (word) words.add(word);
  for (const run of folded.split(/[\s,:;()!]+/u)) {
    const joined = run.replace(/[^\p{L}\p{N}]+/gu, '');
    if (joined) words.add(joined);
  }
  return [...words];
}

/** The emoji with its variation selectors and skin tones taken out: the same for every form. */
export function bare(char: string): string {
  return char.replaceAll(VS16, '').replace(MODIFIERS, '');
}

/** Builds the catalogue from the installed data, keeping its order and its groups. */
export function buildCatalog(data: EmojiData): Catalog {
  const emoji: Emoji[] = [];
  const groups: Group[] = [];
  const byKey = new Map<string, Group>();
  const bases = new Set<number>();
  const byBare = new Map<string, Emoji>();

  for (const [char, record] of Object.entries(data)) {
    if (typeof record?.name !== 'string' || typeof record.group !== 'string' || !char) continue;
    const key = groupKey(record.group);
    let group = byKey.get(key);
    if (!group) {
      group = { key, name: record.group, emoji: [] };
      byKey.set(key, group);
      groups.push(group);
    }
    const tones = record.skin_tone_support === true;
    const entry: Emoji = {
      char,
      name: record.name,
      slug: typeof record.slug === 'string' ? record.slug : '',
      group: key,
      version: String(record.emoji_version ?? ''),
      toneVersion: tones
        ? String(record.skin_tone_support_unicode_version ?? record.emoji_version)
        : null,
      words: nameWords(record.name),
      index: emoji.length,
    };
    emoji.push(entry);
    group.emoji.push(entry);
    if (!byBare.has(bare(char))) byBare.set(bare(char), entry);
    const points = Array.from(char.replaceAll(VS16, ''));
    if (tones && points.length === 1) bases.add(points[0]!.codePointAt(0)!);
  }
  return { emoji, groups, bases, byBare };
}

/**
 * The emoji in the chosen skin tone. The modifier goes after every person or hand in the
 * sequence (replacing the variation selector that followed it), so a couple or two people
 * holding hands take the same tone each, which is a sequence every emoji font knows. The
 * handshake between two people holding hands stays as it is, as the standard sequence has it.
 * An emoji that takes no tone is returned unchanged.
 */
export function withTone(emoji: Emoji, tone: ToneKey, catalog: Catalog): string {
  if (tone === 'none' || emoji.toneVersion === null) return emoji.char;
  const modifier = String.fromCodePoint(TONES[tone]);
  const parts = emoji.char.split(ZWJ);
  return parts
    .map((part, index) => {
      const points = Array.from(part);
      const first = points[0];
      if (first === undefined || !catalog.bases.has(first.codePointAt(0)!)) return part;
      if (parts.length > 2 && index > 0 && index < parts.length - 1) return part;
      return (
        first +
        modifier +
        points
          .slice(1)
          .filter((point) => point !== VS16)
          .join('')
      );
    })
    .join(ZWJ);
}

const CODE_POINT_QUERY = /^(?:u\+|0x|\\u\{?)?([0-9a-f]{4,6})\}?$/i;
const PICTOGRAPH = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u20E3]/u;

/** Plurals that no suffix rule reaches, by the singular the emoji names use. */
const IRREGULAR_PLURALS: Readonly<Record<string, string>> = {
  children: 'child',
  feet: 'foot',
  geese: 'goose',
  mice: 'mouse',
  teeth: 'tooth',
};

/**
 * Other singulars a plural may have, beside `singular`'s: "cookies" is "cookie", not "cooky";
 * "buses" is "bus"; "leaves" is "leaf" and "knives" "knife".
 */
function otherSingulars(token: string): string[] {
  const forms: string[] = [];
  if (Object.hasOwn(IRREGULAR_PLURALS, token)) forms.push(IRREGULAR_PLURALS[token]!);
  if (token.length > 4 && token.endsWith('ies')) forms.push(token.slice(0, -1));
  // "buses" is "bus": the shared rule keeps the e of "roses" and "houses", rightly for those.
  if (token.length > 4 && token.endsWith('ses')) forms.push(token.slice(0, -2));
  if (token.length > 4 && token.endsWith('ves')) {
    const root = `${token.slice(0, -3)}f`;
    forms.push(root, `${root}e`);
  }
  return forms;
}

function scoreWord(
  word: string,
  token: string,
  stem: string,
  short: string | null,
  others: readonly string[],
): number {
  if (word === token || word === stem || singular(word) === stem || others.includes(word)) {
    return 3;
  }
  if (word.startsWith(stem) || (short !== null && word.startsWith(short))) return 2;
  if (stem.length >= 3 && word.includes(stem)) return 1;
  return 0;
}

function graphemeSegments(text: string): Iterable<string> {
  if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
    const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
    return Array.from(segmenter.segment(text), ({ segment }) => segment);
  }
  const points = Array.from(text);
  const segments: string[] = [];
  for (let i = 0; i < points.length; i += 1) {
    let cluster = points[i]!;
    const cp = cluster.codePointAt(0)!;
    // Pair two regional indicator symbols into one flag.
    if (cp >= 0x1f1e6 && cp <= 0x1f1ff && i + 1 < points.length) {
      const next = points[i + 1]!.codePointAt(0)!;
      if (next >= 0x1f1e6 && next <= 0x1f1ff) {
        cluster += points[i + 1]!;
        i += 1;
      }
    }
    while (i + 1 < points.length) {
      const next = points[i + 1]!;
      const nextCp = next.codePointAt(0)!;
      if (
        next === VS16 ||
        nextCp === 0x20e3 ||
        (nextCp >= 0x1f3fb && nextCp <= 0x1f3ff) ||
        (nextCp >= 0xe0020 && nextCp <= 0xe007f)
      ) {
        cluster += next;
        i += 1;
      } else if (next === ZWJ && i + 2 < points.length) {
        cluster += next + points[i + 2]!;
        i += 2;
      } else {
        break;
      }
    }
    segments.push(cluster);
  }
  return segments;
}

/**
 * Finds emoji by what someone types: words of the name in any case, singular or plural, whole or
 * the start of a word (or, from three letters, any part of one); a code point (`1F600`,
 * `U+1F600`); or emoji pasted in. Every word typed must match. Best matches come first, then
 * the data's order.
 */
export function searchEmoji(catalog: Catalog, query: string): Emoji[] {
  const text = query.trim();
  if (!text) return [];

  const point = CODE_POINT_QUERY.exec(text);
  if (point) {
    const value = Number.parseInt(point[1]!, 16);
    const found = catalog.emoji.filter((emoji) =>
      Array.from(emoji.char).some((char) => char.codePointAt(0) === value),
    );
    if (found.length > 0 || !/^[0-9a-f]+$/i.test(text)) return found;
  }

  if (PICTOGRAPH.test(text)) {
    const found = new Set<Emoji>();
    for (const segment of graphemeSegments(text)) {
      const emoji = catalog.byBare.get(bare(segment));
      if (emoji) found.add(emoji);
    }
    return [...found];
  }

  const tokens = fold(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  if (tokens.length === 0) return [];
  const prepared = tokens.map((token) => {
    const stem = singular(token);
    const short = stem.length >= 5 && stem.endsWith('e') ? stem.slice(0, -1) : null;
    return { token, stem, short, others: otherSingulars(token) };
  });

  const whole = fold(text);
  const scored: { emoji: Emoji; score: number }[] = [];
  for (const emoji of catalog.emoji) {
    let total = 0;
    for (const { token, stem, short, others } of prepared) {
      let best = 0;
      for (const word of emoji.words) {
        best = Math.max(best, scoreWord(word, token, stem, short, others));
        if (best === 3) break;
      }
      if (best === 0) {
        total = 0;
        break;
      }
      total += best;
    }
    if (total > 0) {
      // A name that is exactly what was typed comes first.
      if (fold(emoji.name) === whole) total += 100;
      scored.push({ emoji, score: total });
    }
  }
  scored.sort((a, b) => b.score - a.score || a.emoji.index - b.emoji.index);
  return scored.map(({ emoji }) => emoji);
}

function hex(value: number, width = 4): string {
  return value.toString(16).toUpperCase().padStart(width, '0');
}

export interface EmojiCodes {
  codePoints: string;
  html: string;
  css: string;
  js: string;
  json: string;
  utf8: string;
  count: number;
}

/** The emoji written out for code: code points, HTML, CSS, JavaScript, JSON and UTF-8. */
export function emojiCodes(char: string): EmojiCodes {
  const points = Array.from(char).map((part) => part.codePointAt(0)!);
  const units: number[] = [];
  for (let index = 0; index < char.length; index += 1) units.push(char.charCodeAt(index));
  const bytes = new TextEncoder().encode(char);
  return {
    codePoints: points.map((value) => code`U+${hex(value)}`).join(' '),
    html: points.map((value) => code`&#x${hex(value, 1)};`).join(''),
    // An escape ends at the next backslash, so none needs a space after it.
    css: points.map((value) => code`\\${hex(value, 1)}`).join(''),
    js: points.map((value) => code`\\u{${hex(value, 1)}}`).join(''),
    json: units.map((value) => code`\\u${hex(value)}`).join(''),
    utf8: Array.from(bytes, (byte) => hex(byte, 2)).join(' '),
    count: points.length,
  };
}

/** Capital first letter, for a name shown as a heading. */
export function displayName(name: string): string {
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/** The readout for a chosen emoji, in the skin tone chosen. */
export function emojiReadout(emoji: Emoji, tone: ToneKey, catalog: Catalog): Readout {
  const char = withTone(emoji, tone, catalog);
  const codes = emojiCodes(char);
  const group = catalog.groups.find((candidate) => candidate.key === emoji.group);
  const rows: ReadoutRow[] = [
    { label: s.rowEmoji, value: char, copy: true },
    { label: s.rowName, value: emoji.name, copy: true },
    {
      label: s.rowCodePoints,
      value: codes.codePoints,
      mono: true,
      copy: true,
      hint: s.codePointCount(codes.count),
    },
    { label: s.rowHtml, value: codes.html, mono: true, copy: true },
    { label: s.rowCss, value: codes.css, mono: true, copy: true },
    { label: s.rowJs, value: codes.js, mono: true, copy: true },
    { label: s.rowJson, value: codes.json, mono: true, copy: true },
    { label: s.rowUtf8, value: codes.utf8, mono: true, copy: true },
    { label: s.rowSlug, value: emoji.slug, mono: true, copy: true, hint: s.slugHint },
  ];
  if (group) rows.push({ label: s.rowGroup, value: groupLabel(group) });
  rows.push({ label: s.rowVersion, value: s.versionValue(emoji.version) });
  if (emoji.toneVersion !== null) {
    rows.push({ label: s.rowToneVersion, value: s.versionValue(emoji.toneVersion) });
  }
  return {
    summary: { tone: 'ok', text: s.chosen(emoji.name) },
    sections: [{ kind: 'rows', rows }],
  };
}

/**
 * Decides from two drawings of an emoji whether the device drew it as one colour picture.
 * `red` and `blue` are RGBA pixels of the emoji drawn with those fill colours: a colour emoji
 * font ignores the fill, while a box, a black-and-white symbol or a missing glyph follows it
 * or draws nothing. `width` is the measured width of the text and `em` the font size: a sequence
 * the device does not know falls apart into two or more pictures side by side.
 */
export function judgeGlyph(
  red: ArrayLike<number>,
  blue: ArrayLike<number>,
  width: number,
  em: number,
  sequence: boolean,
): boolean {
  let inked = 0;
  let follows = 0;
  for (let index = 0; index + 3 < red.length && index + 3 < blue.length; index += 4) {
    const alphaA = red[index + 3]!;
    const alphaB = blue[index + 3]!;
    if (alphaA < 48 && alphaB < 48) continue;
    inked += 1;
    const shift = Math.max(
      Math.abs(red[index]! - blue[index]!),
      Math.abs(red[index + 1]! - blue[index + 1]!),
      Math.abs(red[index + 2]! - blue[index + 2]!),
    );
    if (shift > 96) follows += 1;
  }
  if (inked < 8) return false;
  if (follows > inked * 0.25) return false;
  if (sequence && width > em * 1.6) return false;
  return true;
}

/** Whether an emoji is more than one character to draw (so it may fall apart). */
export function isSequence(char: string): boolean {
  return Array.from(char.replaceAll(VS16, '')).length > 1;
}

export type NavKey =
  'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown' | 'Home' | 'End' | 'PageUp' | 'PageDown';

/** Where a key moves the focus in a grid of `count` cells laid out `columns` wide. */
export function nextIndex(current: number, key: NavKey, count: number, columns: number): number {
  if (count <= 0) return -1;
  const cols = Math.max(1, Math.floor(columns));
  const page = cols * 5;
  const last = count - 1;
  const at = Math.min(Math.max(current, 0), last);
  switch (key) {
    case 'ArrowLeft':
      return Math.max(0, at - 1);
    case 'ArrowRight':
      return Math.min(last, at + 1);
    case 'ArrowUp':
      return at - cols >= 0 ? at - cols : at;
    case 'ArrowDown':
      return at + cols <= last ? at + cols : at;
    case 'Home':
      return 0;
    case 'End':
      return last;
    case 'PageUp':
      return at - page >= 0 ? at - page : at % cols;
    case 'PageDown': {
      if (at + page <= last) return at + page;
      // The same column on the last row that has one, so the focus does not jump sideways.
      let down = at;
      while (down + cols <= last) down += cols;
      return down;
    }
  }
}
