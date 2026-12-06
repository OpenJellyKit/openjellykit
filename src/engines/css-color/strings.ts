import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/css-color', {
  empty: 'Enter a color.',
  notAColor: (text: string) => `“${text}” is not a color this tool recognises.`,
  examples:
    'Try a hex code such as #0b7c78, rgb(11 124 120), hsl(178 84% 26%), oklch(52% 0.09 190) or a name such as teal.',
  tooLong: 'That is too long to be a color.',
});
