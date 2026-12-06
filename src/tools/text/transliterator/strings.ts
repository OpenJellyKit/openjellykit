import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('text/transliterator', {
  cyrillic: 'Cyrillic scheme',
  russian: 'Russian: passports (ICAO)',
  ukrainian: 'Ukrainian: national, 2010',
  bulgarian: 'Bulgarian: official, 2009',
  serbian: 'Serbian: Latin alphabet',
  iso9: 'Other Slavic: ISO 9, letter for letter',
  cyrillicHelp: 'Greek is always written with the ELOT 743 transcription used on Greek passports.',
  inputLabel: 'Text to transliterate',
  inputPlaceholder: 'Paste Cyrillic or Greek text, for example “Москва” or “Αθήνα”',
  outputLabel: 'Latin letters',
  converted: (letters: number) => `Transliterated ${pluralize(letters, 'letter')}.`,
  convertedWithFallback: (letters: number, fallback: number) =>
    `Transliterated ${pluralize(letters, 'letter')}. ${pluralize(fallback, 'letter')} outside the chosen scheme ${fallback === 1 ? 'was' : 'were'} written with ISO 9.`,
  untouched: (letters: number, untouched: number) =>
    `Transliterated ${pluralize(letters, 'letter')}. ${pluralize(untouched, 'Cyrillic or Greek letter')} outside these schemes ${untouched === 1 ? 'was' : 'were'} left as written.`,
  untouchedAndFallback: (letters: number, fallback: number, untouched: number) =>
    `Transliterated ${pluralize(letters, 'letter')}. ${pluralize(fallback, 'letter')} outside the chosen scheme ${fallback === 1 ? 'was' : 'were'} written with ISO 9, and ${pluralize(untouched, 'Cyrillic or Greek letter')} outside these schemes ${untouched === 1 ? 'was' : 'were'} left as written.`,
  nothingToConvert: 'There are no Cyrillic or Greek letters in this text.',
  sample:
    'Москва, Санкт-Петербург, Щукина Юлия Сергеевна\nКиїв, Запоріжжя, Згорани\nСофия, България\nБеоград, Љубљана, Ђорђе\nΑθήνα, Θεσσαλονίκη, Ευαγγελία Μπακογιάννη',
});
