import { defineStrings } from '@/lib/strings';

export const s = defineStrings('code/fetch-code-generator', {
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
  formTitle: 'Request',
  resultTitle: 'Code',
  codeTitle: 'JavaScript',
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
});
