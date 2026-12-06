import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  BASE58_ALPHABET,
  BASE62_ALPHABETS,
  MAX_RADIX_BYTES,
  convert,
  decodeAscii85,
  decodeRadix,
  decodeZ85,
  encodeAscii85,
  encodeRadix,
  encodeZ85,
  type Options,
} from './logic';

const base: Options = {
  mode: 'encode',
  encoding: 'base58',
  base62Order: 'upperFirst',
  delimiters: false,
  bytesAs: 'text',
};

const hex = (text: string) =>
  Uint8Array.from((text.match(/../g) ?? []).map((pair) => Number.parseInt(pair, 16)));
const ascii = (text: string) => new TextEncoder().encode(text);

function failure(run: () => unknown): ToolError {
  try {
    run();
  } catch (error) {
    if (error instanceof ToolError) return error;
    throw error;
  }
  throw new Error('expected a ToolError');
}

/** An independent reference: BigInt arithmetic, digit by digit. */
function bigIntEncode(bytes: Uint8Array, alphabet: string): string {
  let zeros = 0;
  while (zeros < bytes.length && bytes[zeros] === 0) zeros += 1;
  let value = 0n;
  for (const byte of bytes) value = value * 256n + BigInt(byte);
  let out = '';
  const radix = BigInt(alphabet.length);
  while (value > 0n) {
    out = alphabet[Number(value % radix)] + out;
    value /= radix;
  }
  return (alphabet[0] ?? '').repeat(zeros) + out;
}

describe('Base58 (Bitcoin test vectors)', () => {
  const vectors: [string, string][] = [
    ['', ''],
    ['61', '2g'],
    ['626262', 'a3gV'],
    ['636363', 'aPEr'],
    ['73696d706c792061206c6f6e6720737472696e67', '2cFupjhnEsSn59qHXstmK2ffpLv2'],
    ['00eb15231dfceb60925886b67d065299925915aeb172c06647', '1NS17iag9jJgTHD1VXjvLCEnZuQ3rJDE9L'],
    ['516b6fcd0f', 'ABnLTmg'],
    ['bf4f89001e670274dd', '3SEo3LWLoPntC'],
    ['572e4794', '3EFU7m'],
    ['ecac89cad93923c02321', 'EJDM8drfXA6uyA'],
    ['10c8511e', 'Rt5zm'],
    ['00000000000000000000', '1111111111'],
  ];
  for (const [input, expected] of vectors) {
    it(`encodes ${input || 'nothing'} and back`, () => {
      expect(encodeRadix(hex(input), BASE58_ALPHABET, 'Base58')).toBe(expected);
      expect(decodeRadix(expected, BASE58_ALPHABET, 'Base58')).toEqual(hex(input));
    });
  }

  it('matches a BigInt reference on random bytes, including long ones', () => {
    let seed = 7;
    const next = () => (seed = (seed * 1103515245 + 12345) % 2147483648) % 256;
    for (const length of [1, 2, 31, 32, 33, 200, 1000]) {
      const bytes = Uint8Array.from({ length }, next);
      bytes[0] = length % 3 === 0 ? 0 : (bytes[0] ?? 1);
      const encoded = encodeRadix(bytes, BASE58_ALPHABET, 'Base58');
      expect(encoded).toBe(bigIntEncode(bytes, BASE58_ALPHABET));
      expect(decodeRadix(encoded, BASE58_ALPHABET, 'Base58')).toEqual(bytes);
    }
  });

  it('rejects characters outside the alphabet, naming the position', () => {
    expect(failure(() => decodeRadix('2g0', BASE58_ALPHABET, 'Base58')).message).toBe(
      '“0” at position 3 is not in the Base58 alphabet.',
    );
    expect(failure(() => decodeRadix('a 😀', BASE58_ALPHABET, 'Base58')).message).toBe(
      '“😀” at position 3 is not in the Base58 alphabet.',
    );
  });

  it('ignores whitespace when decoding', () => {
    expect(decodeRadix(' a3\ngV ', BASE58_ALPHABET, 'Base58')).toEqual(hex('626262'));
  });

  it('refuses input over the size cap in both directions, quickly at the cap', () => {
    const big = new Uint8Array(MAX_RADIX_BYTES + 1).fill(255);
    expect(failure(() => encodeRadix(big, BASE58_ALPHABET, 'Base58')).message).toMatch(
      /^Base58 treats the whole input as one number/,
    );
    expect(
      failure(() => decodeRadix('z'.repeat(30000), BASE58_ALPHABET, 'Base58')).message,
    ).toMatch(/up to 16 KB/);
    const atCap = new Uint8Array(MAX_RADIX_BYTES).fill(201);
    const started = Date.now();
    const encoded = encodeRadix(atCap, BASE58_ALPHABET, 'Base58');
    expect(decodeRadix(encoded, BASE58_ALPHABET, 'Base58')).toEqual(atCap);
    expect(Date.now() - started).toBeLessThan(5000);
  });
});

