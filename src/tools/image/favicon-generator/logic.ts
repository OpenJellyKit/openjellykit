import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import { charCount } from '@/lib/text';
import type { Options } from './options';
import { s } from './strings';

export type Rect = { x: number; y: number; width: number; height: number };
export type Shape = Options['shape'];

export type IconLayout = {
  /** The background, or null for a transparent icon. */
  tile: { shape: Exclude<Shape, 'none'>; radius: number; color: string } | null;
  /** The square the logo or text is fitted into. */
  content: Rect;
};

/** The sizes inside favicon.ico: what browsers pick from for tabs, bookmarks and the taskbar. */
export const ICO_SIZES = [16, 32, 48] as const;

/** The PNG files of the package. The touch icon is opaque: iOS fills transparency with black. */
export const PNG_FILES = [
  { name: 'favicon-16x16.png', size: 16, opaque: false },
  { name: 'favicon-32x32.png', size: 32, opaque: false },
  { name: 'apple-touch-icon.png', size: 180, opaque: true },
  { name: 'android-chrome-192x192.png', size: 192, opaque: false },
  { name: 'android-chrome-512x512.png', size: 512, opaque: false },
] as const;

export const PREVIEW_SIZE = 512;
export const MAX_TEXT = 3;

/** A rounded square's corner radius, as a share of the side (close to what phones use). */
const ROUNDING = 0.22;
/** The largest square inside a circle is 1/√2 of its diameter; a little more still looks right. */
const CIRCLE_CONTENT = 0.8;

/**
 * Where the background and the content go on an icon `size` pixels square. `opaque` turns a
 * transparent or shaped background into a full square (for the Apple touch icon), filled with the
 * background color or white.
 */
export function iconLayout(
  size: number,
  options: Pick<Options, 'shape' | 'padding' | 'tileColor'>,
  opaque = false,
): IconLayout {
  const shape = opaque ? 'square' : options.shape;
  const color = options.shape === 'none' ? '#ffffff' : options.tileColor;
  const tile =
    shape === 'none'
      ? null
      : {
          shape,
          color,
          radius: shape === 'circle' ? size / 2 : shape === 'rounded' ? size * ROUNDING : 0,
        };
  const share = Math.min(Math.max(options.padding, 0), 40) / 100;
  const inner = size * (1 - 2 * share) * (options.shape === 'circle' ? CIRCLE_CONTENT : 1);
  const side = Math.max(1, inner);
  const offset = (size - side) / 2;
  return { tile, content: { x: offset, y: offset, width: side, height: side } };
}

/** `source` scaled to fit inside `box`, centred, keeping its proportions. */
export function containRect(source: { width: number; height: number }, box: Rect): Rect {
  if (source.width <= 0 || source.height <= 0) return { ...box, width: 0, height: 0 };
  const scale = Math.min(box.width / source.width, box.height / source.height);
  const width = source.width * scale;
  const height = source.height * scale;
  return {
    x: box.x + (box.width - width) / 2,
    y: box.y + (box.height - height) / 2,
    width,
    height,
  };
}

/** The text to draw, trimmed. Throws a `ToolError` for empty text or more than three characters. */
export function iconText(text: string): string {
  const trimmed = text.trim();
  const count = charCount(trimmed);
  if (count === 0) throw new ToolError(s.emptyText);
  if (count > MAX_TEXT) throw new ToolError(s.longText(count, MAX_TEXT));
  return trimmed;
}

/** Whether the text holds an emoji, whose look depends on the device's emoji font. */
export function hasEmoji(text: string): boolean {
  return /\p{Extended_Pictographic}/u.test(text);
}

/** A first guess at the font size: more characters need smaller type to fit across. */
export function startingFontSize(boxSide: number, characters: number): number {
  const share = characters <= 1 ? 0.8 : characters === 2 ? 0.62 : 0.46;
  return boxSide * share;
}

/** Shrinks a font size so text measured at `fontSize` fits inside `max`, never growing it. */
export function fitFontSize(
  fontSize: number,
  measured: { width: number; height: number },
  max: { width: number; height: number },
): number {
  const scale = Math.min(
    1,
    measured.width > 0 ? max.width / measured.width : 1,
    measured.height > 0 ? max.height / measured.height : 1,
  );
  return fontSize * scale;
}

const FAMILIES: Record<Options['font'], string> = {
  sans: code`ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif`,
  serif: code`ui-serif, Georgia, "Times New Roman", serif`,
  mono: code`ui-monospace, Menlo, Consolas, "Courier New", monospace`,
};

/** The CSS font shorthand for the canvas. */
export function fontCss(px: number, font: Options['font'], bold: boolean): string {
  return code`${bold ? 700 : 400} ${Math.max(1, Math.round(px * 100) / 100)}px ${FAMILIES[font]}`;
}

/**
 * The baseline position that centres the measured ink of the text in the box, from the font's
 * actual bounding box rather than its em box (which leaves capitals sitting high).
 */
export function centredBaseline(box: Rect, ascent: number, descent: number): number {
  return box.y + box.height / 2 + (ascent - descent) / 2;
}

/**
 * Where to start text drawn left-aligned so that its ink, which reaches `left` before and `right`
 * after the start point, is centred across the box.
 */
export function centredStart(box: Rect, left: number, right: number): number {
  return box.x + box.width / 2 - (right - left) / 2;
}

/** The tags that link the package's files, for the page's <head>. */
export function htmlTags(themeColor: string): string {
  return code`<link rel="icon" href="/favicon.ico" sizes="16x16 32x32 48x48">
<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">
<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png">
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
<meta name="theme-color" content="${themeColor}">`;
}

/** The first `count` characters as a person sees them, so an emoji or accent is never split. */
function firstCharacters(text: string, count: number): string {
  if (typeof Intl === 'undefined' || !('Segmenter' in Intl))
    return [...text].slice(0, count).join('');
  let out = '';
  let taken = 0;
  for (const { segment } of new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(
    text,
  )) {
    if (taken === count) break;
    out += segment;
    taken += 1;
  }
  return out;
}

/** The web app manifest, as formatted JSON. */
export function manifestJson(
  options: Pick<Options, 'appName' | 'themeColor' | 'shape' | 'tileColor'>,
): string {
  // An empty name stops browsers offering to install the site.
  const name = options.appName.trim() || s.defaultAppName;
  const manifest = {
    name,
    short_name: firstCharacters(name, 12).trim(),
    icons: [
      { src: '/android-chrome-192x192.png', sizes: '192x192', type: 'image/png' },
      { src: '/android-chrome-512x512.png', sizes: '512x512', type: 'image/png' },
    ],
    theme_color: options.themeColor,
    background_color: options.shape === 'none' ? '#ffffff' : options.tileColor,
    display: 'standalone',
  };
  return `${JSON.stringify(manifest, null, 2)}\n`;
}

/**
 * The sizes to step down through when shrinking a picture a long way: halving each time keeps
 * detail that a single large reduction loses in browsers that sample only nearby pixels.
 */
export function downscaleSteps(from: number, to: number): number[] {
  const steps: number[] = [];
  let current = from;
  while (current / 2 > to * 1.5) {
    current = Math.round(current / 2);
    steps.push(current);
  }
  return steps;
}
