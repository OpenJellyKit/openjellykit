import { defineStrings } from '@/lib/strings';

export const s = defineStrings('code/uuid-generator', {
  version: 'Version',
  v4Random: 'v4 random',
  v7TimeOrdered: 'v7 time-ordered',
  uppercase: 'Uppercase',
  hyphens: 'Hyphens',
  braces: 'Braces',
  wrapsEachIdIn: 'Wraps each id in { } as some Windows tools expect.',
});
