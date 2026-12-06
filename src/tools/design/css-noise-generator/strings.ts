import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('design/css-noise-generator', {
  noiseType: 'Noise',
  fractal: 'Soft grain',
  turbulence: 'Rough',
  frequency: 'Fineness',
  frequencyHelp: 'Higher values give smaller, finer grain.',
  octaves: 'Detail layers',
  seed: 'Seed',
  seedHelp: 'Change it for a different random grain with the same settings.',
  opacity: 'Strength',
  monochrome: 'Grey grain only',
  tile: 'Tile size',
  px: 'px',
  color: 'Surface color',
  blend: 'Blend with the color',
  normal: 'Normal',
  multiply: 'Multiply',
  overlay: 'Overlay',
  softLight: 'Soft light',
  css: 'CSS',
  uriOnly: 'Data URI',
  downloadSvg: 'Download SVG',
  size: (bytes: string) => `The data URI is ${bytes}.`,
  describe: (strength: number, color: string) =>
    `Grain texture at ${strength}% strength over ${color}`,
});
