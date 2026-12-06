import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/secure-random', {
  noGenerator:
    'This browser has no secure random number generator, so nothing can be generated safely.',
  tooManyBytes: (max: number) => `Ask for at most ${max} random bytes at a time.`,
  notHex: 'That is not hexadecimal text.',
});
