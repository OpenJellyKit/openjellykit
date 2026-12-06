import {
  browserForbiddenHeaders,
  browserSendsBody,
  findHeader,
  hasUnsafeIntegers,
  jsKey,
  jsonToJs,
  jsString,
  mergeHeaders,
  minifyJson,
  parseRequest,
  type Header,
  type RequestBody,
} from '@/engines/http-request';
import type { Readout } from '@/lib/readout';
import { code } from '@/lib/strings';
import type { Inputs } from './options';
import { s } from './strings';

export type Generated = { code: string; notes: string[] };

const LIST = ', ';
const CONTENT_TYPE = code`Content-Type`;
/** Axios shorthands whose second argument is the body. */
const WITH_DATA = new Set(['post', 'put', 'patch']);

function formData(fields: [string, string][]): string {
  const names = fields.map(([name]) => name);
  if (new Set(names).size === names.length) {
    const lines = fields.map(([name, value]) => code`  ${jsKey(name)}: ${jsString(value)},`);
    return code`new URLSearchParams({\n${lines.join('\n')}\n})`;
  }
  // Repeated names need the list form: an object would keep only the last value.
  const lines = fields.map(([name, value]) => code`  [${jsString(name)}, ${jsString(value)}],`);
  return code`new URLSearchParams([\n${lines.join('\n')}\n])`;
}

/** The expression for the body, adding the Content-Type a string body needs. */
function dataExpression(body: RequestBody, headers: Header[], notes: string[]): string {
  const hasType = Boolean(findHeader(headers, CONTENT_TYPE));
  if (body.kind === 'form') return formData(body.fields);
  if (body.kind === 'text') {
    if (!hasType) {
      headers.push({ name: CONTENT_TYPE, value: code`text/plain` });
      notes.push(s.textContentType);
    }
    return jsString(body.text);
  }
  // Axios serialises an object or array itself and labels it as JSON.
  if (typeof body.value === 'object' && body.value !== null && !hasUnsafeIntegers(body.raw)) {
    return jsonToJs(body.raw);
  }
  if (!hasType) headers.push({ name: CONTENT_TYPE, value: code`application/json` });
  notes.push(s.jsonAsText);
  return jsString(minifyJson(body.raw));
}

function headersBlock(headers: Header[]): string {
  const lines = headers.map(
    (header) => code`    ${jsKey(header.name, true)}: ${jsString(header.value)},`,
  );
  return code`  headers: {\n${lines.join('\n')}\n  },`;
}

/** Axios code for the request in the form, and remarks on what it had to change. */
export function generateAxios(inputs: Inputs): Generated {
  const request = parseRequest(inputs);
  const notes: string[] = [];
  const { headers, merged } = mergeHeaders(request.headers);
  const method = request.method.toLowerCase();
  const url = jsString(request.url);

  if (request.body && !browserSendsBody(request.method)) {
    notes.push(s.bodyOnGet(request.method));
  }
  const data = request.body ? dataExpression(request.body, headers, notes) : null;
  if (merged.length) notes.push(s.merged(merged.join(LIST)));
  const forbidden = browserForbiddenHeaders(headers);
  if (forbidden.length) notes.push(s.forbidden(forbidden.join(LIST)));

  let call: string;
  if (inputs.call === 'config') {
    const lines = [code`  method: ${jsString(method)},`, code`  url: ${url},`];
    if (headers.length) lines.push(headersBlock(headers));
    if (data) lines.push(code`  data,`);
    call = code`axios({\n${lines.join('\n')}\n})`;
  } else {
    const config: string[] = [];
    if (headers.length) config.push(headersBlock(headers));
    const args = [url];
    if (WITH_DATA.has(method)) {
      if (data || config.length) args.push(data ? code`data` : code`null`);
    } else if (data) config.push(code`  data,`);
    if (config.length) args.push(code`{\n${config.join('\n')}\n}`);
    call = code`axios.${method}(${args.join(', ')})`;
  }

  const parts: string[] = [];
  if (inputs.loading === 'import') parts.push(code`import axios from 'axios';`);
  if (data) parts.push(code`const data = ${data};`);
  if (inputs.style === 'async') {
    parts.push(code`const response = await ${call};\nconsole.log(response.data);`);
  } else {
    parts.push(
      [
        call,
        code`  .then((response) => {\n    console.log(response.data);\n  })`,
        code`  .catch((error) => {\n    console.error(error);\n  });`,
      ].join('\n'),
    );
  }
  return { code: parts.join('\n\n'), notes };
}

export function calculate(inputs: Inputs): Readout {
  const { code: text, notes } = generateAxios(inputs);
  return {
    sections: [
      { kind: 'code', title: s.codeTitle, text },
      ...notes.map((note) => ({ kind: 'note' as const, tone: 'info' as const, text: note })),
    ],
  };
}
