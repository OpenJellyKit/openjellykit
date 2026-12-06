/**
 * The facts a result bar states about what a tool made: what a file may be
 * renamed to, and what can honestly be said about sizes. Pure functions, so
 * the rules can be tested without a browser.
 */
import { extensionOf, fileNameOf, mimeFromName } from './files';

/** "report.final.pdf" -> { stem: "report.final", extension: ".pdf" }. */
export function splitFileName(name: string): { stem: string; extension: string } {
  const extension = extensionOf(name);
  if (!extension) return { stem: name, extension: '' };
  // Sliced from the name, not rebuilt, so "SCAN.PDF" keeps its capitals.
  return {
    stem: name.slice(0, name.length - extension.length - 1),
    extension: name.slice(name.length - extension.length - 1),
  };
}

const FORBIDDEN = new Set('<>:"/\\|?*');

/** Without control characters and the characters file systems reserve. */
function safeCharacters(text: string): string {
  return [...text]
    .filter((character) => {
      const point = character.codePointAt(0) ?? 0;
      return point > 31 && point !== 127 && !FORBIDDEN.has(character);
    })
    .join('');
}

const MAX_STEM = 120;

/**
 * The name a file gets when a person types a new one. The extension is fixed:
 * it says what the file is, and typing it again does not double it.
 * Characters no file system takes are dropped. Null when nothing usable is
 * left, which means "keep the old name".
 */
export function renameFile(original: string, typed: string): string | null {
  const { extension } = splitFileName(fileNameOf(original));
  let stem = safeCharacters(typed).replace(/\s+/g, ' ').trim();
  if (extension && stem.toLowerCase().endsWith(extension.toLowerCase())) {
    stem = stem.slice(0, -extension.length);
  }
  // A leading dot hides a file; Windows drops trailing dots and spaces.
  stem = stem.replace(/^[. ]+/, '').replace(/[. ]+$/, '');
  if (!stem) return null;
  // By code point, so a long name is never cut through the middle of an emoji.
  return `${[...stem].slice(0, MAX_STEM).join('')}${extension}`;
}

type Sized = { name: string; type?: string; size: number };

/** One input and what was made from it. */
export type SizePair = { input: Sized; outputs: readonly Sized[] };

export type SizeStory =
  /** Each output is its input in the same format: a percentage means something. */
  | { kind: 'change'; before: number; after: number; percent: number }
  /** One output per input, in another format: both sizes, no percentage. */
  | { kind: 'sizes'; before: number; after: number }
  /** Inputs became some other number of files: only what was made. */
  | { kind: 'made'; count: number; after: number };

const SAME_FORMAT: Record<string, string> = { jpeg: 'jpg', tif: 'tiff', htm: 'html', mpeg: 'mpg' };

function formatOf(file: Sized): string {
  const extension = extensionOf(fileNameOf(file.name));
  if (extension) return SAME_FORMAT[extension] ?? extension;
  return file.type || mimeFromName(file.name);
}

/**
 * What can be said about sizes after a run. A percentage is only honest when
 * the job was to make the same thing smaller (compress, resize): one output
 * per input, in the input's own format. After a conversion, a split or an
 * extraction it compares unlike things, so it is left out.
 */
export function sizeStory(pairs: readonly SizePair[]): SizeStory | null {
  if (pairs.length === 0) return null;
  const before = pairs.reduce((sum, pair) => sum + pair.input.size, 0);
  const outputs = pairs.flatMap((pair) => pair.outputs);
  const after = outputs.reduce((sum, file) => sum + file.size, 0);
  if (outputs.length === 0) return null;
  if (!pairs.every((pair) => pair.outputs.length === 1)) {
    return { kind: 'made', count: outputs.length, after };
  }
  const sameFormat = pairs.every((pair) => {
    const [output] = pair.outputs;
    return output !== undefined && formatOf(pair.input) === formatOf(output);
  });
  if (!sameFormat || !(before > 0)) return { kind: 'sizes', before, after };
  return { kind: 'change', before, after, percent: Math.round(((after - before) / before) * 100) };
}

/** Whether a file is a picture a browser can redraw for the clipboard. */
export function isRasterImage(file: { name: string; type?: string }): boolean {
  const type = file.type || mimeFromName(file.name);
  return type.startsWith('image/') && type !== 'image/svg+xml';
}
