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
  type RequestBody,
} from '@/engines/http-request';
import type { Readout } from '@/lib/readout';
import { code } from '@/lib/strings';
import { generateAxios } from './axios';
import { generateHttpie } from './httpie';
import type { Inputs } from './options';
import { s } from './strings';

export type Generated = { code: string; notes: string[] };

const LIST = ', ';
const CONTENT_TYPE = code`Content-Type`;

function formBody(fields: [string, string][]): string {
  const names = fields.map(([name]) => name);
  if (new Set(names).size === names.length) {
    const lines = fields.map(([name, value]) => code`    ${jsKey(name)}: ${jsString(value)},`);
    return code`new URLSearchParams({\n${lines.join('\n')}\n  })`;
  }
  // Repeated names need the list form: an object would keep only the last value.
  const lines = fields.map(([name, value]) => code`    [${jsString(name)}, ${jsString(value)}],`);
  return code`new URLSearchParams([\n${lines.join('\n')}\n  ])`;
}

function bodyExpression(body: RequestBody, notes: string[]): string {
  if (body.kind === 'text') return jsString(body.text);
  if (body.kind === 'form') return formBody(body.fields);
  if (hasUnsafeIntegers(body.raw)) {
    notes.push(s.unsafeIntegers);
    return jsString(minifyJson(body.raw));
  }
  return code`JSON.stringify(${jsonToJs(body.raw, '  ')})`;
}

/** The fetch() call for the request in the form, and remarks on what it had to change. */
export function generateFetch(inputs: Inputs): Generated {
  const request = parseRequest(inputs);
  const notes: string[] = [];
  const { headers, merged } = mergeHeaders(request.headers);
  let body = request.body;

  if (body && !browserSendsBody(request.method)) {
    notes.push(s.bodyDropped(request.method));
    body = null;
  }
  if (body?.kind === 'json' && !findHeader(headers, CONTENT_TYPE)) {
    headers.push({ name: CONTENT_TYPE, value: code`application/json` });
    notes.push(s.contentTypeAdded);
  }
  if (merged.length) notes.push(s.merged(merged.join(LIST)));
  const forbidden = browserForbiddenHeaders(headers);
  if (forbidden.length) notes.push(s.forbidden(forbidden.join(LIST)));

  const init: string[] = [];
  if (request.method !== 'GET') init.push(code`  method: ${jsString(request.method)},`);
  if (headers.length) {
    const lines = headers.map(
      (header) => code`    ${jsKey(header.name, true)}: ${jsString(header.value)},`,
    );
    init.push(code`  headers: {\n${lines.join('\n')}\n  },`);
  }
  if (body) init.push(code`  body: ${bodyExpression(body, notes)},`);

  const call = init.length
    ? code`fetch(${jsString(request.url)}, {\n${init.join('\n')}\n})`
    : code`fetch(${jsString(request.url)})`;

  let read = inputs.response;
  if (request.method === 'HEAD' && read !== 'none') {
    notes.push(s.headNoBody);
    read = 'none';
  }

  const failure = code`throw new Error(\`Request failed: \${response.status} \${response.statusText}\`);`;
  const reader = read === 'json' ? code`response.json()` : code`response.text()`;

  if (inputs.style === 'async') {
    const lines = [code`const response = await ${call};`];
    if (inputs.checkStatus) lines.push('', code`if (!response.ok) {\n  ${failure}\n}`);
    lines.push('');
    if (read === 'none') lines.push(code`console.log(response.status);`);
    else lines.push(code`const data = await ${reader};`, code`console.log(data);`);
    return { code: lines.join('\n'), notes };
  }

  const steps: string[] = [];
  const check = inputs.checkStatus ? code`    if (!response.ok) {\n      ${failure}\n    }\n` : '';
  if (read === 'none') {
    steps.push(code`  .then((response) => {\n${check}    console.log(response.status);\n  })`);
  } else {
    steps.push(code`  .then((response) => {\n${check}    return ${reader};\n  })`);
    steps.push(code`  .then((data) => {\n    console.log(data);\n  })`);
  }
  steps.push(code`  .catch((error) => {\n    console.error(error);\n  });`);
  return { code: [call, ...steps].join('\n'), notes };
}

const GENERATORS: Record<Inputs['target'], (inputs: Inputs) => Generated> = {
  fetch: generateFetch,
  axios: generateAxios,
  httpie: generateHttpie,
};

export function calculate(inputs: Inputs): Readout {
  const { code: text, notes } = GENERATORS[inputs.target](inputs);
  return {
    sections: [
      { kind: 'code', title: inputs.target === 'httpie' ? s.shellTitle : s.codeTitle, text },
      ...notes.map((note) => ({ kind: 'note' as const, tone: 'info' as const, text: note })),
    ],
  };
}
