import {
  attributeOf,
  intrinsicSize,
  isSvgRoot,
  parseViewBox,
  readRootTag,
  type RootTag,
} from '@/engines/svg-document';
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import { byteLength } from '@/lib/text';
import type { Options } from './options';
import { s } from './strings';

export type IconFile = { name: string; text: string };

export type SpriteIcon = {
  id: string;
  /** The file the symbol came from. */
  file: string;
  /** The icon on its own, for a preview. */
  preview: string;
  snippet: string;
};

export type Sprite = {
  sprite: string;
  icons: SpriteIcon[];
  /** Sentences about files left out, renamed or given a default size. */
  notes: string[];
  bytes: number;
};

/** Root attributes that only make sense on a standalone file, or that a symbol must not carry. */
const DROPPED = new Set([
  'version',
  'baseprofile',
  'width',
  'height',
  'viewbox',
  'x',
  'y',
  'id',
  'class',
  'role',
  'focusable',
  'enable-background',
  'xml:space',
]);

function keepOnSymbol(name: string): boolean {
  const lower = name.toLowerCase();
  if (DROPPED.has(lower)) return false;
  return !(
    lower === 'xmlns' ||
    lower.startsWith('xmlns:') ||
    lower.startsWith('aria-') ||
    lower.startsWith('data-') ||
    lower.startsWith('on')
  );
}

function escapeAttribute(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
}

/** Letters, digits, hyphens and underscores only: what an ID needs to work in a URL and a CSS selector. */
export function cleanPrefix(prefix: string): string {
  return prefix
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9_-]+/g, '');
}

