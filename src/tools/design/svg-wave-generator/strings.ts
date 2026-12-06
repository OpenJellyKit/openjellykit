import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('design/svg-wave-generator', {
  px: 'px',
  width: 'Width',
  height: 'Height',
  layers: 'Layers',
  layersHelp: 'Stacked waves, each a little lower and in a color between the two below.',
  amplitude: 'Amplitude',
  amplitudeHelp: 'How tall the crests are, as a share of the height.',
  frequency: 'Frequency',
  frequencyHelp: 'How many crests fit across the width.',
  waves: 'waves',
  shape: 'Shape',
  smooth: 'Smooth',
  peaks: 'Peaks',
  steps: 'Steps',
  edge: 'Wave sits at',
  bottom: 'Bottom',
  top: 'Top',
  seed: 'Variation',
  seedHelp: 'Shifts each layer and varies its height. The same number always gives the same waves.',
  front: 'Front color',
  back: 'Back color',
  fillBackground: 'Fill the background',
  background: 'Background color',
  svg: 'SVG',
  css: 'CSS',
  downloadSvg: 'Download SVG',
  alt: (layers: number, waves: string) =>
    layers === 1
      ? `A wave divider with ${waves} crests`
      : `${layers} stacked wave layers with ${waves} crests each`,
});
