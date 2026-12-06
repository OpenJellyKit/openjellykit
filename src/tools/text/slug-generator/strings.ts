import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('text/slug-generator', {
  separator: 'Separator',
  hyphen: 'Hyphen -',
  underscore: 'Underscore _',
  maxLength: 'Maximum length',
  characters: 'characters',
  maxLengthHelp: 'Longer slugs are cut at the last whole word. 0 means no limit.',
  lowercase: 'Lowercase',
  asciiOnly: 'Latin letters and digits only',
  asciiOnlyHelp:
    'Accents are always removed. Turn this off to keep letters from other scripts, such as Cyrillic or Chinese.',
  inputLabel: 'Titles, one per line',
  inputPlaceholder: 'Type or paste a title or heading',
  outputLabel: 'Slugs',
  sample:
    '10 Tips for Writing Better Headlines\nCrème Brûlée: A Beginner’s Guide\nWhy Zürich’s Trams Run on Time (2026 Edition)\nSmørrebrød & Æbleskiver — Danish Classics',
  nothingLeft: 'Nothing is left once letters outside the Latin alphabet are removed.',
  nothingLeftDetail:
    'This tool does not transliterate scripts such as Cyrillic, Greek or Chinese. Turn off “Latin letters and digits only” to keep them in the slug.',
});
