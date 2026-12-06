import { encodeText } from '@/engines/base64';
import { code } from '@/lib/strings';
import type { CurlRequest, FormPart, Header } from './model';
import { quoteGo, quoteJs, quotePhp, quoteShell } from './quote';
import { curlUrlEncode } from './urlencode';

export const TARGETS = ['fetch', 'axios', 'python', 'go', 'php'] as const;
export type Target = (typeof TARGETS)[number];

/** What a target language cannot express from the request. Tools word them. */
export type Unsupported = 'insecure' | 'part-type';

export type EmitResult = { code: string; unsupported: Unsupported[] };

const FORM_TYPE = 'application/x-www-form-urlencoded';

function lower(name: string): string {
  return name.toLowerCase();
}

/** The body as the bytes curl would send, for raw and url-encoded bodies. */
export function bodyText(request: CurlRequest): string | null {
  const body = request.body;
  if (body === null || body.kind === 'multipart') return null;
  if (body.kind === 'raw') return body.text;
  return body.fields
    .map(([name, value]) => `${curlUrlEncode(name)}=${curlUrlEncode(value)}`)
    .join('&');
}

/** A header the person wrote by hand replaces what -u would send. */
function effectiveAuth(request: CurlRequest): CurlRequest['auth'] {
  return request.headers.some((header) => lower(header.name) === 'authorization')
    ? null
    : request.auth;
}

/**
 * Libraries write their own multipart boundary, so a Content-Type that names
 * another one would break the body.
 */
function sentHeaders(request: CurlRequest): Header[] {
  if (request.body?.kind !== 'multipart') return request.headers;
  return request.headers.filter(
    (header) =>
      !(lower(header.name) === 'content-type' && lower(header.value).startsWith('multipart/')),
  );
}

/** Libraries that keep headers in a map need repeated names folded into one. */
function foldedHeaders(headers: readonly Header[]): Header[] {
  const folded: Header[] = [];
  // Looked up by name, not searched for: a search per header made thousands of them quadratic.
  const byName = new Map<string, Header>();
  for (const header of headers) {
    const name = lower(header.name);
    const existing = byName.get(name);
    if (existing === undefined) {
      const first = { ...header };
      byName.set(name, first);
      folded.push(first);
    } else {
      existing.value += (name === 'cookie' ? '; ' : ', ') + header.value;
    }
  }
  return folded;
}

function basicCredentials(auth: { user: string; password: string }): string {
  return encodeText(`${auth.user}:${auth.password}`);
}

function baseName(path: string): string {
  return path.split(/[\\/]/).pop() || path;
}

function seconds(value: number): string {
  return String(value);
}

function milliseconds(value: number): number {
  return Math.round(value * 1000);
}

function fileParts(request: CurlRequest): Extract<FormPart, { kind: 'file' }>[] {
  return request.body?.kind === 'multipart'
    ? request.body.parts.filter((part) => part.kind === 'file')
    : [];
}

// JavaScript (fetch and axios share the FormData part)

function jsFormLines(request: CurlRequest): string[] {
  if (request.body?.kind !== 'multipart') return [];
  const lines = [code`const form = new FormData();`];
  for (const part of request.body.parts) {
    if (part.kind === 'text') {
      lines.push(code`form.append(${quoteJs(part.name)}, ${quoteJs(part.value)});`);
    } else {
      const options = part.type ? code`, { type: ${quoteJs(part.type)} }` : '';
      lines.push(
        code`form.append(${quoteJs(part.name)}, await openAsBlob(${quoteJs(part.path)}${options}), ${quoteJs(part.filename ?? baseName(part.path))});`,
      );
    }
  }
  return lines;
}

function jsHeaderLines(headers: Header[], indent: string): string[] {
  if (headers.length === 0) return [];
  return [
    code`${indent}headers: {`,
    ...headers.map((header) => code`${indent}  ${quoteJs(header.name)}: ${quoteJs(header.value)},`),
    code`${indent}},`,
  ];
}

