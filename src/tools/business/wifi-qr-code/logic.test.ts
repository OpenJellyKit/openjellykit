import { describe, expect, it } from 'vitest';
import { decodeQrPixels, matrixToPixels } from '@/engines/qr-matrix';
import {
  CARD,
  cardLayout,
  escapeWifi,
  fitText,
  networkMatrix,
  wifiPayload,
  type Network,
} from './logic';

const home: Network = {
  ssid: 'HomeNet',
  security: 'WPA',
  password: 'correct horse',
  hidden: false,
};

describe('escapeWifi', () => {
  it('escapes each reserved character with a backslash', () => {
    expect(escapeWifi('a;b,c:d"e\\f')).toBe('a\\;b\\,c\\:d\\"e\\\\f');
  });

  it('leaves everything else, Unicode included, as it is', () => {
    expect(escapeWifi('Café 東京 🎉')).toBe('Café 東京 🎉');
    expect(escapeWifi('')).toBe('');
  });
});

describe('wifiPayload', () => {
  it('writes the standard WPA form', () => {
    expect(wifiPayload(home)).toBe('WIFI:T:WPA;S:HomeNet;P:correct horse;;');
  });

  it('adds H:true for a hidden network', () => {
    expect(wifiPayload({ ...home, hidden: true })).toBe(
      'WIFI:T:WPA;S:HomeNet;P:correct horse;H:true;;',
    );
  });

  it('leaves the password out of an open network, even if one was typed', () => {
    expect(wifiPayload({ ...home, security: 'nopass', password: 'ignored' })).toBe(
      'WIFI:T:nopass;S:HomeNet;;',
    );
  });

  it('escapes special characters in the name and the password', () => {
    expect(
      wifiPayload({ ssid: 'Joe;s "Café"', security: 'WPA', password: 'a:b;c,d\\e', hidden: false }),
    ).toBe('WIFI:T:WPA;S:Joe\\;s \\"Café\\";P:a\\:b\\;c\\,d\\\\e;;');
  });

  it('accepts WEP keys of the four valid shapes', () => {
    for (const key of ['abcde', 'abcdefghijklm', '0123456789', 'ABCDEF0123456789abcdef0123']) {
      expect(wifiPayload({ ...home, security: 'WEP', password: key })).toBe(
        `WIFI:T:WEP;S:HomeNet;P:${key};;`,
      );
    }
  });

  it('accepts a 64-digit hexadecimal WPA key and the 8 and 63 character boundaries', () => {
    const hex = 'a1'.repeat(32);
    expect(wifiPayload({ ...home, password: hex })).toContain(`P:${hex};`);
    expect(wifiPayload({ ...home, password: '12345678' })).toContain('P:12345678;');
    expect(wifiPayload({ ...home, password: 'x'.repeat(63) })).toContain('P:');
  });

  it('refuses an empty name and a name over 32 UTF-8 bytes', () => {
    expect(() => wifiPayload({ ...home, ssid: '' })).toThrow('Enter the network name.');
    expect(wifiPayload({ ...home, ssid: 'x'.repeat(32) })).toContain('S:');
    // 11 three-byte characters are 33 bytes though only 11 characters.
    expect(() => wifiPayload({ ...home, ssid: '東'.repeat(11) })).toThrow(
      'A network name is at most 32 bytes; this one is 33.',
    );
  });

  it('refuses WPA passwords that no router would accept', () => {
    expect(() => wifiPayload({ ...home, password: '' })).toThrow(
      'Enter the network password, or choose None for an open network.',
    );
    expect(() => wifiPayload({ ...home, password: '1234567' })).toThrow(
      'A WPA password is 8 to 63 characters (or 64 hexadecimal digits); this one is 7.',
    );
    expect(() => wifiPayload({ ...home, password: 'x'.repeat(64) })).toThrow('this one is 64.');
    expect(() => wifiPayload({ ...home, password: 'pässwörd1' })).toThrow(
      'A WPA password can only use the letters',
    );
  });

  it('refuses WEP keys of the wrong length', () => {
    expect(() => wifiPayload({ ...home, security: 'WEP', password: 'abcdef' })).toThrow(
      'A WEP key is 5 or 13 characters',
    );
    expect(() => wifiPayload({ ...home, security: 'WEP', password: 'ghijklmnop' })).toThrow(
      'A WEP key is 5 or 13 characters',
    );
  });
});

describe('networkMatrix', () => {
  it('encodes a payload a scanner reads back exactly', async () => {
    const network: Network = {
      ssid: 'Café;Guest',
      security: 'WPA',
      password: 'p@ss:word,1"',
      hidden: true,
    };
    const { data, width, height } = matrixToPixels(networkMatrix(network, 'Q'));
    expect(await decodeQrPixels(data, width, height)).toBe(wifiPayload(network));
  });
});

describe('cardLayout', () => {
  it('centres the code and keeps it inside the card', () => {
    const layout = cardLayout(29);
    expect(layout.cell).toBe(24);
    expect(layout.codeSide).toBe(696);
    expect(layout.codeX).toBe(152);
    expect(layout.codeX * 2 + layout.codeSide).toBe(CARD.width);
    expect(layout.textTop).toBeLessThan(CARD.height - 250);
  });

  it('still fits the largest code that a 32-byte name and 63-character password make', () => {
    const matrix = networkMatrix(
      { ssid: '東'.repeat(10), security: 'WPA', password: '~'.repeat(63), hidden: true },
      'H',
    );
    const layout = cardLayout(matrix.size);
    expect(layout.codeSide).toBeLessThanOrEqual(CARD.codeSide);
    expect(layout.cell).toBeGreaterThanOrEqual(1);
  });
});

describe('fitText', () => {
  // A fixed-width font: every character is half its size wide.
  const measure = (text: string, size: number) => [...text].length * size * 0.5;

  it('picks the largest size that fits on one line', () => {
    expect(fitText('abcdefghij', 299, [60, 48, 36], measure)).toEqual({
      size: 48,
      lines: ['abcdefghij'],
    });
  });

  it('breaks long text at the smallest size, never splitting an emoji', () => {
    const result = fitText('ab👨‍👩‍👧cd', 30, [20, 10], measure);
    expect(result.size).toBe(10);
    expect(result.lines.join('')).toBe('ab👨‍👩‍👧cd');
    expect(result.lines.some((line) => line.includes('👨‍👩‍👧'))).toBe(true);
  });

  it('returns one empty line at the largest size for empty text', () => {
    expect(fitText('', 100, [20], measure)).toEqual({ size: 20, lines: [''] });
  });
});