/** A symbol ID from a file name: lower case, accents dropped, anything else turned into hyphens. */
export function idFromName(name: string, prefix: string): string {
  const stem = name
    .replace(/^.*[\\/]/, '')
    .replace(/\.svgz?$/i, '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const id = `${cleanPrefix(prefix)}${stem || 'icon'}`;
  // An ID that starts with a digit or a hyphen is awkward in CSS selectors.
  return /^[0-9-]/.test(id) ? `icon-${id.replace(/^-+/, '')}` : id;
}

/** IDs for every file in order, numbered when two would be the same. */
export function uniqueIds(names: readonly string[], prefix: string): string[] {
  const taken = new Set<string>();
  return names.map((name) => {
    const wanted = idFromName(name, prefix);
    let id = wanted;
    for (let n = 2; taken.has(id); n += 1) id = `${wanted}-${n}`;
    taken.add(id);
    return id;
  });
}

export function usageSnippet(id: string, options: Pick<Options, 'usage' | 'spriteFile'>): string {
  const file = options.usage === 'external' ? escapeAttribute(options.spriteFile.trim()) : '';
  return code`<svg class="icon" aria-hidden="true"><use href="${file}#${id}"/></svg>`;
}

type SvgoParserError = Error & { reason: string; line: number; column: number };

function isParserError(error: unknown): error is SvgoParserError {
  return error instanceof Error && error.name === 'SvgoParserError';
}

const KEEP_PAINT = /^(?:none|currentcolor|inherit|transparent|context-fill|context-stroke)$/i;

/** Turns fill and stroke colors into currentColor; leaves none, gradients and patterns alone. */
const toCurrentColor = {
  name: 'toCurrentColor',
  fn: () => ({
    element: {
      enter: (node: { name: string; attributes: Record<string, string> }) => {
        for (const name of ['fill', 'stroke']) {
          const value = node.attributes[name]?.trim();
          if (value === undefined || KEEP_PAINT.test(value) || value.startsWith('url(')) continue;
          node.attributes[name] = 'currentColor';
        }
      },
    },
  }),
};

function viewBoxOf(root: RootTag): { viewBox: string; guessed: boolean } {
  const given = parseViewBox(attributeOf(root, 'viewBox'));
  if (given) {
    return {
      viewBox: `${given.minX} ${given.minY} ${given.width} ${given.height}`,
      guessed: false,
    };
  }
  const size = intrinsicSize(root);
  return { viewBox: `0 0 ${size.width} ${size.height}`, guessed: size.source === 'default' };
}

type Prepared = { id: string; file: string; symbol: string; preview: string; guessed: boolean };

async function prepareIcon(file: IconFile, id: string, options: Options): Promise<Prepared> {
  let original: RootTag;
  try {
    original = readRootTag(file.text);
  } catch (error) {
    if (error instanceof ToolError) throw new ToolError(s.notSvg(file.name), { cause: error });
    throw error;
  }
  if (!isSvgRoot(original) || original.name.includes(':')) throw new ToolError(s.notSvg(file.name));

  const { optimize } = await import('svgo/browser');
  let output: string;
  try {
    output = optimize(file.text, {
      multipass: options.optimize,
      plugins: [
        ...(options.optimize ? (['preset-default'] as const) : []),
        ...(options.currentColor ? (['convertStyleToAttrs', toCurrentColor] as const) : []),
        'removeScripts',
        // Each icon's own IDs (gradients, clip paths) get its symbol ID in front, so icons cannot clash.
        { name: 'prefixIds', params: { prefix: id, delim: '-' } },
      ],
    }).data;
  } catch (error) {
    if (isParserError(error)) {
      throw new ToolError(s.unreadable(file.name, error.line, error.column, error.reason), {
        cause: error,
      });
    }
    if (error instanceof RangeError) throw new ToolError(s.tooComplex(file.name), { cause: error });
    throw error;
  }

  const root = readRootTag(output);
  const close = output.lastIndexOf('</');
  const inner = root.selfClosing || close < root.end ? '' : output.slice(root.end, close).trim();
  const { viewBox, guessed } = viewBoxOf(original);
  const kept = root.attributes.filter((attribute) => keepOnSymbol(attribute.name));
  if (options.currentColor && !kept.some((attribute) => attribute.name === 'fill')) {
    // Shapes with no fill of their own paint black; this makes them follow the text color instead.
    kept.push({ name: 'fill', value: 'currentColor', start: 0, end: 0 });
  }
  const attributes = kept.map((a) => code` ${a.name}="${escapeAttribute(a.value)}"`).join('');
  const symbol = code`<symbol id="${id}" viewBox="${viewBox}"${attributes}>${inner}</symbol>`;
  const preview = code`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}"${attributes}>${inner}</svg>`;
  return { id, file: file.name, symbol, preview, guessed };
}

/**
 * Combines SVG files into one sprite of <symbol> elements. Files that cannot be
 * used are left out with a note; the sprite fails only when none can be used.
 */
export async function buildSprite(
  files: readonly IconFile[],
  options: Options,
  signal?: AbortSignal,
): Promise<Sprite> {
  const ids = uniqueIds(
    files.map((file) => file.name),
    options.prefix,
  );
  const notes: string[] = [];
  const prepared: Prepared[] = [];
  for (const [index, file] of files.entries()) {
    signal?.throwIfAborted();
    const id = ids[index] ?? 'icon';
    const wanted = idFromName(file.name, options.prefix);
    try {
      const icon = await prepareIcon(file, id, options);
      prepared.push(icon);
      if (id !== wanted) notes.push(s.renamed(file.name, id));
      if (icon.guessed) notes.push(s.noSize(file.name));
    } catch (error) {
      if (!(error instanceof ToolError)) throw error;
      notes.push(error.message);
    }
  }
  if (prepared.length === 0) throw new ToolError(s.noIcons);

  const xlink = prepared.some((icon) => icon.symbol.includes('xlink:'));
  const open = code`<svg xmlns="http://www.w3.org/2000/svg"${xlink ? ' xmlns:xlink="http://www.w3.org/1999/xlink"' : ''} aria-hidden="true" width="0" height="0" style="position: absolute">`;
  const sprite = [open, ...prepared.map((icon) => `  ${icon.symbol}`), '</svg>'].join('\n');
  return {
    sprite,
    icons: prepared.map((icon) => ({
      id: icon.id,
      file: icon.file,
      preview: icon.preview,
      snippet: usageSnippet(icon.id, options),
    })),
    notes,
    bytes: byteLength(sprite),
  };
}
