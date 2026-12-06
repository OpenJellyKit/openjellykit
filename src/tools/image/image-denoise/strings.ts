import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('image/image-denoise', {
  method: 'Filter',
  median: 'Median',
  bilateral: 'Bilateral',
  radius: 'Radius',
  radiusHelp: 'How far around each pixel to look. Larger removes coarser noise but takes longer.',
  strength: 'Strength',
  medianStrengthHelp: 'How much of the filtered result to use; lower keeps more of the original.',
  bilateralStrengthHelp:
    'How different a neighbour may be and still be averaged in. Higher smooths more, edges included.',
  px: 'px',
  percent: '%',
  action: 'Reduce noise',
  dropImagesHere: 'Drop images here',
  working: 'Filtering',
  dimensions: (width: number, height: number) => `${width} × ${height} px`,
  dimensionsAnimated: (width: number, height: number) =>
    `${width} × ${height} px, animated: only the first frame is used`,
});
