import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('text/dot-case', {
  separator: 'Join words with',
  dot: 'Dot .',
  slash: 'Slash /',
  backslash: 'Backslash \\',
  letters: 'Letters',
  lower: 'lowercase',
  keep: 'As typed',
  upper: 'UPPERCASE',
  inputLabel: 'Names or phrases, one per line',
  inputPlaceholder: 'Type or paste names to convert',
  outputLabel: 'Converted',
  sample:
    'user profile settings\nparseHTTPResponse\nMAX_RETRY_COUNT\nbackground-color\nCrème Brûlée recipe',
});
