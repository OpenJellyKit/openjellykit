import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import { s } from './strings';
import { BACKGROUNDS, THEMES, type BackgroundId, type Theme, type ThemeId } from './themes';

export const MAX_LINES = 400;
export const MAX_COLUMNS = 240;
/** Under the iOS Safari canvas ceiling (about 16.7 million pixels, 4096 on a side for safety). */
export const MAX_PIXELS = 16_000_000;
export const MAX_SIDE = 8192;
export const MONO_STACK = code`ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace`;
export const SANS_STACK = code`system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif`;

export type Token = { text: string; scope: string | null };
export type Line = Token[];

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
    if (name[0] === '#') {
      const point =
        name[1] === 'x' || name[1] === 'X'
          ? Number.parseInt(name.slice(2), 16)
          : Number(name.slice(1));
      return Number.isFinite(point) && point <= 0x10ffff ? String.fromCodePoint(point) : whole;
    }
    return ENTITIES[name.toLowerCase()] ?? whole;
  });
}

/**
 * Turns highlight.js output (escaped text in nested `<span class="hljs-…">`)
 * into lines of tokens. Each token takes the innermost scope around it. This
 * reads only the markup highlight.js itself writes; nothing is rendered as HTML.
 */
export function parseHighlighted(html: string): Line[] {
  const lines: Line[] = [[]];
  const stack: (string | null)[] = [];
  const pattern = /<span class="([^"]*)">|<\/span>|([^<]+)/g;
  for (const match of html.matchAll(pattern)) {
    if (match[1] !== undefined) {
      const first = match[1].split(/\s+/).find((name) => name.startsWith('hljs-'));
      stack.push(first ? first.slice(5) : (stack.at(-1) ?? null));
    } else if (match[0] === '</span>') {
      stack.pop();
    } else if (match[2] !== undefined) {
      const scope = stack.at(-1) ?? null;
      decodeEntities(match[2])
        .split('\n')
        .forEach((piece, index) => {
          if (index > 0) lines.push([]);
          if (piece !== '') lines.at(-1)?.push({ text: piece, scope });
        });
    }
  }
  return lines;
}

export function plainLines(source: string): Line[] {
  return source.split('\n').map((text) => (text === '' ? [] : [{ text, scope: null }]));
}

/** Replaces tabs with spaces to the next tab stop, counting columns in code points. */
export function expandTabs(lines: Line[], width: number): Line[] {
  return lines.map((line) => {
    let column = 0;
    return line.map((token) => {
      let out = '';
      for (const char of token.text) {
        if (char === '\t') {
          const spaces = width - (column % width);
          out += ' '.repeat(spaces);
          column += spaces;
        } else {
          out += char;
          column += 1;
        }
      }
      return { ...token, text: out };
    });
  });
}

export function lineText(line: Line): string {
  return line.map((token) => token.text).join('');
}

/** Normalises line endings and drops trailing blank lines. */
export function normaliseSource(source: string): string {
  return source.replace(/\r\n?/g, '\n').replace(/\s+$/, '');
}

/** Refuses code too long or too wide to make a sensible image, before any work is done. */
export function checkSource(source: string, tabWidth: number): string[] {
  const text = normaliseSource(source);
  if (text.trim() === '') throw new ToolError(s.emptyCode);
  const lines = text.split('\n');
  if (lines.length > MAX_LINES) throw new ToolError(s.tooManyLines(lines.length, MAX_LINES));
  const expanded = expandTabs(plainLines(text), tabWidth).map(lineText);
  expanded.forEach((line, index) => {
    const count = Array.from(line).length;
    if (count > MAX_COLUMNS) throw new ToolError(s.tooWide(index + 1, count, MAX_COLUMNS));
  });
  return expanded;
}

export type LayoutOptions = {
  fontSize: number;
  padding: number;
  window: boolean;
  title: string;
  lineNumbers: boolean;
};

export type Layout = {
  width: number;
  height: number;
  frame: { x: number; y: number; width: number; height: number; radius: number };
  chromeHeight: number;
  lineHeight: number;
  gutter: number;
  textX: number;
  textY: number;
  lineCount: number;
};

/**
 * Where everything goes, in CSS pixels before the export scale. `measure`
 * gives a text's width in the code font; `measureTitle` in the title font.
 */
export function computeLayout(
  lines: string[],
  options: LayoutOptions,
  measure: (text: string) => number,
  measureTitle: (text: string) => number = measure,
): Layout {
  const fontSize = options.fontSize;
  const lineHeight = Math.round(fontSize * 1.6);
  const padX = Math.round(fontSize * 1.4);
  const padY = Math.round(fontSize * 1.2);
  const chromeHeight = options.window ? Math.round(Math.max(36, fontSize * 2.4)) : 0;
  const gutter = options.lineNumbers
    ? Math.ceil(measure(String(lines.length))) + Math.round(fontSize * 1.4)
    : 0;
  const widest = Math.max(measure('M') * 16, ...lines.map((line) => measure(line)));
  const titleNeed =
    options.window && options.title.trim() ? measureTitle(options.title.trim()) + 160 : 0;
  const frameWidth = Math.ceil(Math.max(gutter + widest + padX * 2, titleNeed));
  const frameHeight = chromeHeight + padY * 2 + lines.length * lineHeight;
  const pad = Math.round(options.padding);
  return {
    width: frameWidth + pad * 2,
    height: frameHeight + pad * 2,
    frame: { x: pad, y: pad, width: frameWidth, height: frameHeight, radius: 12 },
    chromeHeight,
    lineHeight,
    gutter,
    textX: pad + padX + gutter,
    textY: pad + chromeHeight + padY,
    lineCount: lines.length,
  };
}

