import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('image/signature-extractor', {
  sensitivity: 'Sensitivity',
  sensitivityHelp:
    'Raise it if faint strokes go missing; lower it if paper texture or shadows show.',
  ink: 'Ink color',
  original: 'Original',
  black: 'Black',
  blue: 'Blue',
  custom: 'Custom',
  color: 'Color',
  despeckle: 'Remove specks',
  despeckleHelp: 'Drops isolated dots of dust or grain smaller than a pen dot.',
  trim: 'Trim to the signature',
  padding: 'Padding',
  px: 'px',
  action: 'Extract signature',
  dropTitle: 'Drop a photo or scan of a signature',
  decoding: 'Reading the image',
  extracting: 'Separating the ink',
  saving: 'Saving the PNG',
  dimensions: (width: number, height: number) => `${width} × ${height} px`,
  noInk:
    'No ink was found. Photograph the signature on plain light paper, close up and evenly lit, or raise the sensitivity.',
});
