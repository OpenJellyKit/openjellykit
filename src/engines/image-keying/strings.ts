import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/image-keying', {
  badColor: (value: string) => `“${value}” is not a colour. Use the form #rrggbb.`,
  badSize: 'The picture has no pixels to work on.',
  sizeMismatch: 'The pixel data does not match the picture size.',
  edgesTransparent:
    'The edges of this picture are already transparent, so there is no background colour to find.',
  edgesTransparentDetail: 'Pick the colour to remove instead.',
});
