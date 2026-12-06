import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  base32Decode,
  base32Encode,
  buildOtpauth,
  groupCode,
  hotp,
  parseOtpauth,
  randomSecret,
  resolveConfig,
  totpAt,
  type TotpConfig,
} from './logic';
import type { Options } from './options';
import { qrMatrix } from './qr';
import { s } from './strings';

const ascii = (text: string) => new TextEncoder().encode(text);

// RFC 6238 appendix B seeds: the ASCII digits repeated to the hash's block-friendly length.
const SEED_SHA1 = ascii('12345678901234567890');
const SEED_SHA256 = ascii('12345678901234567890123456789012');
const SEED_SHA512 = ascii('1234567890123456789012345678901234567890123456789012345678901234');

function config(
  secret: Uint8Array<ArrayBuffer>,
  algorithm: TotpConfig['algorithm'],
  digits = 8,
): TotpConfig {
  return {
    secret,
    secretText: base32Encode(secret),
    algorithm,
    digits,
    period: 30,
    issuer: '',
    account: '',
    fromLink: false,
  };
}

const BASE: Options = {
  secret: '',
  issuer: '',
  account: '',
  algorithm: 'SHA1',
  digits: '6',
  period: 30,
};

describe('base32', () => {
  it('matches the RFC 4648 test vectors', () => {
    const vectors: [string, string][] = [
      ['', ''],
      ['f', 'MY'],
      ['fo', 'MZXQ'],
      ['foo', 'MZXW6'],
      ['foob', 'MZXW6YQ'],
      ['fooba', 'MZXW6YTB'],
      ['foobar', 'MZXW6YTBOI'],
    ];
    for (const [plain, encoded] of vectors) {
      expect(base32Encode(ascii(plain))).toBe(encoded);
      expect(new TextDecoder().decode(base32Decode(encoded))).toBe(plain);
    }
  });

  it('accepts lower case, spaces, hyphens and trailing padding', () => {
    expect(base32Decode('mzxw 6ytb-oi======')).toEqual(ascii('foobar'));
  });

  it('round-trips random bytes of every length', () => {
    for (let n = 0; n < 70; n++) {
      const bytes = Uint8Array.from({ length: n }, (_, i) => (i * 37 + n) & 0xff);
      expect(base32Decode(base32Encode(bytes))).toEqual(bytes);
    }
  });

  it('names a character outside the alphabet, including astral ones', () => {
    expect(() => base32Decode('JBSW1')).toThrow(s.notBase32('1'));
    expect(() => base32Decode('JBSW🙂')).toThrow(s.notBase32('🙂'));
    expect(() => base32Decode('JB=SW')).toThrow(s.badPadding);
    expect(() => base32Decode('A'.repeat(1025))).toThrow(s.secretTooLong);
  });
});

describe('hotp', () => {
  it('matches the RFC 4226 appendix D values', async () => {
    const expected = [
      '755224',
      '287082',
      '359152',
      '969429',
      '338314',
      '254676',
      '287922',
      '162583',
      '399871',
      '520489',
    ];
    const codes = await Promise.all(expected.map((_, i) => hotp(SEED_SHA1, i, 'SHA1', 6)));
    expect(codes).toEqual(expected);
  });

  it('agrees with node:crypto for a counter above 2^32', async () => {
    const counter = 2 ** 33 + 12345;
    const message = Buffer.alloc(8);
    message.writeBigUInt64BE(BigInt(counter));
    const mac = createHmac('sha256', SEED_SHA256).update(message).digest();
    const offset = (mac[mac.length - 1] ?? 0) & 0xf;
    const value = (mac.readUInt32BE(offset) & 0x7fffffff) % 1e7;
    expect(await hotp(SEED_SHA256, counter, 'SHA256', 7)).toBe(String(value).padStart(7, '0'));
  });
});

describe('totpAt', () => {
  // RFC 6238 appendix B.
  const table: [number, string, string, string][] = [
    [59, '94287082', '46119246', '90693936'],
    [1111111109, '07081804', '68084774', '25091201'],
    [1111111111, '14050471', '67062674', '99943326'],
    [1234567890, '89005924', '91819424', '93441116'],
    [2000000000, '69279037', '90698825', '38618901'],
    [20000000000, '65353130', '77737706', '47863826'],
  ];
  it.each(table)('at %i seconds', async (time, sha1, sha256, sha512) => {
    expect((await totpAt(config(SEED_SHA1, 'SHA1'), time * 1000)).code).toBe(sha1);
    expect((await totpAt(config(SEED_SHA256, 'SHA256'), time * 1000)).code).toBe(sha256);
    expect((await totpAt(config(SEED_SHA512, 'SHA512'), time * 1000)).code).toBe(sha512);
  });

  it('reports the next code and the seconds left in the period', async () => {
    const state = await totpAt(config(SEED_SHA1, 'SHA1'), 59_000);
    expect(state.secondsLeft).toBe(1);
    expect(state.counter).toBe(1);
    expect(state.next).toBe((await totpAt(config(SEED_SHA1, 'SHA1'), 60_000)).code);
    expect((await totpAt(config(SEED_SHA1, 'SHA1'), 60_000)).secondsLeft).toBe(30);
    expect((await totpAt(config(SEED_SHA1, 'SHA1'), 0)).secondsLeft).toBe(30);
  });
});

