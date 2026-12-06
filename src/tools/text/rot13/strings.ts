import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('text/rot13', {
  cipher: 'Cipher',
  rot13: 'ROT13',
  caesar: 'Caesar shift',
  rot47: 'ROT47',
  shift: 'Shift',
  direction: 'Direction',
  encode: 'Encode',
  decode: 'Decode',
  rotateDigits: 'Rotate digits too (ROT5)',
  rotateDigitsHelp: 'Turns 0–9 by five places as well, a combination sometimes called ROT18.',
  inputLabel: 'Text',
  inputPlaceholder: 'Type or paste text to rotate…',
  outputLabel: 'Result',
  sample: 'Why did the chicken cross the road?\nGb trg gb gur bgure fvqr!',
  badShift: 'Choose a shift from 1 to 25.',
});
