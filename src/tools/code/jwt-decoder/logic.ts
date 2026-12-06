import { decodeText } from '@/engines/base64';
import { ToolError } from '@/lib/errors';
import type { Readout, ReadoutRow } from '@/lib/readout';
import { s } from './strings';

export type DecodedJwt = {
  header: Record<string, unknown>;
  payload: Record<string, unknown>;
  signature: string;
  /** Number of bytes in the decoded signature, or null if it is not valid Base64URL. */
  signatureBytes: number | null;
};

const BASE64URL = /^[A-Za-z0-9_-]*={0,2}$/;

function decodeSegment(segment: string, name: string): Record<string, unknown> {
  if (!BASE64URL.test(segment) || segment.length === 0) {
    throw new ToolError(s.theIsNotValidBase64url(name), {
      detail: s.aJwtSectionMay,
    });
  }
  // The shared Base64 engine reads the URL-safe alphabet and copes with
  // missing padding. Bytes that are not UTF-8 text come back as null.
  let text: string | null;
  try {
    text = decodeText(segment).text;
  } catch (cause) {
    throw new ToolError(s.theCouldNotBeDecoded(name), { cause });
  }
  if (text === null) throw new ToolError(s.theCouldNotBeDecoded(name));
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (cause) {
    throw new ToolError(s.theIsNotValidJson(name), {
      detail: s.thisLooksLikeAn,
      cause,
    });
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new ToolError(s.theIsNotAJson(name));
  }
  return value as Record<string, unknown>;
}

export function decodeJwt(token: string): DecodedJwt {
  const compact = token
    .trim()
    .replace(/^Bearer\s+/i, '')
    .replace(/\s+/g, '');
  const parts = compact.split('.');
  if (parts.length === 5) {
    throw new ToolError(s.thisIsAnEncryptedToken, {
      detail: s.itsContentsCannotBe,
    });
  }
  if (parts.length !== 3) {
    throw new ToolError(s.thatDoesNotLook, {
      detail: s.aJwtHasThree(parts.length),
    });
  }
  const [head = '', body = '', signature = ''] = parts;
  const header = decodeSegment(head, 'header');
  const payload = decodeSegment(body, 'payload');
  // The signature is not decoded, so its shape is checked instead: the right
  // alphabet, and not the one length (4n + 1) that no whole number of bytes encodes to.
  const unpadded = signature.replace(/=+$/, '');
  const wellFormed = BASE64URL.test(signature) && unpadded.length % 4 !== 1;
  return {
    header,
    payload,
    signature,
    signatureBytes: wellFormed ? Math.floor((unpadded.length * 3) / 4) : null,
  };
}

const CLAIM_NAMES: Record<string, string> = {
  iss: s.issuer,
  sub: s.subject,
  aud: s.audience,
  exp: s.expires,
  nbf: s.notValidBefore,
  iat: s.issuedAt,
  jti: s.tokenId,
};

/** "in 5 minutes", "3 days ago". Largest sensible unit, rounded down. */
export function relativeTime(targetMs: number, nowMs: number): string {
  const diff = targetMs - nowMs;
  const seconds = Math.abs(diff) / 1000;
  const units: [number, (count: number) => string][] = [
    [31_536_000, s.years],
    [2_592_000, s.months],
    [86_400, s.days],
    [3600, s.hours],
    [60, s.minutes],
    [1, s.seconds],
  ];
  for (const [size, unit] of units) {
    if (seconds >= size) {
      const text = unit(Math.floor(seconds / size));
      return diff >= 0 ? s.inTime(text) : s.ago(text);
    }
  }
  return s.rightNow;
}

function isTimestamp(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 && value < 1e11;
}

function formatDate(seconds: number): string {
  return new Date(seconds * 1000).toISOString().replace('T', ' ').replace('.000Z', ' UTC');
}

export type Validity = { tone: 'ok' | 'warn' | 'danger'; text: string };

/** Why a time claim that is present cannot be read as a time. */
function unreadable(name: 'exp' | 'nbf', value: unknown): string {
  // From 1e11 up, a count of seconds is past the year 5000, while a count of
  // milliseconds is a date since 1973: the usual result of passing Date.now().
  return typeof value === 'number' && value >= 1e11 && value < 1e14
    ? s.claimInMilliseconds(name)
    : s.claimNotNumericDate(name);
}

