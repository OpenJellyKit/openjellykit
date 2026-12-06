export type Header = { name: string; value: string };

export type FormPart =
  | { kind: 'text'; name: string; value: string }
  | { kind: 'file'; name: string; path: string; filename?: string; type?: string };

/**
 * `raw` is sent byte for byte. `form` is a list of fields sent as
 * application/x-www-form-urlencoded; it exists so a generated curl command can
 * show the fields one by one instead of a pre-encoded string.
 */
export type RequestBody =
  | { kind: 'raw'; text: string }
  | { kind: 'form'; fields: Array<[name: string, value: string]> }
  | { kind: 'multipart'; parts: FormPart[] };

export type CurlRequest = {
  method: string;
  url: string;
  headers: Header[];
  body: RequestBody | null;
  auth: { user: string; password: string } | null;
  followRedirects: boolean;
  insecure: boolean;
  compressed: boolean;
  timeoutSeconds: number | null;
};

/** Facts about a command that could not be carried over exactly. Tools word them. */
export type CurlNote =
  | { kind: 'ignored-option'; option: string }
  | { kind: 'unknown-option'; option: string }
  | { kind: 'reads-file'; option: string; path: string }
  | { kind: 'extra-url'; url: string }
  | { kind: 'more-commands' }
  | { kind: 'no-password' }
  | { kind: 'other-auth'; option: string }
  | { kind: 'bad-header'; header: string };

export type ParsedCurl = { request: CurlRequest; notes: CurlNote[] };

export const MAX_WORDS = 20_000;
