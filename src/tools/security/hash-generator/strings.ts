import { defineStrings } from '@/lib/strings';

export const s = defineStrings('security/hash-generator', {
  output: 'Output',
  hex: 'Hex',
  base64: 'Base64',
  uppercase: 'Uppercase',
  compareWithOptional: 'Compare with (optional)',
  pasteAPublishedChecksum: 'Paste a published checksum',
  text: 'Text',
  typeOrPasteTextTo: 'Type or paste text to hash',
  theQuickBrownFox: 'The quick brown fox jumps over the lazy dog',
  orHashAFile: 'Or hash a file',
  anyTypeAnySize: 'Any type, any size',
  hashes: 'Hashes',
  enterTextOrChoose: 'Enter text or choose a file to see its hashes.',
  readingFile: 'Reading file',
  notCollisionResistant: 'Not collision resistant',
  matchTheHashYou: (matchName: string | undefined) =>
    `Match: the hash you pasted is the ${matchName} of this input.`,
  noMatchTheHash: 'No match: the hash you pasted is not any of these.',
  hashesOf: (size: string) => `Hashes of ${size}`,
});
