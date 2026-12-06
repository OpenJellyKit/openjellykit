import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('security/homoglyph-detector', {
  inputLabel: 'Text or domain name',
  placeholder: 'Paste a domain, a link, a username or any text',
  // The first line uses Cyrillic а, р and ӏ; the second a zero-width space; the third is plain.
  sample:
    'https://аррӏе.com/login\nPlease reset your pass​word at microsoft.com\nxn--80ak6aa92e.com',
  resultTitle: 'Findings',
  emptyHint:
    'Paste a domain, a link or any text. Characters from other alphabets that look like Latin letters, hidden characters and words that mix scripts are pointed out.',

  empty: 'Paste some text to check.',

  // Summaries
  summaryLookalikes: (count: number) =>
    `${pluralize(count, 'lookalike character')} found: this text is not what it seems`,
  summaryHidden: (count: number) => `${pluralize(count, 'hidden character')} found`,
  summaryMixed: (count: number) => `${pluralize(count, 'word mixes', 'words mix')} scripts`,
  summaryCompat: (count: number) => `${pluralize(count, 'styled variant')} of ordinary letters`,
  summarySpaces: (count: number) => `${pluralize(count, 'unusual space')} found`,
  summaryClean: 'No lookalikes, hidden characters or mixed scripts found',

  // Stats
  characters: 'Characters',
  lookalikes: 'Lookalikes',
  hidden: 'Hidden',
  scripts: 'Scripts',

  highlighted: 'Text, with suspect characters marked',
  hiddenMarker: (code: string) => `[${code}]`,
  truncatedNote: (shown: number) =>
    `Only the first ${shown} characters are shown marked; the counts cover all of the text.`,

  findings: 'Suspect characters',
  colPosition: 'Position',
  colCharacter: 'Character',
  colCode: 'Code point',
  colScript: 'Script',
  colLooksLike: 'Looks like',
  colKind: 'Kind',
  moreFindings: (shown: number, total: number) =>
    `Showing the first ${shown} of ${total} suspect characters.`,
  kindLookalike: 'Lookalike letter',
  kindWholeScript: 'Lookalike word',
  kindForeign: 'Different script from the rest of the word',
  kindCompat: 'Styled variant',
  kindInvisible: 'Invisible',
  kindBidi: 'Direction control',
  kindSpace: 'Unusual space',
  invisibleGlyph: '(invisible)',
  spaceGlyph: '(space)',
  noTarget: '—',

  mixedWords: 'Words that mix scripts',
  colWord: 'Word',
  colScripts: 'Scripts',
  listJoin: ', ',
  plus: ' + ',
  moreWords: (shown: number, total: number) => `Showing the first ${shown} of ${total} words.`,

  scriptsUsed: 'Scripts in the text',
  letterCount: (count: number) => pluralize(count, 'letter'),

  readsAs: 'What it imitates',
  readsAsNote:
    'The text with each lookalike replaced by the letter it imitates and hidden characters removed. Compare this with what you expected.',

  domain: 'Domain name',
  domainUnicode: 'As displayed',
  domainAscii: 'As sent (Punycode)',
  domainImitates: 'Imitates',
  domainSpoofNote: (imitated: string) =>
    `This domain is built from lookalike characters and is not ${imitated}. Do not enter passwords or payment details on it.`,
  domainPunycodeNote:
    'Punycode (xn--) is how browsers send non-Latin domain names. A browser may show either form; both name the same site.',
  domainInvalid: 'This domain name cannot be converted to Punycode; browsers will not open it.',

  bidiNote:
    'Direction controls reorder how text is displayed, so what you see can differ from what is stored. In source code this is known as a Trojan Source attack.',
  invisibleNote:
    'Hidden characters take no space on screen but are part of the text: two strings that look the same will not match, and a filter or search can be evaded.',
  wholeScriptNote:
    'Some words are written entirely in another alphabet using only letters that look Latin, so they read as an English word but are not.',
  mixedNote:
    'Mixing alphabets inside one word is rare in genuine text and common in spoofed names. Latin mixed with Japanese, Chinese or Korean is normal and not reported.',
  limitNote:
    'Lookalikes are found with a built-in table of the most commonly abused characters, not the full Unicode list, and how alike two characters look depends on the font.',

  // Scripts
  scriptLatin: 'Latin',
  scriptCyrillic: 'Cyrillic',
  scriptGreek: 'Greek',
  scriptArmenian: 'Armenian',
  scriptGeorgian: 'Georgian',
  scriptCherokee: 'Cherokee',
  scriptLisu: 'Lisu',
  scriptCoptic: 'Coptic',
  scriptHebrew: 'Hebrew',
  scriptArabic: 'Arabic',
  scriptSyriac: 'Syriac',
  scriptThaana: 'Thaana',
  scriptDevanagari: 'Devanagari',
  scriptBengali: 'Bengali',
  scriptGurmukhi: 'Gurmukhi',
  scriptGujarati: 'Gujarati',
  scriptTamil: 'Tamil',
  scriptTelugu: 'Telugu',
  scriptKannada: 'Kannada',
  scriptMalayalam: 'Malayalam',
  scriptSinhala: 'Sinhala',
  scriptThai: 'Thai',
  scriptLao: 'Lao',
  scriptMyanmar: 'Myanmar',
  scriptKhmer: 'Khmer',
  scriptTibetan: 'Tibetan',
  scriptEthiopic: 'Ethiopic',
  scriptHan: 'Han (Chinese)',
  scriptHiragana: 'Hiragana',
  scriptKatakana: 'Katakana',
  scriptBopomofo: 'Bopomofo',
  scriptHangul: 'Hangul (Korean)',
  scriptMongolian: 'Mongolian',
  scriptCanadian: 'Canadian Aboriginal',
  scriptTifinagh: 'Tifinagh',
  scriptRunic: 'Runic',
  scriptOgham: 'Ogham',
  scriptOther: 'Other',
  scriptCommon: 'Shared (punctuation, digits, symbols)',
});
