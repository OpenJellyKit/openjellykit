import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { decodeJwt, inspectJwt, relativeTime, validity } from './logic';

function segment(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function makeToken(header: unknown, payload: unknown, signature = 'c2lnbmF0dXJl'): string {
  return `${segment(header)}.${segment(payload)}.${signature}`;
}

// The widely published HS256 example token.
const EXAMPLE =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c';

const NOW = Date.UTC(2026, 5, 1, 12, 0, 0);

describe('decodeJwt', () => {
  it('decodes a standard token', () => {
    const decoded = decodeJwt(EXAMPLE);
    expect(decoded.header).toEqual({ alg: 'HS256', typ: 'JWT' });
    expect(decoded.payload).toEqual({ sub: '1234567890', name: 'John Doe', iat: 1516239022 });
    expect(decoded.signatureBytes).toBe(32);
  });

  it('accepts a Bearer prefix, surrounding whitespace and wrapped lines', () => {
    expect(decodeJwt(`  Bearer ${EXAMPLE}\n`).payload.name).toBe('John Doe');
    expect(decodeJwt(`${EXAMPLE.slice(0, 40)}\n${EXAMPLE.slice(40)}`).payload.name).toBe(
      'John Doe',
    );
  });

  it('measures a well-formed signature, with or without padding', () => {
    const token = (signature: string) => makeToken({ alg: 'HS256' }, {}, signature);
    expect(decodeJwt(token('c2lnbmF0dXJl')).signatureBytes).toBe(9);
    expect(decodeJwt(token('YQ')).signatureBytes).toBe(1);
    expect(decodeJwt(token('YQ==')).signatureBytes).toBe(1);
    expect(decodeJwt(token('-_-_')).signatureBytes).toBe(3);
    expect(decodeJwt(token('')).signatureBytes).toBe(0);
  });

  it('treats a signature of nothing but padding as no signature', () => {
    const readout = inspectJwt(makeToken({ alg: 'HS256' }, {}, '=='), NOW);
    expect(decodeJwt(makeToken({ alg: 'HS256' }, {}, '==')).signatureBytes).toBe(0);
    expect(
      readout.sections.some(
        (section) => section.kind === 'note' && section.text.startsWith('This token is unsigned'),
      ),
    ).toBe(true);
  });

  it('gives no size for a signature that is not Base64URL', () => {
    const token = (signature: string) => makeToken({ alg: 'HS256' }, {}, signature);
    // "+" and "/" belong to standard Base64, not to the URL-safe alphabet a JWT uses.
    for (const signature of ['!!!$$$', 'ab+/', 'x', 'c2lnb', 'YQ===', 'Y=Q']) {
      expect(decodeJwt(token(signature)).signatureBytes, signature).toBeNull();
    }
  });

  it('decodes non-ASCII claims', () => {
    expect(decodeJwt(makeToken({ alg: 'HS256' }, { name: 'Zoë 山田' })).payload.name).toBe(
      'Zoë 山田',
    );
  });

  it('explains what is wrong with malformed input', () => {
    expect(() => decodeJwt('not-a-token')).toThrow(/does not look like/);
    expect(() => decodeJwt('a.b')).toThrow(ToolError);
    expect(() => decodeJwt('a.b.c.d.e')).toThrow(/encrypted token/);
    expect(() => decodeJwt('@@@.e30.sig')).toThrow(/header is not valid Base64URL/);
    expect(() => decodeJwt(`${segment({ alg: 'none' })}.bm90IGpzb24.`)).toThrow(
      /payload is not valid JSON/,
    );
    expect(() => decodeJwt(`${segment([1, 2])}.${segment({})}.x`)).toThrow(
      /header is not a JSON object/,
    );
  });
});

describe('validity', () => {
  const second = Math.floor(NOW / 1000);

  it('reports expired, not-yet-valid, valid and non-expiring tokens', () => {
    expect(validity({ exp: second - 60 }, NOW)).toEqual({
      tone: 'danger',
      text: 'Expired 1 minute ago.',
    });
    expect(validity({ nbf: second + 7200, exp: second + 9000 }, NOW).tone).toBe('warn');
    expect(validity({ exp: second + 3600 }, NOW)).toEqual({
      tone: 'ok',
      text: 'Within its validity period: it expires in 1 hour.',
    });
    expect(validity({}, NOW).text).toMatch(/never expires/);
  });

  it('treats the exact expiry instant as expired', () => {
    expect(validity({ exp: second }, NOW).tone).toBe('danger');
  });

  it('says that an exp it cannot read is present, instead of calling the token non-expiring', () => {
    for (const exp of ['tomorrow', '1700000000', null, true, 0, -5, 1e300, [1700000000]]) {
      expect(validity({ exp }, NOW), JSON.stringify(exp)).toEqual({
        tone: 'warn',
        text: 'The exp claim is not a usable NumericDate (a number of seconds since 1970), so expiry cannot be checked.',
      });
    }
  });

  it('recognises an exp given in milliseconds', () => {
    for (const exp of [1_700_000_000_000, NOW + 3_600_000, 1e11]) {
      expect(validity({ exp }, NOW), String(exp)).toEqual({
        tone: 'warn',
        text: 'The exp claim looks like milliseconds rather than seconds since 1970, so expiry cannot be checked.',
      });
    }
  });

  it('does not call a token valid when its nbf cannot be read', () => {
    expect(validity({ exp: second + 3600, nbf: 'yesterday' }, NOW)).toEqual({
      tone: 'warn',
      text: 'The nbf claim is not a usable NumericDate (a number of seconds since 1970), so the start of its validity cannot be checked.',
    });
    expect(validity({ nbf: NOW - 60_000 }, NOW)).toEqual({
      tone: 'warn',
      text: 'The nbf claim looks like milliseconds rather than seconds since 1970, so the start of its validity cannot be checked.',
    });
  });

  it('reports the most serious finding first', () => {
    expect(validity({ exp: second - 60, nbf: 'yesterday' }, NOW).text).toBe(
      'Expired 1 minute ago.',
    );
    expect(validity({ exp: 'tomorrow', nbf: second + 7200 }, NOW).text).toMatch(/^The exp claim/);
    expect(validity({ nbf: second - 60 }, NOW).text).toMatch(/never expires/);
  });
});

describe('relativeTime', () => {
  it('uses the largest whole unit', () => {
    expect(relativeTime(NOW + 90_000, NOW)).toBe('in 1 minute');
    expect(relativeTime(NOW - 3 * 86_400_000, NOW)).toBe('3 days ago');
    expect(relativeTime(NOW + 400 * 86_400_000, NOW)).toBe('in 1 year');
    expect(relativeTime(NOW + 200, NOW)).toBe('right now');
  });
});

describe('inspectJwt', () => {
  it('builds a readout with readable dates', () => {
    const readout = inspectJwt(EXAMPLE, NOW);
    expect(readout.summary?.tone).toBe('warn');
    const claims = readout.sections.find(
      (section) => section.kind === 'rows' && section.title === 'Claims',
    );
    expect(
      claims?.kind === 'rows' && claims.rows.find((row) => row.label.includes('iat'))?.value,
    ).toBe('2018-01-18 01:30:22 UTC');
  });

  it('flags unsigned tokens', () => {
    const readout = inspectJwt(`${segment({ alg: 'none' })}.${segment({ sub: 'x' })}.`, NOW);
    expect(
      readout.sections.some((section) => section.kind === 'note' && section.tone === 'danger'),
    ).toBe(true);
  });

  const signatureRow = (token: string) => {
    const section = inspectJwt(token, NOW).sections.find(
      (candidate) => candidate.kind === 'rows' && candidate.title === 'Token',
    );
    return section?.kind === 'rows'
      ? section.rows.find((row) => row.label === 'Signature')
      : undefined;
  };
  const dangerNotes = (token: string) =>
    inspectJwt(token, NOW).sections.flatMap((section) =>
      section.kind === 'note' && section.tone === 'danger' ? [section.text] : [],
    );

  it('reports the size of a well-formed signature', () => {
    expect(signatureRow(EXAMPLE)).toEqual({
      label: 'Signature',
      value: '32 bytes, not verified',
      tone: 'neutral',
    });
    expect(dangerNotes(EXAMPLE)).toEqual([]);
  });

  it('flags a signature that is not Base64URL instead of giving it a size', () => {
    for (const signature of ['!!!$$$', 'abc+def', 'x', 'c2lnb', 'c2ln=bmF0', '===']) {
      const token = makeToken({ alg: 'HS256' }, { sub: 'x' }, signature);
      expect(signatureRow(token), signature).toEqual({
        label: 'Signature',
        value: 'Not valid Base64URL',
        tone: 'danger',
      });
      expect(dangerNotes(token), signature).toEqual([
        'The signature section is not valid Base64URL, so a verifier would reject this token. It may have been cut short or altered when it was copied.',
      ]);
    }
  });

  it('still shows the claims of a token whose signature is damaged', () => {
    const readout = inspectJwt('eyJhbGciOiJIUzI1NiJ9.e30.!!!$$$', NOW);
    expect(readout.sections.at(-2)).toEqual({
      kind: 'code',
      title: 'Header',
      text: '{\n  "alg": "HS256"\n}',
    });
  });
});
