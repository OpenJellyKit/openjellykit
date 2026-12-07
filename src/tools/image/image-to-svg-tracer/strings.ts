import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('image/image-to-svg-tracer', {
  // Getting a picture
  dropTitle: 'Drop a logo, icon or drawing, paste it, or choose one',
  dropHint: 'PNG, JPEG, WebP, GIF or HEIC. It is traced here, on your device.',
  opening: 'Opening the picture…',
  drawingSample: 'Drawing the sample…',
  sampleName: 'sample-emblem.png',
  sampleNote: 'This is a sample emblem. Drop, paste or choose a picture of your own to trace it.',
  sampleAlt: 'The sample: a round emblem of two snowy peaks under a ring-shaped sun',
  startNote:
    'See it work on this sample emblem first, or drop in a logo, an icon or a drawing of your own.',
  traceSample: 'Trace the sample',
  trySample: 'Try the sample emblem',
  trySampleWord: 'Sample',
  warningTitle: 'Large file',
  noPicture: 'This picture has no pixels to trace.',
  tooLarge: 'This picture has too many pixels to trace in one go.',

  // Options
  mode: 'Mode',
  modeColor: 'Color',
  modeBw: 'Black & white',
  modeGray: 'Grayscale',
  colors: 'Colors',
  colorsHelp: 'The most colors the drawing may use. Fewer are used when the picture has fewer.',
  shades: 'Shades',
  shadesHelp: 'How many tones of gray the picture is reduced to.',
  threshold: 'Threshold',
  thresholdHelp: 'Everything darker than this becomes ink. Raise it to catch faint lines.',
  invert: 'Invert',
  invertHelp: 'Trace the light parts instead: for a white logo on a dark background.',
  smoothing: 'Smoothing',
  smoothingHelp: '0 keeps straight edges only. Higher rounds more corners into curves.',
  detail: 'Detail',
  detailHelp: 'How closely paths follow the pixels. Lower gives simpler shapes and a smaller file.',
  speckle: 'Despeckle',
  speckleHelp: 'Blobs smaller than this many pixels are merged into what surrounds them.',
  clean: 'Reduce noise',
  cleanHelp: 'Softens the picture a little first. Helps with JPEG artifacts around edges.',
  removeBackground: 'Remove background',
  removeBackgroundHelp:
    'Leaves out the color around the edge of the picture, so the SVG is transparent there.',
  percent: '%',
  px: 'px',
  settings: 'Trace settings',
  reset: 'Reset',

  // The stage
  preview: 'Preview',
  view: 'View',
  viewSvg: 'SVG',
  viewSplit: 'Split',
  viewSide: 'Side by side',
  viewOutline: 'Outline',
  checker: 'Show transparency checkerboard',
  checkerWord: 'Checkerboard',
  original: 'Original',
  traced: 'SVG',
  tracing: 'Tracing…',
  svgAlt: (name: string) => `${name} traced as an SVG`,
  originalAlt: (name: string) => `${name}, the original picture`,
  outlineAlt: (name: string, paths: number) =>
    `Outline of ${name}: ${pluralize(paths, 'traced path')} drawn as wireframe`,
  splitLabel: 'Position of the divider between the original and the SVG',
  splitValue: (percent: number) => `${percent}% original`,
  sourceFooter: (name: string, width: string, height: string) =>
    `${name} · ${width} × ${height} px`,
  tracedAt: (width: string, height: string) => `Traced at ${width} × ${height} px`,
  nothingTitle: 'Nothing to trace at these settings',
  nothingBw: 'No part of the picture is on the ink side of the threshold. Move it, or use Invert.',
  nothingColor: 'Every part of the picture is transparent or was removed as background.',

  // Stats
  stats: 'Result',
  statPaths: 'Paths',
  statColors: 'Colors',
  colorsUsed: 'Colors in the drawing',
  statNodes: 'Points',
  statSize: 'SVG size',
  statOriginal: 'Original',
  sizeChange: (percent: string) => `The SVG is ${percent}% of the size of the original file.`,
  backgroundRemoved: (hex: string) => `Background ${hex} removed`,

  // Result
  resultLabel: 'Traced SVG',
  ready: 'SVG ready',
  readyDetail: (paths: number, colors: number, size: string) =>
    `${pluralize(paths, 'path')}, ${pluralize(colors, 'color')}, ${size}`,
  copySvg: 'Copy SVG',
  copyResult: 'Copy SVG to clipboard',
  save: 'Save',
  saveNamed: (name: string) => `Save ${name}`,
  download: 'Download .svg',
  downloadNamed: (name: string) => `Download ${name}`,
  announce: (paths: number, colors: number, size: string) =>
    `Traced: ${pluralize(paths, 'path')} in ${pluralize(colors, 'color')}, ${size}.`,

  // Code
  codeTitle: 'SVG code',
  codeLabel: 'SVG code of the traced picture',
  showCode: 'Show SVG code',
  hideCode: 'Hide SVG code',
  codeCut: (shown: string, total: string) =>
    `Showing the first ${shown} of ${total}. Copy and Download give the whole file.`,
});
