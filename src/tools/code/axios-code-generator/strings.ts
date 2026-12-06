import { defineStrings } from '@/lib/strings';

export const s = defineStrings('code/axios-code-generator', {
  method: 'Method',
  url: 'URL',
  urlPlaceholder: 'https://api.example.com/v1/items',
  headers: 'Headers',
  headersHelp: 'One per line, as Name: value.',
  bodyKind: 'Body',
  none: 'None',
  json: 'JSON',
  form: 'Form',
  text: 'Text',
  body: 'Body content',
  bodyHelp: 'For a form, one field per line as name=value. Values are encoded for you.',
  call: 'Call',
  shorthand: 'axios.post()',
  config: 'axios({ … })',
  style: 'Style',
  asyncAwait: 'async/await',
  promises: '.then()',
  loading: 'Load Axios with',
  esImport: 'import',
  scriptTag: 'a script tag',
  formTitle: 'Request',
  resultTitle: 'Code',
  codeTitle: 'JavaScript',
  bodyOnGet: (method: string) =>
    `Browsers send no body with ${method}, so Axios drops it there; Node.js sends it. Many servers ignore a ${method} body either way.`,
  jsonAsText:
    'The JSON is sent as the text you wrote, with a Content-Type header, because it is not an object or array, or because rebuilding it would round its large integers.',
  textContentType:
    'A Content-Type: text/plain header is added so the server is told what the text is.',
  merged: (names: string) =>
    `Repeated headers were joined into one, since a headers object holds each name once: ${names}.`,
  forbidden: (names: string) =>
    `Browsers do not let a script set ${names}, and quietly send the request without it. Node.js sends it as written.`,
});