export function emitFetch(request: CurlRequest): EmitResult {
  const auth = effectiveAuth(request);
  const headers = foldedHeaders(sentHeaders(request));
  if (auth) headers.push({ name: 'Authorization', value: code`Basic ${basicCredentials(auth)}` });
  const text = bodyText(request);
  const options: string[] = [];
  if (request.method !== 'GET') options.push(code`  method: ${quoteJs(request.method)},`);
  options.push(...jsHeaderLines(headers, '  '));
  if (text !== null) options.push(code`  body: ${quoteJs(text)},`);
  if (request.body?.kind === 'multipart') options.push(code`  body: form,`);
  if (request.timeoutSeconds !== null) {
    options.push(code`  signal: AbortSignal.timeout(${milliseconds(request.timeoutSeconds)}),`);
  }

  const lines: string[] = [];
  if (fileParts(request).length > 0) lines.push(code`import { openAsBlob } from 'node:fs';`, '');
  const form = jsFormLines(request);
  if (form.length > 0) lines.push(...form, '');
  if (options.length === 0) {
    lines.push(code`const response = await fetch(${quoteJs(request.url)});`);
  } else {
    lines.push(code`const response = await fetch(${quoteJs(request.url)}, {`, ...options, '});');
  }
  lines.push(code`console.log(response.status);`, code`console.log(await response.text());`);
  return { code: lines.join('\n'), unsupported: request.insecure ? ['insecure'] : [] };
}

export function emitAxios(request: CurlRequest): EmitResult {
  const auth = effectiveAuth(request);
  const text = bodyText(request);
  const lines = [code`import axios from 'axios';`];
  if (request.insecure) lines.push(code`import https from 'node:https';`);
  if (fileParts(request).length > 0) lines.push(code`import { openAsBlob } from 'node:fs';`);
  lines.push('');
  const form = jsFormLines(request);
  if (form.length > 0) lines.push(...form, '');

  lines.push(
    code`const response = await axios({`,
    code`  method: ${quoteJs(request.method.toLowerCase())},`,
    code`  url: ${quoteJs(request.url)},`,
    ...jsHeaderLines(foldedHeaders(sentHeaders(request)), '  '),
  );
  if (text !== null) lines.push(code`  data: ${quoteJs(text)},`);
  if (request.body?.kind === 'multipart') lines.push(code`  data: form,`);
  if (auth) {
    lines.push(
      code`  auth: { username: ${quoteJs(auth.user)}, password: ${quoteJs(auth.password)} },`,
    );
  }
  if (request.timeoutSeconds !== null) {
    lines.push(code`  timeout: ${milliseconds(request.timeoutSeconds)},`);
  }
  if (request.insecure) {
    lines.push(code`  httpsAgent: new https.Agent({ rejectUnauthorized: false }),`);
  }
  lines.push('});', code`console.log(response.status);`, code`console.log(response.data);`);
  return { code: lines.join('\n'), unsupported: [] };
}

// Python (requests)

const PYTHON_METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']);

function pythonBytes(text: string): string {
  // requests sends a str body as Latin-1, which fails on anything else.
  return /[^\x00-\x7f]/.test(text) ? code`${quoteJs(text)}.encode('utf-8')` : quoteJs(text);
}

