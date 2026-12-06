import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('security/random-bytes-generator', {
  size: 'Size',
  bytes: 'bytes',
  showAs: 'Show as',
  hex: 'Hex',
  base64: 'Base64',
  base64url: 'Base64URL',
  noun: 'value',
  nounPlural: 'values',
  chooseSize: (min: number, max: number) => `Choose a size from ${min} to ${max} bytes.`,
  sizeSummary: (bytes: number, bits: number) =>
    `${pluralize(bytes, 'byte')}, ${pluralize(bits, 'bit')} of randomness.`,
  sameBytes: 'The same bytes in each encoding',
});
