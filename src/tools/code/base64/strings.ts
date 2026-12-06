import { defineStrings } from '@/lib/strings';

export const s = defineStrings('code/base64', {
  direction: 'Direction',
  encode: 'Encode',
  decode: 'Decode',
  urlSafe: 'URL-safe output',
  urlSafeHelp: 'Uses - and _ and drops the = padding.',
  inputLabel: 'Input',
  inputPlaceholder: 'Text to encode, or Base64 to decode',
  resultLabel: 'Result',
  sample: 'Pack my box with five dozen liquor jugs — 1234567890 ✓',
  binaryNote: (bytes: number) =>
    `This decodes to ${bytes} bytes of binary data rather than text, so it is shown as hexadecimal.`,
  bomNote:
    'The decoded text starts with a byte order mark (U+FEFF). It is invisible, and it is kept so that no bytes are lost.',
});
