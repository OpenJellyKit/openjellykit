import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { base64ToBytes, bytesToBase64, decodeText, encodeText } from './index';

describe('encoding', () => {
  it('matches the RFC 4648 test vectors', () => {
    const vectors: [string, string][] = [
      ['', ''],
      ['f', 'Zg=='],
      ['fo', 'Zm8='],
      ['foo', 'Zm9v'],
      ['foob', 'Zm9vYg=='],
      ['fooba', 'Zm9vYmE='],
      ['foobar', 'Zm9vYmFy'],
    ];
    for (const [plain, encoded] of vectors) expect(encodeText(plain)).toBe(encoded);
  });

  it('agrees with a second implementation on arbitrary bytes', () => {
    const bytes = new Uint8Array(1021).map((_, index) => (index * 197 + 13) % 256);
    expect(bytesToBase64(bytes)).toBe(Buffer.from(bytes).toString('base64'));
    expect(bytesToBase64(bytes, true)).toBe(Buffer.from(bytes).toString('base64url'));
  });

  it('encodes Unicode through UTF-8', () => {
    expect(encodeText('héllo wörld 👋')).toBe('aMOpbGxvIHfDtnJsZCDwn5GL');
    expect(encodeText('日本語')).toBe('5pel5pys6Kqe');
  });

  it('produces the URL-safe alphabet without padding', () => {
    const bytes = new Uint8Array([0xfb, 0xff, 0xfe, 0x3e]);
    expect(bytesToBase64(bytes)).toBe('+//+Pg==');
    expect(bytesToBase64(bytes, true)).toBe('-__-Pg');
  });

  it('handles inputs larger than one chunk', () => {
    const bytes = new Uint8Array(100_000).map((_, index) => index % 251);
    expect(base64ToBytes(bytesToBase64(bytes))).toEqual(bytes);
  });
});

describe('decoding', () => {
  it('reads both alphabets, with or without padding', () => {
    const bytes = new Uint8Array([0xfb, 0xff, 0xfe, 0x3e]);
    expect(base64ToBytes('+//+Pg==')).toEqual(bytes);
    expect(base64ToBytes('-__-Pg')).toEqual(bytes);
    expect(base64ToBytes('-__-Pg==')).toEqual(bytes);
  });

  it('ignores whitespace', () => {
    expect(decodeText('Zm9v\nYmFy\r\n').text).toBe('foobar');
    expect(decodeText('  Zm9vYg  ').text).toBe('foob');
  });

  it('decodes nothing to nothing', () => {
    expect(base64ToBytes('')).toEqual(new Uint8Array(0));
    expect(decodeText('').text).toBe('');
  });

  it('round-trips Unicode in both alphabets', () => {
    const text = 'Привет, мир! 🚀 ñ';
    expect(decodeText(encodeText(text)).text).toBe(text);
    expect(decodeText(encodeText(text, true)).text).toBe(text);
  });

  it('keeps a leading byte order mark, so the text encodes back to its input', () => {
    // EF BB BF 41: a UTF-8 byte order mark followed by "A".
    const encoded = btoa('\xEF\xBB\xBFA');
    expect(decodeText(encoded).text).toBe('\uFEFFA');
    expect(encodeText('\uFEFFA')).toBe(encoded);
  });

  it('reports bytes that are not text instead of guessing', () => {
    const result = decodeText('/+A=');
    expect(result.text).toBeNull();
    expect([...result.bytes]).toEqual([0xff, 0xe0]);
  });

  it('rejects characters outside the alphabet, naming the culprit', () => {
    expect(() => base64ToBytes('Zm9v!')).toThrow(
      expect.objectContaining({
        name: 'ToolError',
        message: 'That is not valid Base64.',
        detail: 'The character "!" is not part of the Base64 alphabet.',
      }),
    );
  });

  it('rejects padding in the middle', () => {
    expect(() => base64ToBytes('Zm=9v')).toThrow(
      expect.objectContaining({ detail: 'Padding ("=") may only appear at the very end.' }),
    );
  });

  it('rejects a length no encoder can produce', () => {
    expect(() => base64ToBytes('Zm9vY')).toThrow(ToolError);
    expect(() => base64ToBytes('Zm9vY')).toThrow(
      expect.objectContaining({
        detail: 'The length is off by one character, so part of the data is missing.',
      }),
    );
  });
});
