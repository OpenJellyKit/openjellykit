import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/pdf-stamp', {
  needsDrawing: 'This text has characters the built-in PDF fonts cannot draw.',
  needsDrawingDetail: 'Use plain Latin letters and digits, or run this in a browser.',
  noDrawingSurface: 'This browser could not draw the text to embed it.',
  badColor: (value: string) => `“${value}” is not a color. Use the form #1a2b3c.`,
  badSize: 'Choose a text size between 4 and 200 points.',
  badMargin: 'Choose a margin between 0 and 200 millimetres.',
});
