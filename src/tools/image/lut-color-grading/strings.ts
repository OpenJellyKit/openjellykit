import { formatNumber } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('image/lut-color-grading', {
  look: 'Built-in look',
  lookHelp: 'Used when no .cube file is added. A .cube file always wins.',
  warm: 'Warm',
  cool: 'Cool',
  tealOrange: 'Teal and orange',
  faded: 'Faded film',
  bleach: 'Bleach bypass',
  intensity: 'Intensity',
  intensityHelp: '100 % applies the LUT in full; lower mixes it with the original.',
  action: 'Apply LUT',
  dropFiles: 'Drop photos, and a .cube file if you have one',
  dropHint: 'JPEG, PNG, WebP, AVIF and more, plus one .cube LUT (1D or 3D)',
  grading: (done: number, total: number) => `Grading image ${done} of ${total}`,
  readingLut: 'Reading the LUT',
  lutFile: (size: number) => `${size} × ${size} × ${size} LUT`,
  lutFile1d: (size: number) => `1D LUT, ${size} entries`,
  lutUnreadable: 'Not a LUT this tool can read',
  dimensions: (width: number, height: number) => `${width} × ${height} px`,
  dimensionsAnimated: (width: number, height: number) =>
    `Animated, ${width} × ${height} px: only the first frame is kept`,
  // Errors are thrown in a worker, where a detail line is lost: each message stands alone.
  noImages: 'Add at least one photo to grade: a .cube file on its own has nothing to change.',
  twoLuts: 'Add one .cube file at a time. Remove the others from the list and try again.',
  noSize: 'This .cube file has no LUT_3D_SIZE or LUT_1D_SIZE line, so it is not a LUT.',
  badSize: (line: number) =>
    `Line ${line} of the .cube file gives a LUT size this tool cannot use: 3D LUTs may be 2 to 128 points a side, 1D LUTs 2 to 65,536 entries.`,
  badNumber: (line: number, count: number) =>
    `Line ${line} of the .cube file should hold ${count === 2 ? 'two' : 'three'} numbers and does not.`,
  badDomain: (line: number) =>
    `Line ${line} of the .cube file sets an input range whose minimum is not below its maximum.`,
  wrongCount: (expected: number, found: number) =>
    `The .cube file promises ${formatNumber(expected)} rows of colors but holds ${formatNumber(found)}. It may be cut short or damaged.`,
});
