import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

export type { Options };

export const MAX_REDIRECTS = 5000;

export type Redirect = {
  line: number;
  /** The old path, percent-decoded where that is safe ("/café"). */
  path: string;
  /** The old path in its encoded form ("/caf%C3%A9"). */
  encodedPath: string;
  /** The old query string without its "?", exactly as written, or ''. */
  query: string;
  /** Where it goes: a path or an absolute URL, encoded. */
  to: string;
};

export type RedirectResult = { output: string; count: number; skipped: number };

function safeDecode(text: string): string {
  try {
    return decodeURI(text);
  } catch {
    return text;
  }
}

/** Encodes what a browser would encode and leaves existing escapes alone. */
function encodePath(text: string): string {
  return encodeURI(safeDecode(text));
}

const ABSOLUTE = /^https?:\/\//i;

function splitLine(line: string): string[] {
  return line
    .replace(/(?:->|=>|→)/g, ' ')
    .split(/[\s,]+/)
    .filter((part) => part !== '');
}

function parseSource(raw: string, line: number): { path: string; query: string } {
  let rest = raw;
  if (ABSOLUTE.test(rest)) {
    try {
      const url = new URL(rest);
      rest = url.pathname + url.search;
    } catch {
      throw new ToolError(s.notAPath(line, raw));
    }
  }
  if (!rest.startsWith('/') || rest.startsWith('//')) throw new ToolError(s.notAPath(line, raw));
  const hash = rest.indexOf('#');
  if (hash >= 0) rest = rest.slice(0, hash);
  const mark = rest.indexOf('?');
  return mark < 0
    ? { path: rest, query: '' }
    : { path: rest.slice(0, mark), query: rest.slice(mark + 1) };
}

function parseTarget(raw: string, line: number): string {
  if (ABSOLUTE.test(raw)) {
    try {
      return new URL(raw).href;
    } catch {
      throw new ToolError(s.badTarget(line, raw));
    }
  }
  if (!raw.startsWith('/') || raw.startsWith('//')) throw new ToolError(s.badTarget(line, raw));
  return encodePath(raw);
}

/**
 * Reads one redirect per line: the old path (or a full URL on the old site)
 * and the new path or URL, separated by spaces, a tab, a comma or an arrow.
 * Blank lines and lines starting with # are skipped.
 */
export function parseRedirects(input: string): Redirect[] {
  const redirects: Redirect[] = [];
  const seen = new Map<string, number>();
  const lines = input.split(/\r\n|\r|\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const text = (lines[index] ?? '').trim();
    if (text === '' || text.startsWith('#')) continue;
    const line = index + 1;
    const parts = splitLine(text);
    const [from, to] = parts;
    if (from === undefined || to === undefined) throw new ToolError(s.missingTarget(line));
    if (parts.length > 2) throw new ToolError(s.tooManyParts(line));
    const source = parseSource(from, line);
    const encodedPath = encodePath(source.path);
    const target = parseTarget(to, line);
    const key = source.query === '' ? encodedPath : `${encodedPath}?${source.query}`;
    if (key === target) throw new ToolError(s.sameAsSource(line));
    const first = seen.get(key);
    if (first !== undefined) throw new ToolError(s.duplicate(line, key, first));
    seen.set(key, line);
    if (redirects.length >= MAX_REDIRECTS) throw new ToolError(s.tooMany(MAX_REDIRECTS));
    redirects.push({
      line,
      path: safeDecode(source.path),
      encodedPath,
      query: source.query,
      to: target,
    });
  }
  return redirects;
}

const REGEX_SPECIAL = /[\\^$.*+?()[\]{}|]/g;
const escapeRegex = (text: string) => text.replace(REGEX_SPECIAL, '\\$&');

/** Apache and nginx split arguments on spaces; quote any that holds one. */
function configArgument(text: string, special: RegExp): string {
  if (!special.test(text)) return text;
  return `"${text.replace(/["\\]/g, '\\$&')}"`;
}

function hasQuery(url: string): boolean {
  return url.includes('?');
}