describe('Base62', () => {
  it('matches a BigInt reference in both alphabet orders', () => {
    const bytes = ascii('Hello World!');
    for (const order of ['upperFirst', 'lowerFirst'] as const) {
      const alphabet = BASE62_ALPHABETS[order];
      const encoded = encodeRadix(bytes, alphabet, 'Base62');
      expect(encoded).toBe(bigIntEncode(bytes, alphabet));
      expect(decodeRadix(encoded, alphabet, 'Base62')).toEqual(bytes);
    }
  });

  it('writes the two orders differently', () => {
    // 61 is the last digit: "z" when capitals come first, "Z" otherwise.
    expect(encodeRadix(Uint8Array.of(61), BASE62_ALPHABETS.upperFirst, 'Base62')).toBe('z');
    expect(encodeRadix(Uint8Array.of(61), BASE62_ALPHABETS.lowerFirst, 'Base62')).toBe('Z');
    expect(encodeRadix(Uint8Array.of(0, 62), BASE62_ALPHABETS.upperFirst, 'Base62')).toBe('010');
  });

  it('rejects punctuation', () => {
    expect(failure(() => decodeRadix('ab-c', BASE62_ALPHABETS.upperFirst, 'Base62')).message).toBe(
      '“-” at position 3 is not in the Base62 alphabet.',
    );
  });
});

describe('Ascii85', () => {
  it('encodes known text', () => {
    expect(encodeAscii85(ascii('Man '))).toBe('9jqo^');
    expect(encodeAscii85(ascii('sure.'))).toBe('F*2M7/c');
    expect(encodeAscii85(ascii('Man is distinguished'))).toBe('9jqo^BlbD-BleB1DJ+*+F(f,q');
    expect(encodeAscii85(new Uint8Array(4))).toBe('z');
    expect(encodeAscii85(new Uint8Array(1))).toBe('!!');
    expect(encodeAscii85(new Uint8Array(5))).toBe('z!!');
    expect(encodeAscii85(new Uint8Array(0), true)).toBe('<~~>');
    expect(encodeAscii85(ascii('Man '), true)).toBe('<~9jqo^~>');
  });

  it('decodes with or without delimiters and whitespace', () => {
    expect(decodeAscii85('9jqo^BlbD-BleB1DJ+*+F(f,q')).toEqual(ascii('Man is distinguished'));
    expect(decodeAscii85('  <~F*2M7\n/c~>  ')).toEqual(ascii('sure.'));
    expect(decodeAscii85('z!!')).toEqual(new Uint8Array(5));
    expect(decodeAscii85('')).toEqual(new Uint8Array(0));
  });

  it('round-trips every partial-group length', () => {
    for (let length = 0; length < 12; length += 1) {
      const bytes = Uint8Array.from({ length }, (_, i) => (i * 97 + 255) % 256);
      expect(decodeAscii85(encodeAscii85(bytes, length % 2 === 0))).toEqual(bytes);
    }
  });

  it('reports each kind of broken input', () => {
    expect(failure(() => decodeAscii85('9jqo~')).message).toBe(
      '“~” at position 5 is not in the Ascii85 alphabet.',
    );
    expect(failure(() => decodeAscii85('  <~9jv')).message).toBe(
      '“v” at position 7 is not in the Ascii85 alphabet.',
    );
    expect(failure(() => decodeAscii85('9jzo^')).message).toBe(
      'In Ascii85, “z” stands for four zero bytes and may not appear inside a group.',
    );
    expect(failure(() => decodeAscii85('uuuuu')).message).toBe(
      'The group “uuuuu” is larger than four bytes can hold, so this is not valid Ascii85.',
    );
    expect(failure(() => decodeAscii85('9jqo^B')).message).toMatch(/single character/);
  });
});

