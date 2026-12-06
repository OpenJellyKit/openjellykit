import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/image-filters', {
  badColor: (text: string) => `“${text}” is not a colour in #rrggbb form.`,
  badPixels: 'The picture data does not match its width and height.',
  unknownEffect: (name: string) => `There is no effect called “${name}”.`,
});
