import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/gif-encode', {
  noFrames: 'An animated GIF needs at least one frame.',
  tooManyFrames: (max: number) => `A GIF can be made from at most ${max} frames here.`,
  badSize: (max: number) => `Width and height must be whole numbers of pixels from 1 to ${max}.`,
  badFrame: (index: number) => `Frame ${index} does not match the width and height of the GIF.`,
  badColors: 'The number of colors must be a whole number from 2 to 256.',
  badDelay: (min: number, max: number) => `Each frame must show for ${min} to ${max} milliseconds.`,
  badPlays: (max: number) => `Play count must be 0 (forever) or a whole number up to ${max}.`,
  badPaletteSize: 'A GIF palette holds from 1 to 256 colors.',
  badPaletteEntry: 'Each palette color must be three whole numbers from 0 to 255.',
  badIndex: 'A pixel points at a color the palette does not have.',
  badPlacement: (index: number) => `Frame ${index} lies partly outside the picture.`,
  badDisposal: 'A frame’s disposal method must be 0, 1, 2 or 3.',
});