describe('parseOtpauth', () => {
  it('reads a full link', () => {
    expect(
      parseOtpauth(
        'otpauth://totp/ACME%20Co:jane%40example.com?secret=JBSWY3DPEHPK3PXP&issuer=ACME%20Co&algorithm=SHA256&digits=8&period=60',
      ),
    ).toEqual({
      secret: 'JBSWY3DPEHPK3PXP',
      issuer: 'ACME Co',
      account: 'jane@example.com',
      algorithm: 'SHA256',
      digits: 8,
      period: 60,
    });
  });

  it('applies the defaults and takes the issuer from the label', () => {
    expect(parseOtpauth('otpauth://totp/Example:alice?secret=JBSWY3DPEHPK3PXP')).toMatchObject({
      issuer: 'Example',
      account: 'alice',
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
    });
  });

  it('explains every unusable link', () => {
    expect(() => parseOtpauth('https://example.com')).toThrow(s.badLink);
    expect(() => parseOtpauth('otpauth://hotp/x?secret=AAAA&counter=1')).toThrow(s.hotpLink);
    expect(() => parseOtpauth('otpauth://totp/x?issuer=y')).toThrow(s.linkNoSecret);
    expect(() => parseOtpauth('otpauth://totp/x?secret=A&algorithm=MD5')).toThrow(
      s.badAlgorithm('MD5'),
    );
    expect(() => parseOtpauth('otpauth://totp/x?secret=A&digits=9')).toThrow(s.badDigits('9'));
    expect(() => parseOtpauth('otpauth://totp/x?secret=A&period=0')).toThrow(s.badPeriod('0'));
    expect(() => parseOtpauth('otpauth://totp/x?secret=A&period=1.5')).toThrow(s.badPeriod('1.5'));
  });

  it('does not break on a malformed percent escape', () => {
    expect(parseOtpauth('otpauth://totp/100%?secret=JBSWY3DPEHPK3PXP').account).toBe('100%');
  });
});

describe('resolveConfig', () => {
  it('returns null for an empty or blank secret', () => {
    expect(resolveConfig(BASE)).toBeNull();
    expect(resolveConfig({ ...BASE, secret: '   ' })).toBeNull();
  });

  it('uses the fields for a bare secret', () => {
    const result = resolveConfig({
      ...BASE,
      secret: 'jbsw y3dp ehpk 3pxp',
      issuer: ' Example ',
      account: 'alice',
      algorithm: 'SHA512',
      digits: '8',
      period: 45,
    });
    expect(result).toMatchObject({
      secretText: 'JBSWY3DPEHPK3PXP',
      issuer: 'Example',
      account: 'alice',
      algorithm: 'SHA512',
      digits: 8,
      period: 45,
      fromLink: false,
    });
  });

  it('takes a link’s settings over the fields', () => {
    const result = resolveConfig({
      ...BASE,
      secret: 'otpauth://totp/Ex:bob?secret=JBSWY3DPEHPK3PXP&digits=7',
      algorithm: 'SHA512',
    });
    expect(result).toMatchObject({ algorithm: 'SHA1', digits: 7, account: 'bob', fromLink: true });
  });

  it('refuses a secret that is too short', () => {
    expect(() => resolveConfig({ ...BASE, secret: 'JBSWY3DP' })).toThrow(ToolError);
    expect(() => resolveConfig({ ...BASE, secret: 'JBSWY3DP' })).toThrow(s.secretTooShort);
  });
});

describe('buildOtpauth', () => {
  it('writes the defaults minimally and round-trips through the parser', () => {
    const result = resolveConfig({
      ...BASE,
      secret: 'JBSWY3DPEHPK3PXP',
      issuer: 'ACME Co',
      account: 'jane@example.com',
    });
    if (!result) throw new Error('expected a config');
    const link = buildOtpauth(result);
    expect(link).toBe(
      'otpauth://totp/ACME%20Co%3Ajane%40example.com?secret=JBSWY3DPEHPK3PXP&issuer=ACME%20Co',
    );
    expect(parseOtpauth(link)).toMatchObject({ issuer: 'ACME Co', account: 'jane@example.com' });
  });

  it('includes non-default settings and Unicode names', () => {
    const result = resolveConfig({
      ...BASE,
      secret: 'JBSWY3DPEHPK3PXP',
      issuer: 'Café ☕',
      account: 'zoë',
      algorithm: 'SHA256',
      digits: '8',
      period: 60,
    });
    if (!result) throw new Error('expected a config');
    const parsed = parseOtpauth(buildOtpauth(result));
    expect(parsed).toEqual({
      secret: 'JBSWY3DPEHPK3PXP',
      issuer: 'Café ☕',
      account: 'zoë',
      algorithm: 'SHA256',
      digits: 8,
      period: 60,
    });
  });
});

describe('randomSecret', () => {
  it('encodes 20 random bytes as 32 Base32 characters', () => {
    expect(randomSecret((b) => b.fill(0))).toBe('A'.repeat(32));
    const secret = randomSecret();
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(randomSecret()).not.toBe(secret);
  });
});

describe('groupCode and qrMatrix', () => {
  it('groups codes as authenticator apps show them', () => {
    expect(groupCode('123456')).toBe('123 456');
    expect(groupCode('1234567')).toBe('123 4567');
    expect(groupCode('12345678')).toBe('1234 5678');
  });

  it('builds a square QR matrix and refuses text too long for a QR code', () => {
    const matrix = qrMatrix('otpauth://totp/x?secret=JBSWY3DPEHPK3PXP');
    expect(matrix.size).toBeGreaterThanOrEqual(21);
    expect(matrix.dark(0, 0)).toBe(true);
    expect(() => qrMatrix('x'.repeat(5000))).toThrow(s.qrTooLong);
  });
});
