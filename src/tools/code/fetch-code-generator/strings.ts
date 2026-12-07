import { defineStrings } from '@/lib/strings';

export const s = defineStrings('code/fetch-code-generator', {
  target: 'Write for',
  targetFetch: 'fetch()',
  targetAxios: 'Axios',
  targetHttpie: 'HTTPie',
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
  style: 'Style',
  asyncAwait: 'async/await',
  promises: '.then()',
  responseAs: 'Read the response as',
  responseJson: 'JSON',
  responseText: 'Text',
  responseNone: 'Do not read it',
  checkStatus: 'Throw on HTTP errors',
  checkStatusHelp: 'fetch only rejects on network failure, not on a 404 or 500.',
  call: 'Call',
  shorthand: 'axios.post()',
  config: 'axios({ … })',
  loading: 'Load Axios with',
  esImport: 'import',
  scriptTag: 'a script tag',
  multiline: 'One argument per line',
  verbose: 'Show the request too (--verbose)',
  follow: 'Follow redirects (--follow)',
  offline: 'Build without sending (--offline)',
  formTitle: 'Request',
  resultTitle: 'Code',
  codeTitle: 'JavaScript',
  shellTitle: 'Shell',

  // What the fetch() code had to change.
  bodyDropped: (method: string) =>
    `Browsers refuse to send a body with ${method}, so fetch would throw. The body is left out; choose POST, PUT or PATCH to send it.`,
  headNoBody: 'A HEAD response has no body, so the code does not try to read one.',
  contentTypeAdded:
    'A Content-Type: application/json header is added, because fetch labels a string body as plain text.',
  merged: (names: string) =>
    `Repeated headers were joined into one, since a headers object holds each name once: ${names}.`,
  unsafeIntegers:
    'The JSON holds integers too large for JavaScript to keep exactly, so it is sent as the string you wrote instead of being rebuilt as an object.',
  forbidden: (names: string) =>
    `Browsers do not let a script set ${names}, and quietly send the request without it. Node.js and Deno send it as written.`,

  // What the Axios code had to change.
  axiosBodyOnGet: (method: string) =>
    `Browsers send no body with ${method}, so Axios drops it there; Node.js sends it. Many servers ignore a ${method} body either way.`,
  axiosJsonAsText:
    'The JSON is sent as the text you wrote, with a Content-Type header, because it is not an object or array, or because rebuilding it would round its large integers.',
  axiosTextContentType:
    'A Content-Type: text/plain header is added so the server is told what the text is.',
  axiosForbidden: (names: string) =>
    `Browsers do not let a script set ${names}, and quietly send the request without it. Node.js sends it as written.`,

  // What the HTTPie command had to change.
  httpieRawJson:
    'The JSON is passed whole with --raw (HTTPie 3.0 or later), because it is not a flat object with plain keys, or it holds integers too large to rebuild exactly.',
  httpieRawForm:
    'The form is passed encoded with --raw (HTTPie 3.0 or later), because a field name or value contains a character HTTPie would read as an instruction.',
  httpieRawText: 'The text is passed with --raw, which needs HTTPie 3.0 or later.',
  httpieContentTypeAdded: (type: string) =>
    `A Content-Type: ${type} header is added so the server is told what the --raw body is.`,
  httpieBackslash: (name: string) =>
    `The ${name} header contains a backslash, which HTTPie reads as an escape before : = @ or ;. Check that the value arrives as you meant.`,
});
