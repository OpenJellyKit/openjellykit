import { pluralize } from '@/lib/format';
import { defineStrings, plural } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('code/unicode-character-inspector', {
  view: 'Show',
  characters: 'Characters',
  graphemes: 'Graphemes',
  encodings: 'Encodings',
  escapes: 'Escapes',
  viewHelp:
    'Characters lists every code point with its name and properties; Graphemes groups them as a reader sees them.',

  inputLabel: 'Text',
  inputPlaceholder: 'Paste text to see every character in it',
  orChooseFile: 'Or open a text file',
  sample: 'Pay pаypal.com 👨‍👩‍👧 café 🇺🇸 x​y',
  resultTitle: 'Characters',
  emptyHint: 'Paste text to see each character’s code point, name, script and bytes.',

  summaryClean: (graphemes: number, codePoints: number) =>
    `${pluralize(graphemes, 'character')} (${pluralize(codePoints, 'code point')}); nothing hidden or look-alike found.`,
  summaryFlagged: (graphemes: number, codePoints: number, flagged: number) =>
    `${pluralize(graphemes, 'character')} (${pluralize(codePoints, 'code point')}); ${plural(flagged, { one: '1 needs', other: `${flagged} need` })} a second look.`,
  summarySpoof: (words: number) =>
    plural(words, {
      one: 'One word mixes scripts, the way spoofed names are made.',
      other: `${words} words mix scripts, the way spoofed names are made.`,
    }),

  statGraphemes: 'Graphemes',
  statGraphemesHint: 'Characters as a reader counts them',
  statCodePoints: 'Code points',
  statUtf16: 'UTF-16 units',
  statUtf16Hint: 'What JavaScript’s length counts',
  statUtf8: 'UTF-8 bytes',

  mixedScript: (word: string, scripts: string) => `“${word}” mixes ${scripts}.`,
  moreMixed: (count: number) => `…and ${pluralize(count, 'more word')}.`,
  bidiFound: (count: number) =>
    `${pluralize(count, 'bidirectional control')} can make text display in a different order from how it is stored, a trick used to hide code and file names.`,
  invisibleFound: (count: number) =>
    `${pluralize(count, 'invisible character')}: zero-width, formatting or unusual space characters that do not show but change the text.`,
  controlFound: (count: number) =>
    `${pluralize(count, 'control character')} other than tab and line breaks.`,
  lookalikeFound: (count: number) =>
    `${pluralize(count, 'character')} ${count === 1 ? 'looks' : 'look'} like ASCII letters or digits but ${count === 1 ? 'is' : 'are'} not.`,
  unassignedFound: (count: number, version: string) =>
    `${pluralize(count, 'code point')} ${count === 1 ? 'is' : 'are'} not assigned in Unicode ${version}, the version this tool knows. A newer character shows here as unassigned.`,
  privateUseFound: (count: number) =>
    `${pluralize(count, 'private-use character')}: their meaning depends on the font or program that made them.`,
  surrogateFound: (count: number) =>
    `${pluralize(count, 'unpaired surrogate')}: broken halves of a character, which cannot be saved as UTF-8 and become U+FFFD (�) when they are.`,
  noncharacterFound: (count: number) =>
    `${pluralize(count, 'noncharacter')}: code points reserved for programs’ internal use, not for text.`,
  noSegmenter:
    'This browser cannot split text into graphemes, so each code point is counted as one.',
  rowsCapped: (shown: number, total: number) =>
    `The table lists the first ${shown} of ${total}; the counts above cover all of them.`,

  number: '#',
  char: 'Char',
  codePoint: 'Code point',
  name: 'Name',
  category: 'Category',
  script: 'Script',
  block: 'Block',
  notes: 'Notes',
  grapheme: 'Grapheme',
  codePoints: 'Code points',
  names: 'Names',
  utf8: 'UTF-8',
  utf16: 'UTF-16',
  utf32: 'UTF-32',
  html: 'HTML',
  javascript: 'JavaScript',
  css: 'CSS',
  python: 'Python',
  noBlock: 'No block',
  cannotEncode: 'cannot be encoded',

  standIn: (label: string) => `⟨${label}⟩`,
  withBase: (mark: string) => `◌${mark}`,
  nameJoin: ' + ',
  noteJoin: '; ',
  scriptList: (first: string, last: string) => `${first} and ${last}`,
  scriptListSeparator: ', ',
  unnamedControl: (alias: string) => `<control> ${alias}`,
  unnamedPrivateUse: '<private use>',
  unnamedUnassigned: '<unassigned>',
  unnamedSurrogate: '<unpaired surrogate>',
  unnamedNoncharacter: '<noncharacter>',
  unnamedOther: '<no name>',

  noteInvisible: 'invisible',
  noteSpace: 'unusual space',
  noteControl: 'control',
  noteFormat: 'formatting',
  noteBidi: 'reorders text',
  noteCombining: 'combining mark',
  noteJoinerInSequence: 'part of a sequence',
  noteLookalike: (ascii: string) => `looks like “${ascii}”`,
  notePrivateUse: 'private use',
  noteUnassigned: 'unassigned',
  noteSurrogate: 'unpaired surrogate',
  noteNoncharacter: 'noncharacter',
  noteMixedScript: 'in a mixed-script word',

  scriptCommon: 'Common',
  scriptInherited: 'Inherited',
  scriptUnknown: 'Unknown',

  categoryName: (code: string): string =>
    (
      ({
        Lu: 'Uppercase letter',
        Ll: 'Lowercase letter',
        Lt: 'Titlecase letter',
        Lm: 'Modifier letter',
        Lo: 'Other letter',
        Mn: 'Nonspacing mark',
        Mc: 'Spacing mark',
        Me: 'Enclosing mark',
        Nd: 'Decimal number',
        Nl: 'Letter number',
        No: 'Other number',
        Pc: 'Connector punctuation',
        Pd: 'Dash punctuation',
        Ps: 'Open punctuation',
        Pe: 'Close punctuation',
        Pi: 'Initial punctuation',
        Pf: 'Final punctuation',
        Po: 'Other punctuation',
        Sm: 'Math symbol',
        Sc: 'Currency symbol',
        Sk: 'Modifier symbol',
        So: 'Other symbol',
        Zs: 'Space separator',
        Zl: 'Line separator',
        Zp: 'Paragraph separator',
        Cc: 'Control',
        Cf: 'Format',
        Cs: 'Surrogate',
        Co: 'Private use',
        Cn: 'Unassigned',
      }) as Record<string, string>
    )[code] ?? code,
  categoryLabel: (name: string, code: string) => `${name} (${code})`,
});
