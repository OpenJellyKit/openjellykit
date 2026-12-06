import { ToolError } from '@/lib/errors';
import type { Readout } from '@/lib/readout';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

export type Width = 'zero' | 'narrow' | 'medium' | 'wide';

export type BlankCharacter = {
  codePoint: number;
  name: string;
  note: string;
  /** Has the Unicode White_Space property, so String.prototype.trim and most forms remove it. */
  whitespace: boolean;
  width: Width;
};

/*
 * The White_Space values come from the Unicode Character Database
 * (PropList.txt); the tests check them against the engine's own \s class,
 * which is defined by the same property.
 */
export const CHARACTERS = {
  'hangul-filler': {
    codePoint: 0x3164,
    name: s.hangulFiller,
    note: s.noteHangulFiller,
    whitespace: false,
    width: 'medium',
  },
  'halfwidth-hangul-filler': {
    codePoint: 0xffa0,
    name: s.halfwidthHangulFiller,
    note: s.noteHalfwidthHangulFiller,
    whitespace: false,
    width: 'narrow',
  },
  'braille-blank': {
    codePoint: 0x2800,
    name: s.brailleBlank,
    note: s.noteBrailleBlank,
    whitespace: false,
    width: 'medium',
  },
  'zero-width-space': {
    codePoint: 0x200b,
    name: s.zeroWidthSpace,
    note: s.noteZeroWidthSpace,
    whitespace: false,
    width: 'zero',
  },
  'word-joiner': {
    codePoint: 0x2060,
    name: s.wordJoiner,
    note: s.noteWordJoiner,
    whitespace: false,
    width: 'zero',
  },
  'combining-grapheme-joiner': {
    codePoint: 0x034f,
    name: s.combiningGraphemeJoiner,
    note: s.noteCombiningGraphemeJoiner,
    whitespace: false,
    width: 'zero',
  },
  'no-break-space': {
    codePoint: 0x00a0,
    name: s.noBreakSpace,
    note: s.noteNoBreakSpace,
    whitespace: true,
    width: 'narrow',
  },
  'en-space': {
    codePoint: 0x2002,
    name: s.enSpace,
    note: s.noteEnSpace,
    whitespace: true,
    width: 'medium',
  },
  'em-space': {
    codePoint: 0x2003,
    name: s.emSpace,
    note: s.noteEmSpace,
    whitespace: true,
    width: 'wide',
  },
  'figure-space': {
    codePoint: 0x2007,
    name: s.figureSpace,
    note: s.noteFigureSpace,
    whitespace: true,
    width: 'medium',
  },
  'thin-space': {
    codePoint: 0x2009,
    name: s.thinSpace,
    note: s.noteThinSpace,
    whitespace: true,
    width: 'narrow',
  },
  'hair-space': {
    codePoint: 0x200a,
    name: s.hairSpace,
    note: s.noteHairSpace,
    whitespace: true,
    width: 'narrow',
  },
  'ideographic-space': {
    codePoint: 0x3000,
    name: s.ideographicSpace,
    note: s.noteIdeographicSpace,
    whitespace: true,
    width: 'wide',
  },
} as const satisfies Record<string, BlankCharacter>;

export type CharacterId = keyof typeof CHARACTERS;

export const MAX_COUNT = 500;

/** "U+3164". */
export function codePointLabel(codePoint: number): string {
  return code`U+${codePoint.toString(16).toUpperCase().padStart(4, '0')}`;
}

/** The character as an HTML numeric reference: "&#x3164;". */
export function htmlReference(codePoint: number): string {
  return code`&#x${codePoint.toString(16).toUpperCase()};`;
}

/** The character as a JavaScript or JSON escape: "ㅤ". All of these are in the BMP. */
export function jsEscape(codePoint: number): string {
  return code`\\u${codePoint.toString(16).toUpperCase().padStart(4, '0')}`;
}

function characterOf(id: string): BlankCharacter {
  const found = (CHARACTERS as Record<string, BlankCharacter>)[id];
  if (!found || !Object.hasOwn(CHARACTERS, id)) throw new ToolError(s.unknownCharacter);
  return found;
}

/** The chosen character repeated `count` times (rounded, at least 1, at most MAX_COUNT). */
export function blankText(options: Pick<Options, 'character' | 'count'>): string {
  const character = characterOf(options.character);
  const count = Number.isFinite(options.count)
    ? Math.min(MAX_COUNT, Math.max(1, Math.round(options.count)))
    : 1;
  return String.fromCodePoint(character.codePoint).repeat(count);
}

const WIDTH_LABEL: Record<Width, string> = {
  zero: s.zeroWidth,
  narrow: s.narrow,
  medium: s.medium,
  wide: s.wide,
};

/** What a person needs to know about the chosen character, and the others to try. */
export function describe(value: string, options: Pick<Options, 'character'>): Readout {
  const character = characterOf(options.character);
  return {
    sections: [
      {
        kind: 'rows',
        title: s.aboutTitle,
        rows: [
          { label: s.name, value: character.name },
          { label: s.codePoint, value: codePointLabel(character.codePoint), mono: true },
          {
            label: s.length,
            value: s.characters(Array.from(value).length),
            hint: s.utf16(value.length),
          },
          { label: s.width, value: WIDTH_LABEL[character.width] },
          {
            label: s.whitespace,
            value: character.whitespace ? s.yes : s.no,
            tone: character.whitespace ? 'warn' : 'ok',
          },
          { label: s.where, value: character.note },
          {
            label: s.htmlEntity,
            value: htmlReference(character.codePoint),
            mono: true,
            copy: true,
          },
          { label: s.escape, value: jsEscape(character.codePoint), mono: true, copy: true },
        ],
      },
      { kind: 'note', tone: 'info', text: s.caveat },
      {
        kind: 'table',
        title: s.allTitle,
        columns: [s.colName, s.colCode, s.colWidth, s.colWhitespace],
        rows: Object.values(CHARACTERS).map((c: BlankCharacter) => [
          c.name,
          codePointLabel(c.codePoint),
          WIDTH_LABEL[c.width],
          c.whitespace ? s.yesShort : s.noShort,
        ]),
      },
    ],
  };
}
