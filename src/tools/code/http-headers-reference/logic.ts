import type { Readout, ReadoutSection } from '@/lib/readout';
import { code } from '@/lib/strings';
import type { Inputs } from './options';
import { s } from './strings';

type Direction = 'request' | 'response' | 'both';

/** Name, where it is sent, an example value and the specification. Its purpose lives in strings.ts. */
const HEADERS: readonly [string, Direction, string, string | null][] = [
  [
    code`Accept`,
    'request',
    code`application/json, text/plain;q=0.8, */*;q=0.1`,
    code`RFC 9110 §12.5.1`,
  ],
  [code`Accept-Encoding`, 'request', code`gzip, deflate, br, zstd`, code`RFC 9110 §12.5.3`],
  [code`Accept-Language`, 'request', code`fr-CH, fr;q=0.9, en;q=0.8`, code`RFC 9110 §12.5.4`],
  [code`Authorization`, 'request', code`Bearer eyJhbGciOiJIUzI1NiJ9…`, code`RFC 9110 §11.6.2`],
  [code`Cookie`, 'request', code`session=8f2c1d; theme=dark`, code`RFC 6265 §5.4`],
  [code`Expect`, 'request', code`100-continue`, code`RFC 9110 §10.1.1`],
  [code`Forwarded`, 'request', code`for=192.0.2.60;proto=https;by=203.0.113.43`, code`RFC 7239`],
  [code`Host`, 'request', code`api.example.com:8443`, code`RFC 9110 §7.2`],
  [code`If-Match`, 'request', code`"33a64df5"`, code`RFC 9110 §13.1.1`],
  [code`If-Modified-Since`, 'request', code`Wed, 21 Oct 2026 07:28:00 GMT`, code`RFC 9110 §13.1.3`],
  [code`If-None-Match`, 'request', code`"33a64df5", W/"0815"`, code`RFC 9110 §13.1.2`],
  [code`If-Range`, 'request', code`"33a64df5"`, code`RFC 9110 §13.1.5`],
  [
    code`If-Unmodified-Since`,
    'request',
    code`Wed, 21 Oct 2026 07:28:00 GMT`,
    code`RFC 9110 §13.1.4`,
  ],
  [code`Origin`, 'request', code`https://app.example.com`, code`RFC 6454 §7`],
  [code`Range`, 'request', code`bytes=0-1023`, code`RFC 9110 §14.2`],
  [code`Referer`, 'request', code`https://www.example.com/pricing`, code`RFC 9110 §10.1.3`],
  [code`Sec-Fetch-Site`, 'request', code`same-origin`, code`Fetch Metadata`],
  [code`Sec-Fetch-Mode`, 'request', code`cors`, code`Fetch Metadata`],
  [code`Sec-Fetch-Dest`, 'request', code`image`, code`Fetch Metadata`],
  [code`User-Agent`, 'request', code`curl/8.7.1`, code`RFC 9110 §10.1.5`],
  [code`X-Forwarded-For`, 'request', code`203.0.113.195, 198.51.100.17`, null],
  [code`X-Forwarded-Proto`, 'request', code`https`, null],
  [code`X-Requested-With`, 'request', code`XMLHttpRequest`, null],
  [code`Priority`, 'request', code`u=1, i`, code`RFC 9218`],
  [code`Access-Control-Request-Method`, 'request', code`PUT`, code`Fetch Standard`],
  [
    code`Access-Control-Request-Headers`,
    'request',
    code`content-type, authorization`,
    code`Fetch Standard`,
  ],
  [code`Cache-Control`, 'both', code`public, max-age=31536000, immutable`, code`RFC 9111 §5.2`],
  [code`Connection`, 'both', code`keep-alive`, code`RFC 9110 §7.6.1`],
  [code`Content-Encoding`, 'both', code`br`, code`RFC 9110 §8.4`],
  [code`Content-Length`, 'both', code`348`, code`RFC 9110 §8.6`],
  [code`Content-Type`, 'both', code`application/json; charset=utf-8`, code`RFC 9110 §8.3`],
  [code`Date`, 'both', code`Tue, 15 Dec 2026 08:12:31 GMT`, code`RFC 9110 §6.6.1`],
  [code`Transfer-Encoding`, 'both', code`chunked`, code`RFC 9112 §6.1`],
  [code`Upgrade`, 'both', code`websocket`, code`RFC 9110 §7.8`],
  [code`Accept-Ranges`, 'response', code`bytes`, code`RFC 9110 §14.3`],
  [
    code`Access-Control-Allow-Origin`,
    'response',
    code`https://app.example.com`,
    code`Fetch Standard`,
  ],
  [code`Access-Control-Allow-Methods`, 'response', code`GET, POST, PUT`, code`Fetch Standard`],
  [
    code`Access-Control-Allow-Headers`,
    'response',
    code`Content-Type, Authorization`,
    code`Fetch Standard`,
  ],
  [code`Access-Control-Allow-Credentials`, 'response', code`true`, code`Fetch Standard`],
  [
    code`Access-Control-Expose-Headers`,
    'response',
    code`X-Total-Count, ETag`,
    code`Fetch Standard`,
  ],
  [code`Access-Control-Max-Age`, 'response', code`600`, code`Fetch Standard`],
  [code`Age`, 'response', code`86`, code`RFC 9111 §5.1`],
  [code`Allow`, 'response', code`GET, HEAD, OPTIONS`, code`RFC 9110 §10.2.1`],
  [code`Alt-Svc`, 'response', code`h3=":443"; ma=86400`, code`RFC 7838`],
  [
    code`Content-Disposition`,
    'response',
    code`attachment; filename="report-2026.pdf"`,
    code`RFC 6266`,
  ],
  [code`Content-Language`, 'response', code`de-AT`, code`RFC 9110 §8.5`],
  [code`Content-Range`, 'response', code`bytes 0-1023/146515`, code`RFC 9110 §14.4`],
  [
    code`Content-Security-Policy`,
    'response',
    code`default-src 'self'; img-src 'self' data:`,
    code`CSP Level 3`,
  ],
  [code`Cross-Origin-Opener-Policy`, 'response', code`same-origin`, code`HTML Standard`],
  [code`Cross-Origin-Embedder-Policy`, 'response', code`require-corp`, code`HTML Standard`],
  [code`Cross-Origin-Resource-Policy`, 'response', code`same-site`, code`Fetch Standard`],
  [code`ETag`, 'response', code`"33a64df5"`, code`RFC 9110 §8.8.3`],
  [code`Expires`, 'response', code`Thu, 01 Jan 2027 00:00:00 GMT`, code`RFC 9111 §5.3`],
  [code`Last-Modified`, 'response', code`Wed, 21 Oct 2026 07:28:00 GMT`, code`RFC 9110 §8.8.2`],
  [
    code`Link`,
    'response',
    code`</fonts/inter.woff2>; rel=preload; as=font; crossorigin`,
    code`RFC 8288`,
  ],
  [code`Location`, 'response', code`/v1/orders/1042`, code`RFC 9110 §10.2.2`],
  [
    code`Permissions-Policy`,
    'response',
    code`camera=(), geolocation=(self)`,
    code`Permissions Policy`,
  ],
  [code`Referrer-Policy`, 'response', code`strict-origin-when-cross-origin`, code`Referrer Policy`],
  [code`Retry-After`, 'response', code`120`, code`RFC 9110 §10.2.3`],
  [code`Server`, 'response', code`nginx`, code`RFC 9110 §10.2.4`],
  [code`Server-Timing`, 'response', code`db;dur=53, render;dur=12.4`, code`Server Timing`],
  [
    code`Set-Cookie`,
    'response',
    code`session=8f2c1d; Path=/; Secure; HttpOnly; SameSite=Lax`,
    code`RFC 6265 §4.1`,
  ],
  [
    code`Strict-Transport-Security`,
    'response',
    code`max-age=63072000; includeSubDomains; preload`,
    code`RFC 6797`,
  ],
  [code`Vary`, 'response', code`Accept-Encoding, Origin`, code`RFC 9110 §12.5.5`],
  [
    code`WWW-Authenticate`,
    'response',
    code`Bearer realm="api", error="invalid_token"`,
    code`RFC 9110 §11.6.1`,
  ],
  [code`X-Content-Type-Options`, 'response', code`nosniff`, code`Fetch Standard`],
  [code`X-Frame-Options`, 'response', code`DENY`, code`RFC 7034`],
];

