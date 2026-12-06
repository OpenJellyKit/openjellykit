import { defineStrings, plural } from '@/lib/strings';

/** Every word this tool shows. */
export const s = defineStrings('image/signature-generator', {
  penTitle: 'Pen',
  reset: 'Reset pen settings',
  ink: 'Ink',
  darkBlue: 'Dark blue',
  black: 'Black',
  otherColor: 'Other',
  customColor: 'Ink color',
  thickness: 'Thickness',
  vary: 'Vary the width',
  varyHelp: 'Thinner where you move fast, or where you press lightly with a stylus.',
  pngHeight: 'PNG height',
  pixelsHigh: (pixels: number) => `${pixels} px`,

  surfaceTitle: 'Sign here',
  surfaceLabel: (strokes: number) =>
    strokes === 0
      ? 'Signature drawing area, empty'
      : plural(strokes, {
          one: `Signature drawing area with ${strokes} stroke`,
          other: `Signature drawing area with ${strokes} strokes`,
        }),
  undo: 'Undo',
  redo: 'Redo',
  clear: 'Clear',
  strokes: (count: number) =>
    count === 0
      ? 'Nothing drawn yet'
      : plural(count, { one: `${count} stroke drawn`, other: `${count} strokes drawn` }),
  howToDraw:
    'Draw with a mouse, a finger or a stylus. The drawing itself cannot be made with a keyboard or a screen reader; every button and setting around it can.',
  notKept:
    'Nothing is saved: the drawing exists only in this page, and leaving or reloading the page discards it.',

  downloadPng: 'Download PNG',
  downloadSvg: 'Download SVG',
  pngWillBe: (width: number, height: number) =>
    `The PNG will be ${width} × ${height} pixels, trimmed to the ink, on a transparent background.`,
  pngNarrowed: (width: number, height: number, most: number) =>
    `The PNG will be ${width} × ${height} pixels, trimmed to the ink: less tall than chosen, because it is kept to ${most.toLocaleString('en-US')} pixels across.`,
  nothingDrawn: 'Draw your signature first.',
});
