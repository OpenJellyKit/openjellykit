import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('calc/aspect-ratio-calculator', {
  formTitle: 'Dimensions',
  resultTitle: 'Ratio',
  width: 'Width',
  height: 'Height',
  scaleSide: 'Scale by',
  byWidth: 'New width',
  byHeight: 'New height',
  targetWidth: 'New width',
  targetHeight: 'New height',
  targetHelp: 'The other side is worked out to keep the same ratio.',
  enterSize: 'Enter a width and a height greater than zero.',
  enterTarget: 'Enter a new size greater than zero.',
  ratio: 'Aspect ratio',
  decimal: 'As a decimal',
  decimalValue: (value: string) => `${value} : 1`,
  exactly: (name: string) => `Exactly ${name}`,
  closeTo: (name: string, percent: string, wider: boolean) =>
    `Close to ${name} (${percent}% ${wider ? 'wider' : 'narrower'})`,
  noCommonName: 'Not close to a common ratio',
  orientation: 'Orientation',
  landscape: 'Landscape',
  portrait: 'Portrait',
  square: 'Square',
  scaled: 'Scaled size',
  newSize: 'New size',
  size: (width: string, height: string) => `${width} × ${height}`,
  exactOther: 'Exact other side',
  roundedNote: (exact: string, rounded: string) =>
    `The exact value is ${exact}; the size above rounds it to ${rounded} whole units.`,
  evenSize: 'Nearest even size',
  evenHint: 'Many video encoders need both sides to be even numbers.',
  scale: 'Scale factor',
  scaleValue: (percent: string) => `${percent}%`,
});
