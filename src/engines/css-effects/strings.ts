import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/css-effects', {
  notAColor: (value: string) => `“${value}” is not a color in #rrggbb form.`,
});
