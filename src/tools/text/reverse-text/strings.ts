import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('text/reverse-text', {
  mode: 'Reverse',
  characters: 'Characters',
  words: 'Word order',
  scope: 'Apply to',
  eachLine: 'Each line',
  wholeText: 'Whole text',
  scopeHelp: 'Each line keeps the lines where they are; whole text turns the lines around too.',
  inputLabel: 'Input',
  outputLabel: 'Reversed',
  placeholder: 'Type or paste text to turn around…',
  sample: 'Never odd or even.\nThe quick brown fox jumps over the lazy dog 🦊\nCafé déjà vu 👍🏽 🇯🇵',
});
