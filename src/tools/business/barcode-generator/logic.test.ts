import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  barcodeToSvg,
  encodeBarcode,
  gs1CheckDigit,
  layoutBarcode,
  luminance,
  MAX_TEXT_LENGTH,
  normaliseValue,
  scanWarnings,
} from './logic';

const allBits = (format: Parameters<typeof encodeBarcode>[0], value: string) =>
  encodeBarcode(format, value)
    .segments.map((segment) => segment.bits)
    .join('');

const trimSpaces = (bits: string) => bits.replace(/^0+|0+$/g, '');

const layoutOptions = { moduleWidth: 2, barHeight: 100, margin: 10, showText: true, fontSize: 20 };

describe('gs1CheckDigit', () => {
  it('matches published numbers', () => {
    expect(gs1CheckDigit('590123412345')).toBe(7); // EAN-13 5901234123457
    expect(gs1CheckDigit('400638133393')).toBe(1); // EAN-13 4006381333931
    expect(gs1CheckDigit('03600029145')).toBe(2); // UPC-A 036000291452
    expect(gs1CheckDigit('9638507')).toBe(4); // EAN-8 96385074
    expect(gs1CheckDigit('000000000000')).toBe(0);
  });
});

describe('normaliseValue', () => {
  it('appends or verifies the check digit', () => {
    expect(normaliseValue('ean13', '590123412345')).toBe('5901234123457');
    expect(normaliseValue('ean13', ' 5901234123457 ')).toBe('5901234123457');
    expect(normaliseValue('upca', '03600029145')).toBe('036000291452');
    expect(normaliseValue('ean8', '96385074')).toBe('96385074');
  });

  it('upper-cases Code 39 and keeps Code 128 as typed', () => {
    expect(normaliseValue('code39', 'ab-12')).toBe('AB-12');
    expect(normaliseValue('code128', 'Order #42 <a&b>')).toBe('Order #42 <a&b>');
  });

  it.each<[Parameters<typeof normaliseValue>[0], string, string]>([
    ['code128', '   ', 'Enter the text or number the barcode should hold.'],
    ['ean13', '59012341234A', 'EAN-13 holds digits only.'],
    ['ean13', '５９０１２３４１２３４５', 'EAN-13 holds digits only.'],
    ['ean13', '59012341', 'EAN-13 needs 12 digits, or 13 with the check digit.'],
    ['upca', '0360002914', 'UPC-A needs 11 digits, or 12 with the check digit.'],
    ['ean8', '123456789', 'EAN-8 needs 7 digits, or 8 with the check digit.'],
    [
      'ean13',
      '5901234123458',
      'The last digit of this EAN-13 number should be 7, not 8. Check the number, or leave the last digit off and it will be worked out.',
    ],
    [
      'code39',
      'straße',
      'Code 39 cannot hold “ß”. It takes capital letters, digits, spaces and - . $ / + %.',
    ],
    [
      'code39',
      'A*B',
      'Code 39 cannot hold “*”. It takes capital letters, digits, spaces and - . $ / + %.',
    ],
    [
      'code128',
      'café 😀😀',
      'Code 128 cannot hold “é” “😀”. It takes the printable characters of plain ASCII: English letters, digits, spaces and common punctuation.',
    ],
    ['code128', 'a\tb', expect.stringContaining('Code 128 cannot hold') as unknown as string],
    [
      'code128',
      'x'.repeat(MAX_TEXT_LENGTH + 1),
      'That is too long for one barcode. Keep it to 80 characters.',
    ],
    [
      'code128',
      'x'.repeat(5_000_000),
      'That is too long for one barcode. Keep it to 80 characters.',
    ],
  ])('%s rejects %j', (format, value, message) => {
    let thrown: unknown;
    try {
      normaliseValue(format, value);
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(ToolError);
    expect((thrown as ToolError).message).toEqual(message);
  });

  it('accepts exactly the maximum length', () => {
    expect(normaliseValue('code128', 'x'.repeat(MAX_TEXT_LENGTH))).toHaveLength(MAX_TEXT_LENGTH);
  });
});

describe('encodeBarcode', () => {
  it('encodes Code 128 with start B, a check symbol and the stop pattern', () => {
    const encoded = encodeBarcode('code128', 'Hi');
    // Start, two characters and the check symbol at 11 modules each, then the 13-module stop.
    expect(encoded.modules).toBe(11 * 4 + 13);
    const bits = allBits('code128', 'Hi');
    expect(bits.startsWith('11010010000')).toBe(true);
    expect(bits.endsWith('1100011101011')).toBe(true);
  });

  it('packs digit runs two to a symbol in Code 128', () => {
    // Start C, four digit pairs, check symbol, stop.
    expect(encodeBarcode('code128', '12345678').modules).toBe(11 * 6 + 13);
  });

  it('gives Code 39 sixteen modules per character including start and stop', () => {
    expect(encodeBarcode('code39', 'AB-12').modules).toBe(7 * 16);
  });

  it('encodes EAN-13 with guards and the parity of its first digit', () => {
    const encoded = encodeBarcode('ean13', '590123412345');
    expect(encoded.value).toBe('5901234123457');
    const bars = trimSpaces(allBits('ean13', '590123412345'));
    expect(bars).toHaveLength(95);
    expect(bars.slice(0, 3)).toBe('101');
    // First digit 5 sets parity L G G L L G; the first left digit 9 in L code is 0001011.
    expect(bars.slice(3, 10)).toBe('0001011');
    expect(bars.slice(45, 50)).toBe('01010');
    // The first right digit 1 in R code is 1100110.
    expect(bars.slice(50, 57)).toBe('1100110');
    expect(bars.slice(92)).toBe('101');
    expect(encoded.segments.filter((segment) => segment.guard)).toHaveLength(3);
    expect(encoded.segments.map((segment) => segment.text).join('')).toBe('5901234123457');
  });

  it('draws UPC-A exactly as EAN-13 with a leading zero', () => {
    expect(trimSpaces(allBits('upca', '03600029145'))).toBe(
      trimSpaces(allBits('ean13', '0036000291452')),
    );
  });

  it('encodes EAN-8 in 67 modules', () => {
    const bars = trimSpaces(allBits('ean8', '9638507'));
    expect(bars).toHaveLength(67);
    expect(encodeBarcode('ean8', '9638507').value).toBe('96385074');
  });
});

describe('layoutBarcode', () => {
  it('sizes the image from the modules, quiet zone and text', () => {
    const encoded = encodeBarcode('code128', 'Hi');
    const layout = layoutBarcode(encoded, layoutOptions);
    expect(layout.width).toBe((57 + 20) * 2);
    expect(layout.height).toBe(20 + 100 + 4 + 20 + 20);
    expect(layout.labels).toEqual([
      { x: 20 + 57, y: 20 + 100 + 4 + 20, text: 'Hi', anchor: 'middle' },
    ]);
    const darkModules = encoded.segments
      .map((segment) => segment.bits)
      .join('')
      .split('')
      .filter((bit) => bit === '1').length;
    expect(layout.bars.reduce((sum, bar) => sum + bar.width, 0)).toBe(darkModules * 2);
    for (const bar of layout.bars) {
      expect(bar.x).toBeGreaterThanOrEqual(20);
      expect(bar.x + bar.width).toBeLessThanOrEqual(layout.width - 20);
    }
  });

  it('drops the text and the long guards when text is hidden', () => {
    const encoded = encodeBarcode('ean13', '590123412345');
    const withText = layoutBarcode(encoded, layoutOptions);
    expect(Math.max(...withText.bars.map((bar) => bar.height))).toBe(110);
    const plain = layoutBarcode(encoded, { ...layoutOptions, showText: false, margin: 0 });
    expect(plain.labels).toEqual([]);
    expect(plain.height).toBe(100);
    expect(new Set(plain.bars.map((bar) => bar.height))).toEqual(new Set([100]));
  });

  it('places the outside digits of EAN-13 at the edges', () => {
    const layout = layoutBarcode(encodeBarcode('ean13', '590123412345'), layoutOptions);
    expect(layout.labels[0]).toMatchObject({ text: '5', anchor: 'start', x: 20 });
  });

  it('clamps sizes to the field ranges', () => {
    const layout = layoutBarcode(encodeBarcode('code39', 'A'), {
      moduleWidth: 100,
      barHeight: Number.NaN,
      margin: -5,
      showText: false,
      fontSize: 1,
    });
    expect(layout.width).toBe(3 * 16 * 6);
    expect(layout.height).toBe(20);
  });
});

describe('barcodeToSvg', () => {
  it('writes one rectangle per bar and escapes the text', () => {
    const layout = layoutBarcode(encodeBarcode('code128', 'a<b>&"c'), layoutOptions);
    const svg = barcodeToSvg(layout, { dark: '#112233', light: '#ffffff' });
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
    expect(svg.match(/<rect x=/g)).toHaveLength(layout.bars.length);
    expect(svg).toContain('>a&lt;b&gt;&amp;&quot;c</text>');
    expect(svg).not.toContain('<b>');
    expect(svg).toContain(`width="${layout.width}" height="${layout.height}"`);
  });

  it('leaves out the text group when there is no text', () => {
    const layout = layoutBarcode(encodeBarcode('code128', 'x'), {
      ...layoutOptions,
      showText: false,
    });
    expect(barcodeToSvg(layout, { dark: '#000000', light: '#ffffff' })).not.toContain('<text');
  });
});

describe('scanWarnings', () => {
  const fine = { dark: '#000000', light: '#ffffff', margin: 10, moduleWidth: 2 };

  it('is quiet for a standard barcode', () => {
    expect(scanWarnings(fine)).toEqual([]);
  });

  it('warns about contrast, inversion, a narrow quiet zone and thin bars', () => {
    expect(scanWarnings({ ...fine, dark: '#eeeeee' })).toEqual([
      'The two colors are too similar. Many scanners will not read this barcode.',
    ]);
    expect(scanWarnings({ ...fine, dark: '#ffffff', light: '#000000' })[0]).toContain('lighter');
    expect(scanWarnings({ ...fine, margin: 4, moduleWidth: 1 })).toHaveLength(2);
  });
});

describe('luminance', () => {
  it('matches the WCAG definition', () => {
    expect(luminance('#ffffff')).toBe(1);
    expect(luminance('#000000')).toBe(0);
    expect(luminance('#808080')).toBeCloseTo(0.2158605, 6);
    expect(luminance('#FF0000')).toBeCloseTo(0.2126, 6);
    expect(luminance('red')).toBeNull();
    expect(luminance('#fff')).toBeNull();
  });
});
