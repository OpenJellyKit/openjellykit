import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('text/unicode-normalizer', {
  form: 'Normalization form',
  formHelp:
    'NFC composes, NFD decomposes. The K forms also replace look-alike variants such as ligatures, full-width and circled letters.',
  inputLabel: 'Text to normalize',
  inputPlaceholder: 'Paste text whose accents, ligatures or full-width letters you want to check',
  resultTitle: 'Normalized text',
  emptyHint: 'Paste or type some text to see its normalized form and every character that changes.',
  alreadyNormal: (form: string) => `This text is already in ${form}. Nothing changes.`,
  changedSummary: (changed: number, form: string) =>
    `${pluralize(changed, 'character')} ${changed === 1 ? 'changes' : 'change'} in ${form}.`,
  changedStat: 'Characters changed',
  distinctStat: 'Different changes',
  codePointsStat: 'Code points',
  codePointsHint: (before: string, after: string) => `${before} before, ${after} after`,
  normalized: (form: string) => `Text in ${form}`,
  changes: 'What changed',
  original: 'Original',
  originalCodes: 'Code points',
  becomes: 'Becomes',
  becomesCodes: 'Code points',
  times: 'Times',
  removed: '(removed)',
  moreChanges: (shown: number, total: number) =>
    `The ${shown} most frequent of ${total} different changes are listed.`,
  sample:
    'Café written two ways: Café and Cafe\u0301.\nThe ﬁnal ﬂight left at ９:３０ from Ｇａｔｅ ①.\n\u212bngström units, the Kelvin sign \u212a, x² and ½ cup.',
});
