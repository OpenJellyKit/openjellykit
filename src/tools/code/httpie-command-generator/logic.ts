import {
  findHeader,
  hasUnsafeIntegers,
  minifyJson,
  parseRequest,
  shellQuote,
  type Header,
  type RequestBody,
} from '@/engines/http-request';
import type { Readout } from '@/lib/readout';
import { code } from '@/lib/strings';
import type { Inputs } from './options';
import { s } from './strings';

export type Generated = { code: string; notes: string[] };

const CONTENT_TYPE = code`Content-Type`;
/**
 * A key HTTPie reads as plain text: no separator (: = @ ;), no escape and no
 * bracket, which its nested-JSON syntax would take as a path.
 */
const PLAIN_KEY = /^[A-Za-z0-9_][A-Za-z0-9_.-]*$/;

/** A value after `=` that HTTPie takes literally: one starting with = or @ would change the separator. */
function plainValue(value: string): boolean {
  return !/^[=@]/.test(value) && !value.includes('\\');
}

function headerItem(header: Header): string {
  if (header.value === '') return code`${header.name};`;
  const value = /^[=@]/.test(header.value) ? code`\\${header.value}` : header.value;
  return code`${header.name}:${value}`;
}

type Body = { flags: string[]; items: string[]; contentType?: string; note?: string };

function bodyArguments(body: RequestBody): Body {
  if (body.kind === 'text') {
    return {
      flags: [code`--raw`, body.text],
      items: [],
      contentType: code`text/plain`,
      note: s.rawText,
    };
  }
  if (body.kind === 'form') {
    if (body.fields.every(([name, value]) => PLAIN_KEY.test(name) && plainValue(value))) {
      return {
        flags: [code`--form`],
        items: body.fields.map(([name, value]) => code`${name}=${value}`),
      };
    }
    return {
      flags: [code`--raw`, new URLSearchParams(body.fields).toString()],
      items: [],
      contentType: code`application/x-www-form-urlencoded`,
      note: s.rawForm,
    };
  }
  const value = body.value;
  const flat =
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    Object.keys(value).length > 0 &&
    !hasUnsafeIntegers(body.raw) &&
    Object.entries(value).every(
      ([key, item]) => PLAIN_KEY.test(key) && (typeof item !== 'string' || plainValue(item)),
    );
  if (!flat) {
    return {
      flags: [code`--raw`, minifyJson(body.raw)],
      items: [],
      contentType: code`application/json`,
      note: s.rawJson,
    };
  }
  // key=value sends a string; key:=json sends any other JSON value as written.
  const items = Object.entries(value as Record<string, unknown>).map(([key, item]) =>
    typeof item === 'string' ? code`${key}=${item}` : code`${key}:=${JSON.stringify(item)}`,
  );
  return { flags: [], items };
}

/** The HTTPie command for the request in the form, as POSIX shell words. */
export function generateHttpie(inputs: Inputs): Generated {
  const request = parseRequest(inputs);
  const notes: string[] = [];
  const headers = [...request.headers];
  const body = request.body ? bodyArguments(request.body) : { flags: [], items: [] };

  if (body.note) notes.push(body.note);
  if (body.contentType && !findHeader(headers, CONTENT_TYPE)) {
    headers.push({ name: CONTENT_TYPE, value: body.contentType });
    notes.push(s.contentTypeAdded(body.contentType));
  }
  for (const header of headers) {
    if (header.value.includes('\\')) notes.push(s.backslash(header.name));
  }

  const options: string[] = [];
  if (inputs.verbose) options.push(code`--verbose`);
  if (inputs.follow) options.push(code`--follow`);
  if (inputs.offline) options.push(code`--offline`);
  const words = [
    ...[...options, ...body.flags].map(shellQuote),
    request.method,
    shellQuote(request.url),
    ...headers.map((header) => shellQuote(headerItem(header))),
    ...body.items.map(shellQuote),
  ];
  // --raw takes the next word as its value, so the two stay on one line.
  const lines: string[] = [];
  for (let index = 0; index < words.length; index++) {
    const word = words[index] ?? '';
    if (word === '--raw') lines.push(code`${word} ${words[++index] ?? ''}`);
    else lines.push(word);
  }
  const separator = inputs.multiline && lines.length > 2 ? ' \\\n  ' : ' ';
  return { code: code`http ${lines.join(separator)}`, notes };
}

export function calculate(inputs: Inputs): Readout {
  const { code: text, notes } = generateHttpie(inputs);
  return {
    sections: [
      { kind: 'code', title: s.codeTitle, text },
      ...notes.map((note) => ({ kind: 'note' as const, tone: 'info' as const, text: note })),
    ],
  };
}
