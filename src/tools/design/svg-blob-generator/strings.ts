import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('design/svg-blob-generator', {
  px: 'px',
  seed: 'Shape number',
  seedHelp: 'Change it for a new shape. The same number always gives the same blob.',
  points: 'Complexity',
  pointsHelp: 'How many points the outline passes through: fewer gives rounder, simpler blobs.',
  randomness: 'Randomness',
  randomnessHelp: '0 is a perfect polygon or circle; higher values pull points in further.',
  smoothness: 'Smoothness',
  smoothnessHelp: '100 gives full curves; 0 joins the points with straight lines.',
  size: 'Size',
  style: 'Style',
  fill: 'Fill',
  gradient: 'Gradient',
  outline: 'Outline',
  color: 'Color',
  color2: 'Second color',
  strokeWidth: 'Line width',
  svg: 'SVG',
  pathData: 'Path data',
  downloadSvg: 'Download SVG',
  alt: (points: number) => `An organic blob shape drawn through ${points} points`,
});
