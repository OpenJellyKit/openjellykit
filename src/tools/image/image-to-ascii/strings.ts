import { defineStrings } from '@/lib/strings';

export const s = defineStrings('image/image-to-ascii', {
  style: 'Style',
  characters: 'Characters',
  blocks: 'Shading blocks',
  html: 'Coloured HTML',
  columns: 'Width',
  columnsUnit: 'chars',
  columnsHelp: 'Characters per line. The number of lines follows from the picture’s shape.',
  invert: 'Light on dark',
  invertHelp: 'For showing the art on a dark background, such as a terminal.',
  dropAnImage: 'Drop an image here',
  resultTitle: 'Text art',
  emptyHint: 'Choose an image to turn it into text art.',
  opening: 'Opening the image',
  size: (columns: number, rows: number) => `${columns} × ${rows} characters`,
  sizeAnimated: (columns: number, rows: number) =>
    `${columns} × ${rows} characters, from the first frame of an animated image`,
  art: 'Art',
  htmlSource: 'HTML',
  htmlNote:
    'Copy the code and save it in a file ending in .html, then open it in a browser. Colours are rounded to 4,096 shades to keep the file small.',
  textNote:
    'Paste it where a monospaced font is used, such as a code block, or it will not line up.',
  htmlTitle: 'Text art',
});
