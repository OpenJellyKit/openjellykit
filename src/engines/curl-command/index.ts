/**
 * curl commands: read one into a request, and write a request out as a curl
 * command or as code for fetch, Axios, Python requests, Go net/http or PHP's
 * curl extension. Nothing here sends anything.
 */
export type { CurlNote, CurlRequest, FormPart, Header, ParsedCurl, RequestBody } from './model';
export { MAX_WORDS } from './model';
export { parseCurl } from './parse';
export { splitCommand } from './tokenize';
export { curlUrlEncode } from './urlencode';
export { quoteGo, quoteJs, quotePhp, quoteShell } from './quote';
export {
  TARGETS,
  bodyText,
  emitAxios,
  emitCurl,
  emitFetch,
  emitGo,
  emitPhp,
  emitPython,
  type CurlStyle,
  type EmitResult,
  type Target,
  type Unsupported,
} from './emit';

import type { CurlRequest } from './model';
import {
  emitAxios,
  emitFetch,
  emitGo,
  emitPhp,
  emitPython,
  type EmitResult,
  type Target,
} from './emit';

const EMITTERS: Record<Target, (request: CurlRequest) => EmitResult> = {
  fetch: emitFetch,
  axios: emitAxios,
  python: emitPython,
  go: emitGo,
  php: emitPhp,
};

export function emitCode(request: CurlRequest, target: Target): EmitResult {
  return EMITTERS[target](request);
}
