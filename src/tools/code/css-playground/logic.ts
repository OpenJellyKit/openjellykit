import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

export type SamplePage = Options['page'];

export type IssueKind = 'unclosedComment' | 'unclosedString' | 'unclosedBlock' | 'strayClose';
export type CssIssue = { kind: IssueKind; line: number };
export type CssCheck = {
  /** Lines in the text; 0 for an empty text. */
  lines: number;
  /** Every `{` outside comments and strings: rules, at-rule blocks and nested rules. */
  blocks: number;
  /** In order of line; at most MAX_ISSUES of them. */
  issues: CssIssue[];
  /** How many issues there were in all, including any beyond MAX_ISSUES. */
  issueCount: number;
};

/** A stylesheet with thousands of problems is listed only this far. */
export const MAX_ISSUES = 50;

/** Pixel widths of the preview frame; `fill` takes the width of the pane. */
export const PREVIEW_WIDTHS: Record<Options['width'], number | null> = {
  fill: null,
  tablet: 768,
  phone: 375,
};

/**
 * Finds the structural slips that make a browser silently drop the rest of a
 * stylesheet: an unclosed comment, a string broken by a line end, braces that
 * do not pair up. It follows the CSS tokenizer's rules for comments, strings
 * and escapes, and does not judge properties or values: the browser already
 * ignores what it does not understand, and the preview shows the result.
 */
export function checkCss(text: string): CssCheck {
  // CSS reads CR, CR LF and form feed as one line end each, as here.
  const css = text.replace(/\r\n?|\f/g, '\n');
  const found: CssIssue[] = [];
  const opened: number[] = [];
  let blocks = 0;
  let line = 1;
  let index = 0;
  const length = css.length;

  while (index < length) {
    const char = css[index];
    if (char === '\n') {
      line += 1;
      index += 1;
    } else if (char === '/' && css[index + 1] === '*') {
      const start = line;
      const end = css.indexOf('*/', index + 2);
      const stop = end === -1 ? length : end + 2;
      line += countNewlines(css, index, stop);
      if (end === -1) found.push({ kind: 'unclosedComment', line: start });
      index = stop;
    } else if (char === '"' || char === "'") {
      const string = skipString(css, index, char);
      if (string.broken) found.push({ kind: 'unclosedString', line });
      // Only an escaped line end continues a string onto the next line.
      line += string.newlines;
      index = string.end;
    } else if (char === '\\') {
      // An escape outside a string: the next character is literal, never a delimiter.
      if (css[index + 1] === '\n') line += 1;
      index += 2;
    } else if ((char === 'u' || char === 'U') && isUnquotedUrl(css, index)) {
      // An unquoted url() is one token up to its `)`: braces, quotes and
      // `/*` inside it are part of the address, not structure.
      const url = skipUnquotedUrl(css, index);
      line += url.newlines;
      index = url.end;
    } else if (char === '{') {
      blocks += 1;
      opened.push(line);
      index += 1;
    } else if (char === '}') {
      if (opened.length === 0) found.push({ kind: 'strayClose', line });
      else opened.pop();
      index += 1;
    } else {
      index += 1;
    }
  }

  for (const at of opened) found.push({ kind: 'unclosedBlock', line: at });
  found.sort((a, b) => a.line - b.line);

  return {
    lines: length === 0 ? 0 : line,
    blocks,
    issues: found.slice(0, MAX_ISSUES),
    issueCount: found.length,
  };
}

/** The sentence a person reads for one issue. */
export function describeIssue(issue: CssIssue): string {
  return s[issue.kind](issue.line);
}

/**
 * Walks the string that starts at `start`. A raw line end inside a string ends
 * it as broken (the CSS "bad string"), and the line end itself is left for the
 * caller. `newlines` counts the escaped line ends the string spans.
 */
function skipString(
  css: string,
  start: number,
  quote: string,
): { end: number; broken: boolean; newlines: number } {
  let index = start + 1;
  let newlines = 0;
  while (index < css.length) {
    const char = css[index];
    if (char === quote) return { end: index + 1, broken: false, newlines };
    if (char === '\n') return { end: index, broken: true, newlines };
    if (char === '\\') {
      if (css[index + 1] === '\n') newlines += 1;
      index += 2;
      continue;
    }
    index += 1;
  }
  // The end of the stylesheet closes an open string without complaint in
  // CSS, but it almost always means a missing quote.
  return { end: index, broken: true, newlines };
}

/**
 * Whether `url(` starts at `start` as its own name (not the tail of a longer
 * one such as `my-url(`) and is followed by an address without quotes. A
 * quoted address is an ordinary string and is left to the main loop.
 */
function isUnquotedUrl(css: string, start: number): boolean {
  if (css.slice(start, start + 4).toLowerCase() !== 'url(') return false;
  const before = css[start - 1];
  if (before !== undefined && (/[\w-]/.test(before) || before.charCodeAt(0) > 0x7f)) return false;
  let index = start + 4;
  while (css[index] === ' ' || css[index] === '\t' || css[index] === '\n') index += 1;
  const next = css[index];
  return next !== undefined && next !== '"' && next !== "'";
}

/** Walks an unquoted url() to just past its `)`, or to the end of the text. */
function skipUnquotedUrl(css: string, start: number): { end: number; newlines: number } {
  let index = start + 4;
  let newlines = 0;
  while (index < css.length) {
    const char = css[index];
    if (char === ')') return { end: index + 1, newlines };
    if (char === '\\') {
      if (css[index + 1] === '\n') newlines += 1;
      index += 2;
      continue;
    }
    if (char === '\n') newlines += 1;
    index += 1;
  }
  return { end: index, newlines };
}

function countNewlines(text: string, from: number, to: number): number {
  let count = 0;
  for (let index = Math.max(0, from); index < to; index += 1) {
    if (text[index] === '\n') count += 1;
  }
  return count;
}

/**
 * Makes CSS safe to place inside a `<style>` element. The HTML parser ends the
 * element at the first `</style`, wherever it appears, so that sequence is
 * written with an escaped slash, which CSS reads as the same character.
 */
export function escapeStyleText(css: string): string {
  return css.replace(/<\/(style)/gi, '<\\/$1');
}

/**
 * The policy placed in the preview document. It refuses every script (no
 * script-src, so default-src 'none' applies) and stops the CSS fetching
 * anything (an `@import`, a `url()` image or font), so the preview never runs
 * code and never makes a request.
 */
export const PREVIEW_POLICY = code`default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; form-action 'none'; base-uri 'none'`;

const SAMPLE_BODIES: Record<SamplePage, string> = {
  article: s.sampleArticle,
  form: s.sampleForm,
  cards: s.sampleCards,
};

/**
 * A complete HTML document: the chosen sample page with the CSS applied.
 * `preview` adds the policy that blocks every request, for the frame on the
 * page; a saved copy leaves it out, so fonts and images it links to load.
 */
export function buildDocument(page: SamplePage, css: string, preview: boolean): string {
  const policy = preview
    ? code`<meta http-equiv="Content-Security-Policy" content="${PREVIEW_POLICY}">\n`
    : '';
  return code`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
${policy}<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${s.documentTitle}</title>
<style>
${escapeStyleText(css)}
</style>
</head>
<body>
${SAMPLE_BODIES[page]}
</body>
</html>
`;
}
