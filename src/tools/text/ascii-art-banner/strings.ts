import { pluralize } from '@/lib/format';
import { defineStrings, plural } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('text/ascii-art-banner', {
  textLabel: 'Text',
  textPlaceholder: 'Type a word or a short line',
  sample: 'Hello, world',
  loadSample: 'Load a sample',
  clearText: 'Clear the text',
  optionsTitle: 'Options',

  font: 'Font',
  layout: 'Letter spacing',
  layoutHelp: 'How close the letters sit. Squeezed lets neighbouring letters share an edge.',
  layoutDefault: 'As the font prefers',
  layoutFull: 'Full width',
  layoutFitted: 'Touching',
  layoutSmush: 'Squeezed',
  layoutUniversal: 'Overlapping',
  wrap: 'Wrap long lines',
  width: 'Wrap at',
  columns: 'columns',
  align: 'Alignment',
  left: 'Left',
  center: 'Center',
  right: 'Right',
  comment: 'Comment marks',
  commentHelp: 'Puts comment marks around the banner so it can be pasted into code.',
  commentNone: 'None',
  commentSlash: '// on each line',
  commentHash: '# on each line',
  commentBlock: '/* around it */',
  commentHtml: '<!-- around it -->',

  // Font names, as their authors wrote them.
  fontAnsiCompact: 'ANSI Compact',
  fontClassy: 'Classy',
  fontCoderMini: 'Coder Mini',
  fontEmboss: 'Emboss',
  fontEmboss2: 'Emboss 2',
  fontFuture: 'Future',
  fontFutureSmooth: 'Future Smooth',
  fontFutureThin: 'Future Thin',
  fontPagga: 'Pagga',
  fontSmallBlock: 'Small Block',
  fontSmallBraille: 'Small Braille',
  fontLetter: 'Letter',

  // Each font's credit and terms, from the comment at the head of its file.
  creditCressot:
    'Font by Loic Cressot, who made it free to use and distribute under the MIT License.',
  creditHocevar:
    'Font by Sam Hocevar. Free software that may be passed on and changed under the WTFPL, version 2.',
  creditPagga:
    'Font by Sam Hocevar and pagga. Free software that may be passed on and changed under the WTFPL, version 2.',
  creditSmooth:
    'Font by Sam Hocevar, with rounded corners by John Goodliff. Free software that may be passed on and changed under the WTFPL, version 2.',
  creditThin:
    'Font by Sam Hocevar, with thin lines by John Goodliff. Free software that may be passed on and changed under the WTFPL, version 2.',
  creditPoli:
    'Font by Francesco Poli. Free software that may be passed on and changed under the WTFPL, version 2.',
  drawnWithAscii:
    'Draws English letters, digits and punctuation with plain ASCII characters only. Its few other characters (accented letters, ß, line and block shapes) are drawn with non-ASCII characters, so a banner that uses them is not plain ASCII.',
  drawnWithBlocks:
    'Drawn with Unicode block or line characters, which most monospace fonts show correctly.',
  drawnWithBraille: 'Drawn with Unicode braille dots, which most monospace fonts show correctly.',

  resultTitle: 'Banner',
  resultLabel: (text: string) => `Banner reading: ${text}`,
  downloadLabel: 'Download',
  emptyTitle: 'Nothing to draw yet',
  emptyText: 'Type some text and the banner appears here.',
  drawing: 'Drawing the banner',
  ready: (lines: number, columns: number) =>
    `Banner ready: ${pluralize(lines, 'line')}, ${pluralize(columns, 'column')} wide.`,
  leftOut: (count: number, list: string) =>
    plural(count, {
      one: `Left out 1 character this font has no letter for: ${list}.`,
      other: `Left out ${count} characters this font has no letters for: ${list}.`,
    }),
  nothingDrawable:
    'This font has no letters for any of these characters, so there is nothing to draw. Try another font.',
  tooLong: (max: number) => `The text is too long. This tool draws up to ${max} characters.`,
  tooManyLines: (max: number) => `The text has too many lines. This tool draws up to ${max}.`,
  fontFailed:
    'The font could not be loaded. If you are offline, open this page once while online and try again.',
  codePoint: (hex: string) => `U+${hex}`,
});