function apacheRules(redirects: Redirect[], options: Options): string[] {
  const out = [code`RewriteEngine On`];
  for (const redirect of redirects) {
    // In .htaccess, RewriteRule sees the decoded path without its leading slash.
    const body = escapeRegex(redirect.path.replace(/^\//, ''));
    const optional = options.trailingSlash && !redirect.path.endsWith('/') ? '/?' : '';
    const pattern = configArgument(`^${body}${optional}$`, /[\s"]/);
    // $ and % start back-references in a substitution.
    const target = configArgument(redirect.to.replace(/[$%]/g, '\\$&'), /[\s"]/);
    // NE: the target is already encoded and must not be encoded twice.
    // QSD: a rule that matched a query string should not pass it on.
    const flags = [`R=${options.status}`, 'L', 'NE'];
    out.push('');
    if (redirect.query !== '') {
      const condition = configArgument(`^${escapeRegex(redirect.query)}$`, /[\s"]/);
      out.push(code`RewriteCond %{QUERY_STRING} ${condition}`);
      if (!hasQuery(redirect.to)) flags.push('QSD');
    }
    out.push(code`RewriteRule ${pattern} ${target} [${flags.join(',')}]`);
  }
  return out;
}

const NGINX_SPECIAL = /[\s"';{}#\\]/;

function nginxRules(redirects: Redirect[], options: Options): string[] {
  const out = [s.nginxHeader];
  for (const redirect of redirects) {
    // nginx expands $variables in return; %24 is the same URL without that risk.
    const target = configArgument(redirect.to.replace(/\$/g, '%24'), NGINX_SPECIAL);
    out.push('');
    if (redirect.query !== '') {
      // Locations never see the query string; $request_uri is the request line as sent.
      const uri = configArgument(`${redirect.encodedPath}?${redirect.query}`, /./);
      out.push(code`if ($request_uri = ${uri}) {`);
      out.push(code`    return ${options.status} ${target};`);
      out.push('}');
      continue;
    }
    // Pass the visitor's query string on, unless the new URL brings its own.
    const keep = hasQuery(redirect.to) ? '' : code`$is_args$args`;
    const destination = configArgument(redirect.to.replace(/\$/g, '%24') + keep, NGINX_SPECIAL);
    const paths = [redirect.path];
    if (options.trailingSlash && !redirect.path.endsWith('/')) paths.push(`${redirect.path}/`);
    for (const path of paths) {
      const location = configArgument(path, NGINX_SPECIAL);
      out.push(code`location = ${location} {`);
      out.push(code`    return ${options.status} ${destination};`);
      out.push('}');
    }
  }
  return out;
}

/** Netlify reads ":name" at the start of a segment and "*" as placeholders. */
function netlifyPath(path: string): string {
  return path.replace(/\*/g, '%2A').replace(/\/:/g, '/%3A');
}

function netlifyRules(
  redirects: Redirect[],
  options: Options,
): { lines: string[]; skipped: number } {
  const lines: string[] = [];
  let skipped = 0;
  let width = 0;
  for (const redirect of redirects) {
    const length = netlifyPath(redirect.encodedPath).length;
    if (length > width) width = length;
  }
  for (const redirect of redirects) {
    if (redirect.query !== '') {
      lines.push(s.netlifySkipped(`${redirect.encodedPath}?${redirect.query}`));
      skipped += 1;
      continue;
    }
    lines.push(
      code`${netlifyPath(redirect.encodedPath).padEnd(width)}  ${redirect.to}  ${options.status}`,
    );
  }
  return { lines, skipped };
}

/** Vercel's sources are path-to-regexp patterns, where these characters mean something. */
function vercelSource(path: string): string {
  return path.replace(/[:*+?()[\]{}\\]/g, '\\$&');
}

type VercelRedirect = {
  source: string;
  has?: { type: 'query'; key: string; value: string }[];
  destination: string;
  permanent?: boolean;
  statusCode?: number;
};

function vercelRules(redirects: Redirect[], options: Options): string[] {
  const status = Number(options.status);
  const list = redirects.map((redirect): VercelRedirect => {
    const entry: VercelRedirect = {
      source: vercelSource(redirect.encodedPath),
      destination: redirect.to,
    };
    if (redirect.query !== '') {
      // has values are regular expressions, matched against the decoded value.
      entry.has = [...new URLSearchParams(redirect.query)].map(([key, value]) => ({
        type: 'query',
        key,
        value: escapeRegex(value),
      }));
    }
    if (status === 307 || status === 308) entry.permanent = status === 308;
    else entry.statusCode = status;
    return entry;
  });
  return [JSON.stringify({ redirects: list }, null, 2)];
}

export function generateRules(input: string, options: Options): RedirectResult {
  const redirects = parseRedirects(input);
  if (redirects.length === 0) return { output: '', count: 0, skipped: 0 };
  switch (options.target) {
    case 'apache':
      return {
        output: `${apacheRules(redirects, options).join('\n')}\n`,
        count: redirects.length,
        skipped: 0,
      };
    case 'nginx':
      return {
        output: `${nginxRules(redirects, options).join('\n')}\n`,
        count: redirects.length,
        skipped: 0,
      };
    case 'netlify': {
      const { lines, skipped } = netlifyRules(redirects, options);
      return { output: `${lines.join('\n')}\n`, count: redirects.length - skipped, skipped };
    }
    case 'vercel':
      return {
        output: `${vercelRules(redirects, options).join('\n')}\n`,
        count: redirects.length,
        skipped: 0,
      };
  }
}
