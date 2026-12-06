import { defineStrings } from '@/lib/strings';

export const s = defineStrings('image/threshold-image', {
  mode: 'Cutoff',
  manual: 'Fixed',
  auto: 'Automatic',
  cutoff: 'Brightness cutoff',
  cutoffHelp: 'Brightness at or above this becomes white.',
  dither: 'Dithering',
  ditherNone: 'None',
  ditherDiffusion: 'Error diffusion (Floyd–Steinberg)',
  ditherOrdered: 'Ordered (Bayer)',
  action: 'Convert to black and white',
  px: 'px',
  dropImagesHere: 'Drop images here',
  dimensions: (width: number, height: number) => `${width} × ${height} px`,
  dimensionsAnimated: (width: number, height: number) =>
    `${width} × ${height} px, animated: only the first frame is used`,
});
