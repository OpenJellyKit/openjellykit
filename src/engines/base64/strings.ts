import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/base64', {
  invalid: 'That is not valid Base64.',
  badCharacter: (character: string) =>
    `The character "${character}" is not part of the Base64 alphabet.`,
  misplacedPadding: 'Padding ("=") may only appear at the very end.',
  badLength: 'The length is off by one character, so part of the data is missing.',
});