export function emitPython(request: CurlRequest): EmitResult {
  const auth = effectiveAuth(request);
  const text = bodyText(request);
  const call = PYTHON_METHODS.has(request.method)
    ? code`requests.${request.method.toLowerCase()}(`
    : code`requests.request(${quoteJs(request.method)}, `;
  const args: string[] = [code`    ${quoteJs(request.url)},`];
  const headers = foldedHeaders(sentHeaders(request));
  if (headers.length > 0) {
    args.push(
      code`    headers={`,
      ...headers.map((header) => code`        ${quoteJs(header.name)}: ${quoteJs(header.value)},`),
      code`    },`,
    );
  }
  if (text !== null) args.push(code`    data=${pythonBytes(text)},`);
  if (request.body?.kind === 'multipart') {
    args.push(code`    files=[`);
    for (const part of request.body.parts) {
      if (part.kind === 'text') {
        args.push(code`        (${quoteJs(part.name)}, (None, ${quoteJs(part.value)})),`);
      } else {
        const type = part.type ? code`, ${quoteJs(part.type)}` : '';
        args.push(
          code`        (${quoteJs(part.name)}, (${quoteJs(part.filename ?? baseName(part.path))}, open(${quoteJs(part.path)}, 'rb')${type})),`,
        );
      }
    }
    args.push(code`    ],`);
  }
  if (auth) args.push(code`    auth=(${quoteJs(auth.user)}, ${quoteJs(auth.password)}),`);
  if (request.timeoutSeconds !== null) {
    args.push(code`    timeout=${seconds(request.timeoutSeconds)},`);
  }
  if (request.insecure) args.push(code`    verify=False,`);
  if (!request.followRedirects) args.push(code`    allow_redirects=False,`);

  const lines = [
    code`import requests`,
    '',
    code`response = ${call}`,
    ...args,
    ')',
    code`print(response.status_code)`,
    code`print(response.text)`,
  ];
  return { code: lines.join('\n'), unsupported: [] };
}

// Go (net/http)

function goCheck(indent: string): string[] {
  return [code`${indent}if err != nil {`, code`${indent}	panic(err)`, code`${indent}}`];
}

export function emitGo(request: CurlRequest): EmitResult {
  const auth = effectiveAuth(request);
  const text = bodyText(request);
  const imports = new Set(['fmt', 'io', 'net/http']);
  const unsupported: Unsupported[] = [];
  const body: string[] = [];
  let payload = 'nil';

  if (text !== null) {
    imports.add('strings');
    body.push(code`	payload := strings.NewReader(${quoteGo(text)})`, '');
    payload = 'payload';
  } else if (request.body?.kind === 'multipart') {
    imports.add('bytes');
    imports.add('mime/multipart');
    body.push(code`	var payload bytes.Buffer`, code`	writer := multipart.NewWriter(&payload)`);
    let fileNumber = 0;
    for (const part of request.body.parts) {
      if (part.kind === 'text') {
        body.push(
          code`	if err := writer.WriteField(${quoteGo(part.name)}, ${quoteGo(part.value)}); err != nil {`,
          code`		panic(err)`,
          '	}',
        );
        continue;
      }
      imports.add('os');
      if (part.type) unsupported.push('part-type');
      fileNumber += 1;
      const file = code`file${fileNumber}`;
      const field = code`part${fileNumber}`;
      body.push(
        code`	${file}, err := os.Open(${quoteGo(part.path)})`,
        ...goCheck('	'),
        code`	defer ${file}.Close()`,
        code`	${field}, err := writer.CreateFormFile(${quoteGo(part.name)}, ${quoteGo(part.filename ?? baseName(part.path))})`,
        ...goCheck('	'),
        code`	if _, err := io.Copy(${field}, ${file}); err != nil {`,
        code`		panic(err)`,
        '	}',
      );
    }
    body.push(code`	if err := writer.Close(); err != nil {`, code`		panic(err)`, '	}', '');
    payload = '&payload';
  }

  body.push(
    code`	req, err := http.NewRequest(${quoteGo(request.method)}, ${quoteGo(request.url)}, ${payload})`,
    ...goCheck('	'),
  );
  for (const header of sentHeaders(request)) {
    if (lower(header.name) === 'host') body.push(code`	req.Host = ${quoteGo(header.value)}`);
    else body.push(code`	req.Header.Add(${quoteGo(header.name)}, ${quoteGo(header.value)})`);
  }
  if (request.body?.kind === 'multipart') {
    body.push(code`	req.Header.Set("Content-Type", writer.FormDataContentType())`);
  }
  if (auth) body.push(code`	req.SetBasicAuth(${quoteGo(auth.user)}, ${quoteGo(auth.password)})`);
  body.push('');

  const client: string[] = [];
  if (request.timeoutSeconds !== null) {
    imports.add('time');
    const value = request.timeoutSeconds;
    client.push(
      Number.isInteger(value)
        ? code`		Timeout: ${value} * time.Second,`
        : code`		Timeout: ${milliseconds(value)} * time.Millisecond,`,
    );
  }
  if (request.insecure) {
    imports.add('crypto/tls');
    client.push(
      code`		Transport: &http.Transport{`,
      code`			TLSClientConfig: &tls.Config{InsecureSkipVerify: true},`,
      '		},',
    );
  }
  if (!request.followRedirects) {
    client.push(
      code`		CheckRedirect: func(req *http.Request, via []*http.Request) error {`,
      code`			return http.ErrUseLastResponse`,
      '		},',
    );
  }
  if (client.length === 0) body.push(code`	client := &http.Client{}`);
  else body.push(code`	client := &http.Client{`, ...client, '	}');

  body.push(
    code`	resp, err := client.Do(req)`,
    ...goCheck('	'),
    code`	defer resp.Body.Close()`,
    '',
    code`	data, err := io.ReadAll(resp.Body)`,
    ...goCheck('	'),
    code`	fmt.Println(resp.Status)`,
    code`	fmt.Println(string(data))`,
  );

  const lines = [
    code`package main`,
    '',
    code`import (`,
    ...[...imports].sort().map((name) => code`	"${name}"`),
    ')',
    '',
    code`func main() {`,
    ...body,
    '}',
  ];
  return { code: lines.join('\n'), unsupported: [...new Set(unsupported)] };
}