describe('Z85 (ZeroMQ RFC 32)', () => {
  it('encodes and decodes the specification’s example', () => {
    const bytes = hex('864fd26fb559f75b');
    expect(encodeZ85(bytes)).toBe('HelloWorld');
    expect(decodeZ85('HelloWorld')).toEqual(bytes);
    expect(encodeZ85(new Uint8Array(0))).toBe('');
  });

  it('insists on whole blocks', () => {
    expect(failure(() => encodeZ85(new Uint8Array(5))).message).toBe(
      'Z85 encodes whole blocks of 4 bytes, and this input is 5 bytes. Add bytes to make a multiple of 4.',
    );
    expect(failure(() => decodeZ85('Hello W')).message).toBe(
      'Z85 text comes in blocks of 5 characters, and this is 6 characters, so part of it is missing.',
    );
    expect(failure(() => decodeZ85('Hell"')).message).toBe(
      '“"” at position 5 is not in the Z85 alphabet.',
    );
    expect(failure(() => decodeZ85('#####')).message).toMatch(/larger than four bytes/);
  });
});

describe('convert', () => {
  it('encodes UTF-8 text including emoji and decodes it back', () => {
    for (const encoding of ['base58', 'base62', 'ascii85'] as const) {
      const options: Options = { ...base, encoding };
      const text = 'Grüße 😀 Ωμέγα';
      const { output } = convert(text, options);
      expect(convert(output, { ...options, mode: 'decode' }).output).toBe(text);
    }
  });

  it('reads and writes hex bytes', () => {
    expect(convert('00 eb 15', { ...base, bytesAs: 'hex' }).output).toBe(
      encodeRadix(hex('00eb15'), BASE58_ALPHABET, 'Base58'),
    );
    expect(
      convert('HelloWorld', { ...base, encoding: 'z85', mode: 'decode', bytesAs: 'hex' }),
    ).toEqual({ output: '86 4f d2 6f b5 59 f7 5b' });
    expect(failure(() => convert('xyz', { ...base, bytesAs: 'hex' })).message).toMatch(
      /^The input is not hex/,
    );
  });

  it('shows bytes that are not text as hex, with a note', () => {
    const result = convert('HelloWorld', { ...base, encoding: 'z85', mode: 'decode' });
    expect(result.output).toBe('86 4f d2 6f b5 59 f7 5b');
    expect(result.note).toBe(
      'This decodes to 8 bytes that are not UTF-8 text, so they are shown as hex.',
    );
  });

  it('wraps Ascii85 in delimiters only when asked', () => {
    expect(convert('Man ', { ...base, encoding: 'ascii85', delimiters: true }).output).toBe(
      '<~9jqo^~>',
    );
  });

  it('handles empty input', () => {
    expect(convert('', base).output).toBe('');
    expect(convert('', { ...base, mode: 'decode' }).output).toBe('');
  });

  it('keeps a hostile-looking key as plain text', () => {
    const encoded = convert('__proto__', base).output;
    expect(convert(encoded, { ...base, mode: 'decode' }).output).toBe('__proto__');
  });
});