export function validity(payload: Record<string, unknown>, nowMs: number): Validity {
  const { exp, nbf } = payload;
  if (isTimestamp(exp) && exp * 1000 <= nowMs) {
    return { tone: 'danger', text: s.expired(relativeTime(exp * 1000, nowMs)) };
  }
  // A claim that is present but unreadable is not an absent one. The token
  // does have an expiry or a start, and only its issuer knows when.
  if (exp !== undefined && !isTimestamp(exp)) {
    return { tone: 'warn', text: s.expiryUnchecked(unreadable('exp', exp)) };
  }
  if (isTimestamp(nbf) && nbf * 1000 > nowMs) {
    return {
      tone: 'warn',
      text: s.notValidYetItBecomes(relativeTime(nbf * 1000, nowMs)),
    };
  }
  if (nbf !== undefined && !isTimestamp(nbf)) {
    return {
      tone: 'warn',
      text: s.startUnchecked(unreadable('nbf', nbf)),
    };
  }
  if (isTimestamp(exp)) {
    return {
      tone: 'ok',
      text: s.withinItsValidityPeriodIt(relativeTime(exp * 1000, nowMs)),
    };
  }
  return { tone: 'warn', text: s.noExpiryClaimThis };
}

/** Builds the full readout for a token. `nowMs` is injectable for tests. */
export function inspectJwt(token: string, nowMs: number = Date.now()): Readout {
  const decoded = decodeJwt(token);
  const algorithm = typeof decoded.header.alg === 'string' ? decoded.header.alg : 'unknown';
  const state = validity(decoded.payload, nowMs);

  const claims: ReadoutRow[] = [];
  for (const [key, value] of Object.entries(decoded.payload)) {
    const label = CLAIM_NAMES[key] ? `${CLAIM_NAMES[key]} (${key})` : key;
    if ((key === 'exp' || key === 'nbf' || key === 'iat') && isTimestamp(value)) {
      claims.push({
        label,
        value: formatDate(value),
        hint: `${value} · ${relativeTime(value * 1000, nowMs)}`,
        mono: true,
        tone: key === 'exp' && value * 1000 <= nowMs ? 'danger' : 'neutral',
      });
    } else {
      claims.push({
        label,
        value: typeof value === 'string' ? value : JSON.stringify(value),
        mono: true,
        copy: typeof value === 'string' && value.length > 12,
      });
    }
  }

  const unsigned = algorithm.toLowerCase() === 'none' || decoded.signatureBytes === 0;
  const malformed = !unsigned && decoded.signatureBytes === null;
  return {
    summary: { tone: state.tone, text: state.text },
    sections: [
      {
        kind: 'rows',
        title: s.token,
        rows: [
          {
            label: s.algorithm,
            value: algorithm,
            mono: true,
            tone: unsigned ? 'danger' : 'neutral',
          },
          ...(typeof decoded.header.typ === 'string'
            ? [{ label: s.typeLabel, value: decoded.header.typ, mono: true }]
            : []),
          ...(typeof decoded.header.kid === 'string'
            ? [{ label: s.keyId, value: decoded.header.kid, mono: true, copy: true }]
            : []),
          {
            label: s.signature,
            value: unsigned
              ? s.none
              : malformed
                ? s.signatureNotBase64url
                : s.bytesNotVerified(decoded.signatureBytes ?? 0),
            tone: unsigned || malformed ? 'danger' : 'neutral',
          },
        ],
      },
      ...(unsigned
        ? [
            {
              kind: 'note' as const,
              tone: 'danger' as const,
              text: s.thisTokenIsUnsigned,
            },
          ]
        : []),
      ...(malformed
        ? [
            {
              kind: 'note' as const,
              tone: 'danger' as const,
              text: s.signatureMalformed,
            },
          ]
        : []),
      ...(claims.length > 0 ? [{ kind: 'rows' as const, title: s.claims, rows: claims }] : []),
      { kind: 'code', title: s.header, text: JSON.stringify(decoded.header, null, 2) },
      { kind: 'code', title: s.payload, text: JSON.stringify(decoded.payload, null, 2) },
    ],
  };
}
