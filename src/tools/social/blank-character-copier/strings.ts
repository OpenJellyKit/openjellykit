import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('social/blank-character-copier', {
  character: 'Character',
  count: 'How many',
  countHelp: 'Copies of the character, one after another.',
  times: 'times',
  noun: 'blank text',
  unknownCharacter: 'Choose a character from the list.',

  hangulFiller: 'Hangul filler',
  halfwidthHangulFiller: 'Half-width Hangul filler',
  brailleBlank: 'Braille blank',
  zeroWidthSpace: 'Zero-width space',
  wordJoiner: 'Word joiner',
  combiningGraphemeJoiner: 'Combining grapheme joiner',
  noBreakSpace: 'No-break space',
  enSpace: 'En space',
  emSpace: 'Em space',
  figureSpace: 'Figure space',
  thinSpace: 'Thin space',
  hairSpace: 'Hair space',
  ideographicSpace: 'Ideographic space',

  noteHangulFiller:
    'Not whitespace, and usually drawn as an empty gap about a letter wide. The usual choice for a name that looks empty in games and chat apps, although some apps now reject it or show it as a box.',
  noteHalfwidthHangulFiller:
    'A narrower form of the Hangul filler. Worth trying where the full one is refused, though fonts without Korean support may show a box.',
  noteBrailleBlank:
    'An empty braille cell: not whitespace, so text boxes rarely trim it. Often used to keep a blank line or a gap in a bio or caption, since a line holding only it is not seen as empty.',
  noteZeroWidthSpace:
    'Takes no room at all and lets a line break where it sits. Many sites strip it from names and usernames, so it works better inside text than on its own.',
  noteWordJoiner:
    'Takes no room and stops a line from breaking at that point. Like the zero-width space it is often stripped when it is the only character.',
  noteCombiningGraphemeJoiner:
    'An invisible combining mark with no width. Some fields accept it as a name where spaces are refused; others remove it.',
  noteNoBreakSpace:
    'Looks like a normal space but keeps the words on both sides on one line. Counted as whitespace, so most name fields trim it away.',
  noteEnSpace:
    'A space half the width of the type size. Whitespace, so it is trimmed from the ends of a field, but it survives between words.',
  noteEmSpace:
    'A space as wide as the type size, useful for indenting a line in a post. Whitespace, so it is trimmed from the ends of a field.',
  noteFigureSpace:
    'As wide as a digit, for lining up numbers in plain text. Whitespace that does not allow a line break.',
  noteThinSpace:
    'A narrow space, used before units or between groups of digits. Whitespace, so it is trimmed from the ends of a field.',
  noteHairSpace:
    'The narrowest visible space, for fine spacing between letters or around a dash. Whitespace, so it is trimmed from the ends of a field.',
  noteIdeographicSpace:
    'The full-width space of Chinese, Japanese and Korean text, about as wide as one of their characters. Whitespace, so it is trimmed from the ends of a field.',

  aboutTitle: 'About this character',
  name: 'Name',
  codePoint: 'Code point',
  whitespace: 'Counted as whitespace',
  width: 'Width',
  where: 'Where it works',
  htmlEntity: 'HTML',
  escape: 'JavaScript and JSON',
  length: 'Length',
  yes: 'Yes: forms and apps often trim it',
  no: 'No: rarely trimmed',
  zeroWidth: 'None',
  narrow: 'Narrow',
  medium: 'About a letter',
  wide: 'Wide',
  characters: (count: number) => pluralize(count, 'character'),
  utf16: (units: number) => `${pluralize(units, 'UTF-16 unit')} (what some counters show)`,
  caveat:
    'Apps change what they accept without notice. If a character is refused or shows as a box, try another one from the list.',
  allTitle: 'All blank characters',
  colName: 'Character',
  colCode: 'Code',
  colWidth: 'Width',
  colWhitespace: 'Whitespace',
  yesShort: 'Yes',
  noShort: 'No',
});
