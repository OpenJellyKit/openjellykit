import type { Token } from 'marked';
import { ToolError } from '@/lib/errors';
import type { Options } from './options';
import { s } from './strings';

export type Heading = {
  level: number;
  /** The heading as it reads on the page, with Markdown markup removed. */
  text: string;
  /** The id GitHub gives the heading, unique within the document. */
  slug: string;
  /** False for a heading inside a quote or a list item. */
  topLevel: boolean;
};

export type TocResult = { output: string; headings: Heading[]; listed: number };

// Everything GitHub drops from a heading id: anything that is not a letter, mark, digit,
// connector punctuation (such as "_"), space or hyphen.
const NOT_SLUG = /[^\p{L}\p{M}\p{N}\p{Pc} -]/gu;

/** The anchor GitHub derives from a heading's text, before duplicates are numbered. */
export function githubSlug(text: string): string {
  return text.toLowerCase().replace(NOT_SLUG, '').replace(/ /g, '-');
}

/** Numbers repeated slugs the way GitHub does: intro, intro-1, intro-2. */
export function createSlugger(): (text: string) => string {
  const seen = new Map<string, number>();
  return (text) => {
    const original = githubSlug(text);
    let slug = original;
    while (seen.has(slug)) {
      const next = (seen.get(original) ?? 0) + 1;
      seen.set(original, next);
      slug = `${original}-${next}`;
    }
    seen.set(slug, 0);
    return slug;
  };
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]{1,6}|#[0-9]{1,7}|[a-z]+);/gi, (match, body: string) => {
    if (body[0] === '#') {
      const hex = body[1] === 'x' || body[1] === 'X';
      const code = Number.parseInt(body.slice(hex ? 2 : 1), hex ? 16 : 10);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '�';
    }
    return Object.hasOwn(NAMED_ENTITIES, body) ? (NAMED_ENTITIES[body] ?? match) : match;
  });
}

/** The visible text of inline tokens: link text kept, images and HTML tags left out. */
function plainText(tokens: Token[]): string {
  let out = '';
  for (const token of tokens) {
    switch (token.type) {
      case 'image':
      case 'html':
        break;
      case 'codespan':
      case 'escape':
        out += token.text;
        break;
      case 'br':
        out += ' ';
        break;
      default:
        if ('tokens' in token && Array.isArray(token.tokens)) out += plainText(token.tokens);
        else if ('text' in token && typeof token.text === 'string')
          out += decodeEntities(token.text);
    }
  }
  return out;
}

function collect(tokens: Token[], topLevel: boolean, slug: (t: string) => string, out: Heading[]) {
  for (const token of tokens) {
    if (token.type === 'heading') {
      const text = plainText(token.tokens ?? []).trim();
      out.push({ level: token.depth as number, text, slug: slug(text), topLevel });
    } else if (token.type === 'list') {
      for (const item of token.items as Token[]) {
        if ('tokens' in item && item.tokens) collect(item.tokens, false, slug, out);
      }
    } else if ('tokens' in token && Array.isArray(token.tokens) && token.type === 'blockquote') {
      collect(token.tokens, false, slug, out);
    }
  }
}

// YAML front matter is not Markdown; a parser would read its closing --- as an underline.
const FRONT_MATTER = /^---[ \t]*\n[\s\S]*?\n(?:---|\.\.\.)[ \t]*(?:\n|$)/;

/** Every heading in the document, in order, with the ids GitHub would give them. */
export async function findHeadings(markdown: string): Promise<Heading[]> {
  const { Lexer } = await import('marked');
  const text = markdown.replace(/^﻿/, '').replace(/\r\n?/g, '\n').replace(FRONT_MATTER, '');
  const tokens = new Lexer({ gfm: true }).lex(text);
  const headings: Heading[] = [];
  collect(tokens, true, createSlugger(), headings);
  return headings;
}

/** Escapes what would otherwise be read as Markdown inside link text. */
export function escapeLinkText(text: string): string {
  return text.replace(/[\\`*[\]<>]|_/g, (char, offset: number) => {
    if (char !== '_') return `\\${char}`;
    const before = text[offset - 1] ?? '';
    const after = text[offset + 1] ?? '';
    // An underscore inside a word (snake_case) can never start emphasis.
    return /[\p{L}\p{N}]/u.test(before) && /[\p{L}\p{N}]/u.test(after) ? '_' : '\\_';
  });
}

/** Builds the nested list for the top-level headings between the chosen levels. */
export function buildToc(headings: Heading[], options: Options): TocResult {
  const from = Number(options.from);
  const to = Number(options.to);
  if (from > to) throw new ToolError(s.levelsReversed, { detail: s.levelsReversedHint });
  if (headings.length === 0) throw new ToolError(s.noHeadings, { detail: s.noHeadingsHint });

  const chosen = headings.filter((h) => h.topLevel && h.level >= from && h.level <= to);
  if (chosen.length === 0) {
    throw new ToolError(s.noneInRange(from, to), { detail: s.foundElsewhere(headings.length) });
  }

  const indentWidth = Number(options.indent);
  // The levels of the open parents, so a skipped level (H2 then H4) nests only one step.
  const stack: number[] = [];
  // Where each open parent's text starts, which is where its children must be indented to.
  const contentColumn: number[] = [];
  const counters: number[] = [];
  const lines: string[] = [];

  for (const heading of chosen) {
    while (stack.length > 0 && (stack[stack.length - 1] ?? 0) >= heading.level) stack.pop();
    const depth = stack.length;
    stack.push(heading.level);
    counters.length = depth + 1;
    counters[depth] = (counters[depth] ?? 0) + 1;

    let indent: number;
    let marker: string;
    if (options.style === 'numbered') {
      indent = depth === 0 ? 0 : (contentColumn[depth - 1] ?? 0);
      marker = `${counters[depth] ?? 1}.`;
    } else {
      indent = depth * indentWidth;
      marker = options.style === 'star' ? '*' : '-';
    }
    contentColumn[depth] = indent + marker.length + 1;

    const label = escapeLinkText(heading.text);
    const item = options.links ? `[${label}](#${heading.slug})` : label;
    lines.push(`${' '.repeat(indent)}${marker} ${item}`);
  }

  return { output: lines.join('\n'), headings, listed: chosen.length };
}

export async function generateToc(markdown: string, options: Options): Promise<TocResult> {
  return buildToc(await findHeadings(markdown), options);
}
