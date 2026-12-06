import { emitCurl, type CurlRequest, type Header, type RequestBody } from '@/engines/curl-command';
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import type { CurlGeneratorOptions } from './options';
import { s } from './strings';

const TOKEN = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;

const CONTENT_TYPES = {
  json: 'application/json',
  form: 'application/x-www-form-urlencoded',
  text: code`text/plain; charset=utf-8`,
} as const;

function lines(text: string): Array<{ text: string; number: number }> {
  return text
    .split(/\r?\n/)
    .map((line, index) => ({ text: line.trim(), number: index + 1 }))
    .filter((line) => line.text !== '');
}

function readUrl(text: string): string {
  const trimmed = text.trim();
  if (trimmed === '') throw new ToolError(s.noUrl);
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new ToolError(s.badUrl);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new ToolError(s.badUrl);
  return url.href;
}

export function readHeaders(text: string): Header[] {
  return lines(text).map((line) => {
    const colon = line.text.indexOf(':');
    const name = colon === -1 ? '' : line.text.slice(0, colon).trim();
    if (!TOKEN.test(name)) throw new ToolError(s.badHeaderLine(line.number, line.text));
    return { name, value: line.text.slice(colon + 1).trim() };
  });
}

function readBody(options: CurlGeneratorOptions): RequestBody | null {
  if (options.method === 'GET' || options.method === 'HEAD') return null;
  if (options.bodyType === 'none' || options.body.trim() === '') return null;
  if (options.bodyType === 'form') {
    return {
      kind: 'form',
      fields: lines(options.body).map((line) => {
        const equals = line.text.indexOf('=');
        const name = equals === -1 ? line.text : line.text.slice(0, equals);
        if (name === '') throw new ToolError(s.badFormLine(line.number));
        return [name, equals === -1 ? '' : line.text.slice(equals + 1)];
      }),
    };
  }
  if (options.bodyType === 'json') {
    try {
      JSON.parse(options.body);
    } catch (error) {
      throw new ToolError(s.badJson(error instanceof Error ? error.message : String(error)));
    }
  }
  return { kind: 'raw', text: options.body };
}

export function buildRequest(options: CurlGeneratorOptions): CurlRequest {
  const url = readUrl(options.url);
  const headers = readHeaders(options.headers);
  const body = readBody(options);
  const has = (name: string) => headers.some((header) => header.name.toLowerCase() === name);

  if (body !== null && options.bodyType !== 'none' && !has('content-type')) {
    headers.push({ name: code`Content-Type`, value: CONTENT_TYPES[options.bodyType] });
  }

  let auth: CurlRequest['auth'] = null;
  if (options.auth !== 'none' && has('authorization')) throw new ToolError(s.authTwice);
  if (options.auth === 'basic') {
    if (options.user === '') throw new ToolError(s.noUser);
    if (options.user.includes(':')) throw new ToolError(s.userColon);
    auth = { user: options.user, password: options.password };
  }
  if (options.auth === 'bearer') {
    const token = options.token.trim();
    if (token === '') throw new ToolError(s.noToken);
    headers.push({ name: code`Authorization`, value: code`Bearer ${token}` });
  }

  return {
    method: options.method,
    url,
    headers,
    body,
    auth,
    followRedirects: options.followRedirects,
    insecure: options.insecure,
    compressed: options.compressed,
    timeoutSeconds: options.timeout > 0 ? options.timeout : null,
  };
}

/** The command on one line, or with a backslash continuation before each option. */
export function generateCurl(options: CurlGeneratorOptions, multiline = false): string {
  return emitCurl(buildRequest(options), { multiline });
}

/**
 * The multi-line form shown under the result. The shell can briefly show the
 * previous result while new options are checked, so an error here is not
 * shown twice: the shell reports it.
 */
export function multilineOrNull(options: CurlGeneratorOptions): string | null {
  try {
    return generateCurl(options, true);
  } catch {
    return null;
  }
}