// PHP (ext/curl)

export function emitPhp(request: CurlRequest): EmitResult {
  const auth = effectiveAuth(request);
  const text = bodyText(request);
  const hasBody = request.body !== null;
  const options = [code`    CURLOPT_RETURNTRANSFER => true,`];

  if (request.method === 'HEAD' && !hasBody) options.push(code`    CURLOPT_NOBODY => true,`);
  else if (request.method === 'POST' && !hasBody) options.push(code`    CURLOPT_POST => true,`);
  else if (request.method !== 'GET' || hasBody) {
    if (!(request.method === 'POST' && hasBody)) {
      options.push(code`    CURLOPT_CUSTOMREQUEST => ${quotePhp(request.method)},`);
    }
  }
  const headers = sentHeaders(request);
  if (headers.length > 0) {
    options.push(
      code`    CURLOPT_HTTPHEADER => [`,
      ...headers.map((header) => {
        const line = header.value === '' ? `${header.name};` : `${header.name}: ${header.value}`;
        return code`        ${quotePhp(line)},`;
      }),
      '    ],',
    );
  }
  if (text !== null) options.push(code`    CURLOPT_POSTFIELDS => ${quotePhp(text)},`);
  if (request.body?.kind === 'multipart') {
    options.push(code`    CURLOPT_POSTFIELDS => [`);
    for (const part of request.body.parts) {
      if (part.kind === 'text') {
        options.push(code`        ${quotePhp(part.name)} => ${quotePhp(part.value)},`);
      } else {
        const type = part.type ? quotePhp(part.type) : 'null';
        const name = quotePhp(part.filename ?? baseName(part.path));
        options.push(
          code`        ${quotePhp(part.name)} => new CURLFile(${quotePhp(part.path)}, ${type}, ${name}),`,
        );
      }
    }
    options.push('    ],');
  }
  if (auth)
    options.push(code`    CURLOPT_USERPWD => ${quotePhp(`${auth.user}:${auth.password}`)},`);
  if (request.followRedirects) options.push(code`    CURLOPT_FOLLOWLOCATION => true,`);
  if (request.insecure) {
    options.push(
      code`    CURLOPT_SSL_VERIFYPEER => false,`,
      code`    CURLOPT_SSL_VERIFYHOST => 0,`,
    );
  }
  if (request.compressed) options.push(code`    CURLOPT_ENCODING => '',`);
  if (request.timeoutSeconds !== null) {
    options.push(code`    CURLOPT_TIMEOUT_MS => ${milliseconds(request.timeoutSeconds)},`);
  }

  const lines = [
    '<?php',
    '',
    code`$ch = curl_init(${quotePhp(request.url)});`,
    code`curl_setopt_array($ch, [`,
    ...options,
    ']);',
    code`$response = curl_exec($ch);`,
    code`if ($response === false) {`,
    code`    echo curl_error($ch), PHP_EOL;`,
    '} else {',
    code`    echo curl_getinfo($ch, CURLINFO_RESPONSE_CODE), PHP_EOL;`,
    code`    echo $response, PHP_EOL;`,
    '}',
    code`curl_close($ch);`,
  ];
  return { code: lines.join('\n'), unsupported: [] };
}

