import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { bytesToHex, convertBase64 } from './logic';

/*
 * The codec itself is tested where it lives, in src/engines/base64. These
 * tests cover what the tool adds: the two directions, the URL-safe option and
 * the hexadecimal view of bytes that are not text.
 */

const encode = { mode: 'encode', urlSafe: false } as const;
const decode = { mode: 'decode', urlSafe: false } as const;

describe('encoding', () => {
  it('encodes Unicode through UTF-8', () => {
    expect(convertBase64('héllo wörld 👋', encode)).toEqual({
      output: 'aMOpbGxvIHfDtnJsZCDwn5GL',
    });
    expect(convertBase64('日本語', encode).output).toBe('5pel5pys6Kqe');
  });

  it('uses the URL-safe alphabet without padding when asked', () => {
    // "subjects?" ends in the byte 0x3f, which the standard alphabet writes as "/".
    expect(convertBase64('subjects?', encode).output).toBe('c3ViamVjdHM/');
    expect(convertBase64('subjects?', { mode: 'encode', urlSafe: true }).output).toBe(
      'c3ViamVjdHM_',
    );
    expect(convertBase64('f', encode).output).toBe('Zg==');
    expect(convertBase64('f', { mode: 'encode', urlSafe: true }).output).toBe('Zg');
  });

  it('encodes nothing to nothing', () => {
    expect(convertBase64('', encode).output).toBe('');
  });
});

describe('decoding', () => {
  it('round-trips Unicode in both alphabets', () => {
    const text = 'Привет, мир! 🚀 ñ';
    for (const urlSafe of [false, true]) {
      const encoded = convertBase64(text, { mode: 'encode', urlSafe }).output;
      expect(convertBase64(encoded, decode).output).toBe(text);
    }
  });

  it('ignores whitespace and tolerates missing padding', () => {
    expect(convertBase64('Zm9v\nYmFy\r\n', decode).output).toBe('foobar');
    expect(convertBase64('  Zm9vYg  ', decode).output).toBe('foob');
    expect(convertBase64('Zg', decode).output).toBe('f');
  });

  it('ignores the URL-safe option, which only applies to encoding', () => {
    expect(convertBase64('Zm9v', { mode: 'decode', urlSafe: true }).output).toBe('foo');
  });

  it('decodes an empty string to an empty string, with no note', () => {
    expect(convertBase64('', decode)).toEqual({ output: '' });
  });

  it('keeps a leading byte order mark, and says that it is there', () => {
    // EF BB BF 68 69: a UTF-8 byte order mark followed by "hi".
    const result = convertBase64('77u/aGk=', decode);
    expect(result.output).toBe('\uFEFFhi');
    expect(result.note).toBe(
      'The decoded text starts with a byte order mark (U+FEFF). It is invisible, and it is kept so that no bytes are lost.',
    );
    expect(convertBase64(result.output, encode).output).toBe('77u/aGk=');
    expect(convertBase64('77u/', decode).output).toBe('\uFEFF');
  });

  it('has nothing to say about ordinary text', () => {
    expect(convertBase64('Zm9v', decode)).toEqual({ output: 'foo' });
    // U+FEFF anywhere but the start is an ordinary character, a zero-width no-break space.
    expect(convertBase64(convertBase64('a\uFEFFb', encode).output, decode)).toEqual({
      output: 'a\uFEFFb',
    });
  });

  it('shows binary data as hexadecimal and says why', () => {
    expect(convertBase64('/+A=', decode)).toEqual({
      output: 'ff e0',
      note: 'This decodes to 2 bytes of binary data rather than text, so it is shown as hexadecimal.',
    });
  });

  it('passes the engine’s error on, naming the culprit', () => {
    expect(() => convertBase64('Zm9v!', decode)).toThrow(
      expect.objectContaining({
        name: 'ToolError',
        message: 'That is not valid Base64.',
        detail: 'The character "!" is not part of the Base64 alphabet.',
      }),
    );
    expect(() => convertBase64('Zm9vY', decode)).toThrow(ToolError);
    expect(() => convertBase64('Zm=9v', decode)).toThrow(ToolError);
  });
});

describe('bytesToHex', () => {
  it('writes two lowercase digits per byte', () => {
    expect(bytesToHex(new Uint8Array([0, 15, 255]))).toBe('00 0f ff');
    expect(bytesToHex(new Uint8Array([0, 15, 255]), '')).toBe('000fff');
    expect(bytesToHex(new Uint8Array(0))).toBe('');
  });
});
