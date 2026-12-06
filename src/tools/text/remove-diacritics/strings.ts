import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('text/remove-diacritics', {
  plainLetters: 'Replace letters like ø, ł, ß and æ',
  plainLettersHelp:
    'These letters have no accent to remove, so they are spelled out in plain Latin.',
  vowelMarks: 'Remove Hebrew and Arabic vowel marks',
  inputLabel: 'Text with accents',
  inputPlaceholder: 'Type or paste text such as “Crème brûlée à São Paulo”',
  outputLabel: 'Plain text',
  removed: (marks: number, letters: number) =>
    letters === 0
      ? `Removed ${pluralize(marks, 'mark')}.`
      : `Removed ${pluralize(marks, 'mark')} and replaced ${pluralize(letters, 'letter')}.`,
  nothingToRemove: 'No accents or diacritics were found.',
  sample:
    'Crème brûlée, jalapeño and açaí: the café menu in São Paulo.\nZürich, Kraków, Ærøskøbing and Đà Nẵng are on the itinerary.\nStraße, Łódź, naïve, résumé, coöperate, Ελλάδα.',
});
