import { formatNumber } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('text/classical-ciphers', {
  cipher: 'Cipher',
  caesar: 'Caesar',
  vigenere: 'Vigenère',
  atbash: 'Atbash',
  affine: 'Affine',
  railFence: 'Rail fence',
  direction: 'Direction',
  encode: 'Encode',
  decode: 'Decode',
  shift: 'Shift',
  key: 'Keyword',
  keyPlaceholder: 'LEMON',
  multiplier: 'Multiplier (a)',
  multiplierHelp: 'Only values with no factor in common with 26 can be decoded.',
  offset: 'Offset (b)',
  rails: 'Rails',
  bruteForce: 'Try every shift',
  bruteForceHelp: 'Lists all 25 shifts, the likeliest English first.',
  inputLabel: 'Input',
  outputLabel: 'Result',
  placeholder: 'Type a message to encode, or paste a ciphertext and choose Decode…',
  sample: 'Meet me by the old oak tree at midnight. Bring the map!',
  noKeyLetters: 'The keyword needs at least one letter from A to Z.',
  noInverse:
    'That multiplier shares a factor with 26, so different letters would encode the same way. Choose an odd multiplier other than 13.',
  candidate: (shift: number, preview: string) => `Shift ${formatNumber(shift, 0)}: ${preview}`,
  bestShift: (shift: number) =>
    `The likeliest shift is ${formatNumber(shift, 0)}. Set Shift to it and turn off Try every shift to decode the whole text.`,
  noLetters: 'There are no letters from A to Z to score, so the shifts are listed in order.',
  lettersOnly:
    'Only the letters A to Z are changed; accented letters, digits, spaces and punctuation are kept as they are.',
});
