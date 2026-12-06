import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('design/noise-texture-generator', {
  width: 'Width',
  height: 'Height',
  px: 'px',
  grain: 'Grain size',
  grainHelp: 'Each speck covers this many pixels across.',
  opacity: 'Strength',
  mode: 'Noise color',
  mono: 'Grey',
  color: 'Colored',
  tint: 'One color',
  tintColor: 'Speck color',
  transparent: 'Transparent background',
  background: 'Background color',
  seed: 'Seed',
  seedHelp: 'Change it for a different random texture with the same settings.',
  badSize: (max: number) => `Width and height must be whole numbers from 1 to ${max} pixels.`,
  describe: (width: number, height: number, strength: number) =>
    `Noise texture, ${width} by ${height} pixels, at ${strength}% strength`,
});