export type HeaderEntry = {
  name: string;
  direction: Direction;
  purpose: string;
  example: string;
  /** The specification, or null for a widespread convention with none. */
  spec: string | null;
};

function purposeOf(name: string): string {
  const value = s[code`p${name.replace(/-/g, '')}` as keyof typeof s];
  return typeof value === 'string' ? value : '';
}

/** Every header, sorted by name, read from the strings table each time so a change of language applies. */
export function headers(): HeaderEntry[] {
  return HEADERS.map(([name, direction, example, spec]) => ({
    name,
    direction,
    purpose: purposeOf(name),
    example,
    spec,
  })).sort((a, b) => a.name.localeCompare(b.name, 'en'));
}

/** At or below this many matches each header gets its full entry; above it, a table. */
export const DETAIL_LIMIT = 12;

export function findHeaders(query: string, direction: Inputs['direction']): HeaderEntry[] {
  const wanted = query.trim().toLowerCase().replace(/:$/, '');
  const words = wanted.split(/\s+/).filter(Boolean);
  // A header named exactly comes first; the others that mention it follow.
  const all = headers().sort(
    (a, b) => Number(b.name.toLowerCase() === wanted) - Number(a.name.toLowerCase() === wanted),
  );
  return all.filter((entry) => {
    if (direction !== 'all' && entry.direction !== direction && entry.direction !== 'both') {
      return false;
    }
    const haystack =
      `${entry.name} ${entry.name.replace(/-/g, ' ')} ${entry.purpose}`.toLowerCase();
    return words.every((word) => haystack.includes(word));
  });
}

function sentIn(direction: Direction): string {
  if (direction === 'request') return s.inRequest;
  if (direction === 'response') return s.inResponse;
  return s.inBoth;
}

export function lookup(inputs: Inputs): Readout {
  const found = findHeaders(inputs.query, inputs.direction);
  const total = HEADERS.length;
  if (found.length === 0) {
    return {
      summary: { tone: 'warn', text: s.noMatch },
      sections: [{ kind: 'note', tone: 'info', text: s.noMatchHint }],
    };
  }
  const summary = { tone: 'neutral' as const, text: s.matches(found.length, total) };
  if (found.length > DETAIL_LIMIT) {
    return {
      summary,
      sections: [
        {
          kind: 'table',
          columns: [s.headerColumn, s.sentInColumn, s.purposeColumn],
          rows: found.map((entry) => [entry.name, sentIn(entry.direction), entry.purpose]),
        },
        { kind: 'note', tone: 'neutral', text: s.narrowHint },
      ],
    };
  }
  const sections: ReadoutSection[] = found.map((entry) => ({
    kind: 'rows',
    title: entry.name,
    rows: [
      { label: s.purpose, value: entry.purpose },
      { label: s.example, value: code`${entry.name}: ${entry.example}`, mono: true, copy: true },
      { label: s.sentIn, value: sentIn(entry.direction) },
      { label: s.defined, value: entry.spec ?? s.convention, mono: entry.spec !== null },
    ],
  }));
  return { summary, sections };
}