export function checkPixels(layout: Layout, scale: number): void {
  const width = Math.ceil(layout.width * scale);
  const height = Math.ceil(layout.height * scale);
  if (width > MAX_SIDE || height > MAX_SIDE || width * height > MAX_PIXELS) {
    throw new ToolError(s.tooLarge(width, height));
  }
}

const SCOPE_ROLE: Record<string, keyof Theme['syntax']> = {
  keyword: 'keyword',
  'selector-tag': 'keyword',
  doctag: 'keyword',
  name: 'keyword',
  string: 'string',
  regexp: 'string',
  char: 'string',
  number: 'number',
  literal: 'number',
  comment: 'comment',
  quote: 'comment',
  // eslint-disable-next-line toolbox/no-hardcoded-strings -- a highlight.js scope name, not prose
  title: 'title',
  section: 'title',
  function: 'title',
  type: 'type',
  class: 'type',
  built_in: 'type',
  'selector-class': 'type',
  'selector-id': 'type',
  attr: 'attr',
  attribute: 'attr',
  property: 'attr',
  'selector-attr': 'attr',
  'selector-pseudo': 'attr',
  meta: 'meta',
  symbol: 'meta',
  bullet: 'meta',
  link: 'meta',
  variable: 'variable',
  'template-variable': 'variable',
  deletion: 'deletion',
  addition: 'addition',
};

export function colorFor(theme: Theme, scope: string | null): string {
  if (scope === null) return theme.foreground;
  const role = Object.hasOwn(SCOPE_ROLE, scope) ? SCOPE_ROLE[scope] : undefined;
  return role ? theme.syntax[role] : theme.foreground;
}

function escapeXml(text: string): string {
  return (
    text
      // XML 1.0 cannot hold these at all, even escaped; one would make the whole file unreadable.
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, '�')
      .replace(/[&<>"]/g, (char) =>
        char === '&' ? '&amp;' : char === '<' ? '&lt;' : char === '>' ? '&gt;' : '&quot;',
      )
  );
}

export type Look = {
  theme: ThemeId;
  background: BackgroundId;
  backgroundColor: string;
  fontSize: number;
  window: boolean;
  title: string;
  lineNumbers: boolean;
};

/** The image as SVG text, laid out exactly like the canvas version. */
export function buildSvg(lines: Line[], layout: Layout, look: Look): string {
  const theme = THEMES[look.theme];
  const { width, height, frame } = layout;
  const parts: string[] = [];
  parts.push(
    code`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
  );
  const background = BACKGROUNDS[look.background];
  parts.push(code`<defs>`);
  if (background.kind === 'gradient') {
    parts.push(
      code`<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${background.from}"/><stop offset="1" stop-color="${background.to}"/></linearGradient>`,
    );
  }
  parts.push(
    code`<filter id="shadow" x="-20%" y="-20%" width="140%" height="160%"><feDropShadow dx="0" dy="16" stdDeviation="20" flood-color="#000" flood-opacity="0.35"/></filter></defs>`,
  );
  if (background.kind === 'gradient')
    parts.push(code`<rect width="100%" height="100%" fill="url(#bg)"/>`);
  if (background.kind === 'solid')
    parts.push(code`<rect width="100%" height="100%" fill="${look.backgroundColor}"/>`);
  parts.push(
    code`<rect x="${frame.x}" y="${frame.y}" width="${frame.width}" height="${frame.height}" rx="${frame.radius}" fill="${theme.window}" stroke="${theme.border}" filter="url(#shadow)"/>`,
  );
  if (look.window) {
    const cy = frame.y + layout.chromeHeight / 2;
    ['#ff5f57', '#febc2e', '#28c840'].forEach((fill, index) => {
      parts.push(code`<circle cx="${frame.x + 20 + index * 20}" cy="${cy}" r="6" fill="${fill}"/>`);
    });
    if (look.title.trim()) {
      parts.push(
        code`<text x="${frame.x + frame.width / 2}" y="${cy}" text-anchor="middle" dominant-baseline="central" font-family="${escapeXml(SANS_STACK)}" font-size="13" fill="${theme.chromeTitle}">${escapeXml(look.title.trim())}</text>`,
      );
    }
  }
  parts.push(
    code`<g font-family="${escapeXml(MONO_STACK)}" font-size="${look.fontSize}" xml:space="preserve">`,
  );
  lines.forEach((line, index) => {
    const y = layout.textY + index * layout.lineHeight + layout.lineHeight / 2;
    if (look.lineNumbers) {
      parts.push(
        code`<text x="${layout.textX - Math.round(look.fontSize * 0.9)}" y="${y}" text-anchor="end" dominant-baseline="central" fill="${theme.lineNumber}">${index + 1}</text>`,
      );
    }
    if (line.length === 0) return;
    const spans = line
      .map(
        (token) =>
          code`<tspan fill="${colorFor(theme, token.scope)}">${escapeXml(token.text)}</tspan>`,
      )
      .join('');
    parts.push(
      code`<text x="${layout.textX}" y="${y}" dominant-baseline="central">${spans}</text>`,
    );
  });
  parts.push(code`</g></svg>`);
  return parts.join('\n');
}
