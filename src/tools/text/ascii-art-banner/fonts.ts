import { s } from './strings';

/*
 * The fonts this tool offers. Each one was chosen because the comment at the
 * head of its file says it may be passed on (MIT or WTFPL); the credit shown
 * beside it restates that comment. Each is loaded only when it is picked, by
 * its own import(), so the bundler makes one small chunk per font and the
 * library never fetches a font file itself.
 */

export type FontId =
  | 'ansi-compact'
  | 'classy'
  | 'coder-mini'
  | 'emboss'
  | 'emboss-2'
  | 'future'
  | 'future-smooth'
  | 'future-thin'
  | 'pagga'
  | 'small-block'
  | 'small-braille'
  | 'letter';

export type FontInfo = {
  label: string;
  credit: string;
  /** What the font draws with, so the page can say whether it is plain ASCII. */
  drawsWith: 'ascii' | 'blocks' | 'braille';
  load: () => Promise<{ default: string }>;
};

export const FONTS: Record<FontId, FontInfo> = {
  'ansi-compact': {
    label: s.fontAnsiCompact,
    credit: s.creditCressot,
    drawsWith: 'blocks',
    load: () => import('figlet/importable-fonts/ANSI Compact.js'),
  },
  classy: {
    label: s.fontClassy,
    credit: s.creditCressot,
    drawsWith: 'blocks',
    load: () => import('figlet/importable-fonts/Classy.js'),
  },
  'coder-mini': {
    label: s.fontCoderMini,
    credit: s.creditCressot,
    drawsWith: 'blocks',
    load: () => import('figlet/importable-fonts/Coder Mini.js'),
  },
  emboss: {
    label: s.fontEmboss,
    credit: s.creditHocevar,
    drawsWith: 'blocks',
    load: () => import('figlet/importable-fonts/Emboss.js'),
  },
  'emboss-2': {
    label: s.fontEmboss2,
    credit: s.creditHocevar,
    drawsWith: 'blocks',
    load: () => import('figlet/importable-fonts/Emboss 2.js'),
  },
  future: {
    label: s.fontFuture,
    credit: s.creditHocevar,
    drawsWith: 'blocks',
    load: () => import('figlet/importable-fonts/Future.js'),
  },
  'future-smooth': {
    label: s.fontFutureSmooth,
    credit: s.creditSmooth,
    drawsWith: 'blocks',
    load: () => import('figlet/importable-fonts/Future Smooth.js'),
  },
  'future-thin': {
    label: s.fontFutureThin,
    credit: s.creditThin,
    drawsWith: 'blocks',
    load: () => import('figlet/importable-fonts/Future Thin.js'),
  },
  pagga: {
    label: s.fontPagga,
    credit: s.creditPagga,
    drawsWith: 'blocks',
    load: () => import('figlet/importable-fonts/Pagga.js'),
  },
  'small-block': {
    label: s.fontSmallBlock,
    credit: s.creditHocevar,
    drawsWith: 'blocks',
    load: () => import('figlet/importable-fonts/Small Block.js'),
  },
  'small-braille': {
    label: s.fontSmallBraille,
    credit: s.creditHocevar,
    drawsWith: 'braille',
    load: () => import('figlet/importable-fonts/Small Braille.js'),
  },
  letter: {
    label: s.fontLetter,
    credit: s.creditPoli,
    drawsWith: 'ascii',
    load: () => import('figlet/importable-fonts/Letter.js'),
  },
};

export const FONT_IDS = Object.keys(FONTS) as FontId[];

export const FONT_LABELS = Object.fromEntries(
  FONT_IDS.map((id) => [id, FONTS[id].label]),
) as Record<FontId, string>;