// curl itself

function formQuote(value: string): string {
  return /[;,"\\]/.test(value) ? `"${value.replace(/["\\]/g, (char) => `\\${char}`)}"` : value;
}

export type CurlStyle = { multiline: boolean };

/** A curl command for the request, with every argument quoted for a POSIX shell. */
export function emitCurl(request: CurlRequest, style: CurlStyle = { multiline: true }): string {
  const words = ['curl'];
  const body = request.body;
  const implied = body === null ? 'GET' : 'POST';
  if (request.method === 'HEAD' && body === null) words.push('--head');
  else if (request.method !== implied) words.push(code`-X ${quoteShell(request.method)}`);
  words.push(quoteShell(request.url));

  for (const header of request.headers) {
    const automatic =
      body !== null &&
      body.kind !== 'multipart' &&
      lower(header.name) === 'content-type' &&
      header.value === FORM_TYPE;
    if (automatic) continue;
    const line = header.value === '' ? `${header.name};` : `${header.name}: ${header.value}`;
    words.push(code`-H ${quoteShell(line)}`);
  }
  if (request.auth)
    words.push(code`-u ${quoteShell(`${request.auth.user}:${request.auth.password}`)}`);

  if (body?.kind === 'raw') words.push(code`--data-raw ${quoteShell(body.text)}`);
  if (body?.kind === 'form') {
    for (const [name, value] of body.fields) {
      words.push(code`--data-urlencode ${quoteShell(`${curlUrlEncode(name)}=${value}`)}`);
    }
  }
  if (body?.kind === 'multipart') {
    for (const part of body.parts) {
      if (part.kind === 'text') {
        words.push(code`--form-string ${quoteShell(`${part.name}=${part.value}`)}`);
      } else {
        let spec = `${part.name}=@${formQuote(part.path)}`;
        if (part.type) spec += code`;type=${part.type}`;
        if (part.filename) spec += code`;filename=${formQuote(part.filename)}`;
        words.push(code`-F ${quoteShell(spec)}`);
      }
    }
  }
  // curl reads [ ] { } in an address as a pattern for several requests; -g sends them as written.
  if (/[[\]{}]/.test(request.url)) words.push('-g');
  if (request.followRedirects) words.push('-L');
  if (request.insecure) words.push('-k');
  if (request.compressed) words.push('--compressed');
  if (request.timeoutSeconds !== null) words.push(code`-m ${seconds(request.timeoutSeconds)}`);

  // The method and address stay on the first line, where people look for them.
  const firstLine = words.indexOf(quoteShell(request.url)) + 1;
  const head = words.slice(0, firstLine).join(' ');
  const rest = words.slice(firstLine);
  if (!style.multiline || rest.length === 0) return [head, ...rest].join(' ');
  return [head, ...rest].join(' \\\n  ');
}
