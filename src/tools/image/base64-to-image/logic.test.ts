import { describe, expect, it } from 'vitest';
import { decodeImageText, describeDecoded, fileName, formatOfType, unwrap } from './logic';
import { s } from './strings';

/** The start of a PNG: signature and an IHDR for the given size. Enough to be recognised. */
function pngHeader(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(33);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width);
  view.setUint32(20, height);
  bytes.set([8, 6, 0, 0, 0], 24);
  return bytes;
}

function gifHeader(width: number, height: number): Uint8Array {
  return new Uint8Array([
    ...new TextEncoder().encode('GIF89a'),
    width & 0xff,
    width >> 8,
    height & 0xff,
    height >> 8,
    0,
    0,
    0,
    0x3b,
  ]);
}

const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64');
const message = (run: () => unknown) => {
  try {
    run();
  } catch (error) {
    return (error as Error).message;
  }
  return null;
};

describe('unwrap', () => {
  it('passes bare Base64 through', () => {
    expect(unwrap('  aGVsbG8=\n')).toEqual({ payload: 'aGVsbG8=', declared: null });
  });

  it('takes a data URI apart, with any parameters', () => {
    expect(unwrap('data:image/PNG;charset=utf-8;base64,AAAA')).toEqual({
      payload: 'AAAA',
      declared: 'image/png',
    });
  });

  it('accepts a data URI inside CSS url() and quotes', () => {
    expect(unwrap('url("data:image/gif;base64,R0lG")')).toEqual({
      payload: 'R0lG',
      declared: 'image/gif',
    });
    expect(unwrap("'data:image/gif;base64,R0lG'").declared).toBe('image/gif');
  });

  it('reads a percent-encoded data URI as text', () => {
    const { payload } = unwrap('data:image/svg+xml,%3Csvg%20xmlns%3D%22x%22%2F%3E');
    expect(new TextDecoder().decode(payload as Uint8Array)).toBe('<svg xmlns="x"/>');
  });

  it('refuses a data URI with no comma, or a broken escape', () => {
    expect(message(() => unwrap('data:image/png;base64'))).toBe(s.badDataUri);
    expect(message(() => unwrap('data:image/svg+xml,%E0%A4%A'))).toBe(s.badPercent);
  });
});

describe('decodeImageText', () => {
  it('returns nothing for empty or blank input', () => {
    expect(decodeImageText('')).toBeNull();
    expect(decodeImageText(' \n\t ')).toBeNull();
  });

  it('recognises a PNG and reads its size from the header', () => {
    const decoded = decodeImageText(b64(pngHeader(640, 480)));
    expect(decoded).toMatchObject({
      format: 'png',
      mime: 'image/png',
      extension: 'png',
      width: 640,
      height: 480,
      declared: null,
      mismatch: false,
    });
    expect(decoded?.bytes).toEqual(pngHeader(640, 480));
  });

  it('copes with the URL-safe alphabet, missing padding, line breaks and spaces', () => {
    // 0xfb 0xff in the payload give "+" and "/" in standard Base64.
    const bytes = new Uint8Array([...gifHeader(3, 2), 0xfb, 0xff, 0xfe]);
    const standard = b64(bytes);
    expect(standard).toMatch(/[+/]/);
    const urlSafe = standard.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const wrapped = urlSafe.replace(/(.{4})/g, '$1\n  ');
    for (const text of [standard, urlSafe, wrapped, `data:image/gif;base64,${wrapped}`]) {
      const decoded = decodeImageText(text);
      expect(decoded?.format).toBe('gif');
      expect(decoded?.bytes).toEqual(bytes);
    }
  });

  it('trusts the bytes over the declared type, and says when they disagree', () => {
    const decoded = decodeImageText(`data:image/jpeg;base64,${b64(pngHeader(1, 1))}`);
    expect(decoded?.format).toBe('png');
    expect(decoded?.mismatch).toBe(true);
    const notes = describeDecoded(decoded!).sections.filter((section) => section.kind === 'note');
    expect(notes[0]).toEqual({
      kind: 'note',
      tone: 'warn',
      text: 'The data URI says image/jpeg, but the bytes are PNG. The file is saved as what the bytes are.',
    });
  });

  it('accepts other names for a format without a warning', () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0]);
    expect(decodeImageText(`data:image/jpg;base64,${b64(jpeg)}`)?.mismatch).toBe(false);
    expect(formatOfType('image/vnd.microsoft.icon')).toBe('ico');
    expect(formatOfType('image/x-icon')).toBe('ico');
    expect(formatOfType('text/plain')).toBeNull();
    // A declared type that is not an image at all is a mismatch too.
    expect(decodeImageText(`data:text/plain;base64,${b64(jpeg)}`)?.mismatch).toBe(true);
  });

  it('recognises every listed format by its bytes', () => {
    const cases: [Uint8Array, string, string][] = [
      [new Uint8Array([0xff, 0xd8, 0xff, 0xdb, 0, 0]), 'jpeg', 'jpg'],
      [
        new Uint8Array([0x42, 0x4d, ...new Array(12).fill(0), 40, ...new Array(39).fill(0)]),
        'bmp',
        'bmp',
      ],
      [new Uint8Array([0, 0, 1, 0, 1, 0, 16, 16, 0, 0, 1, 0, 32, 0]), 'ico', 'ico'],
      [new Uint8Array([0x49, 0x49, 0x2a, 0, 8, 0, 0, 0]), 'tiff', 'tiff'],
      [new TextEncoder().encode('RIFF\u0000\u0000\u0000\u0000WEBPVP8 '), 'webp', 'webp'],
      [
        new Uint8Array([0, 0, 0, 0x1c, ...new TextEncoder().encode('ftypavif'), 0, 0, 0, 0]),
        'avif',
        'avif',
      ],
      [new TextEncoder().encode('<?xml version="1.0"?><svg xmlns="x"/>'), 'svg', 'svg'],
    ];
    for (const [bytes, format, extension] of cases) {
      const decoded = decodeImageText(b64(bytes));
      expect(decoded?.format).toBe(format);
      expect(decoded?.extension).toBe(extension);
      expect(fileName(decoded!)).toBe(`image.${extension}`);
    }
  });

  it('decodes a percent-encoded SVG data URI and notes it', () => {
    const decoded = decodeImageText(
      'data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%2F%3E',
    );
    expect(decoded?.format).toBe('svg');
    expect(decoded?.percentEncoded).toBe(true);
    const texts = describeDecoded(decoded!).sections.flatMap((section) =>
      section.kind === 'note' ? [section.text] : [],
    );
    expect(texts).toEqual([s.urlEncoded, s.svgNote]);
  });

  it('reads binary percent escapes as bytes, and literal characters as UTF-8', () => {
    const png = pngHeader(3, 2);
    const escaped = Array.from(png, (byte) => `%${byte.toString(16).padStart(2, '0')}`).join('');
    const decoded = decodeImageText(`data:image/png,${escaped}`);
    expect(decoded?.format).toBe('png');
    expect([decoded?.width, decoded?.height]).toEqual([3, 2]);
    expect(decoded?.bytes).toEqual(png);
    const svg = decodeImageText('data:image/svg+xml,<svg xmlns="x"><title>été</title></svg>');
    expect(new TextDecoder().decode(svg?.bytes)).toBe('<svg xmlns="x"><title>été</title></svg>');
  });

  it('accepts Base64 whose + / and = arrive percent-escaped in a data URI', () => {
    // 32 bytes end in "==" padding, which a URL writes as %3D%3D.
    const png = pngHeader(1, 1).slice(0, 32);
    const escaped = encodeURIComponent(b64(png));
    expect(escaped).toMatch(/%2[BF]|%3D/);
    expect(decodeImageText(`data:image/png;base64,${escaped}`)?.bytes).toEqual(png);
  });

  it('calls markup an SVG only when its first element is <svg>', () => {
    const svgText = (text: string) => decodeImageText(b64(new TextEncoder().encode(text)));
    expect(
      svgText(
        '﻿<?xml version="1.0"?>\n<!-- made by hand -->\n' +
          '<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "svg11.dtd" [<!ENTITY a "b">]>\n' +
          '<svg xmlns="http://www.w3.org/2000/svg"/>',
      )?.format,
    ).toBe('svg');
    expect(
      svgText(`<!--${'x'.repeat(3000)}--><svg xmlns="http://www.w3.org/2000/svg"/>`)?.format,
    ).toBe('svg');
    for (const markup of [
      '<!DOCTYPE html><html><body><svg width="1" height="1"></svg></body></html>',
      '<?xml version="1.0"?><root><svg/></root>',
      '<div><svg></svg></div>',
    ]) {
      expect(message(() => svgText(markup))).toMatch(/not an image in any format this tool knows/);
    }
  });

  it('decodes the sample', () => {
    const decoded = decodeImageText(s.sample);
    expect(decoded?.format).toBe('svg');
    expect(decoded?.mismatch).toBe(false);
    expect(new TextDecoder().decode(decoded?.bytes)).toMatch(/^<svg /);
  });

  it('refuses text that is not Base64', () => {
    expect(message(() => decodeImageText('Grüße! 👋'))).toBe('That is not valid Base64.');
    expect(message(() => decodeImageText('abcde'))).toBe('That is not valid Base64.');
    expect(message(() => decodeImageText('ab=cd'))).toBe('That is not valid Base64.');
  });

  it('refuses Base64 that is not an image, quoting the text it holds', () => {
    let thrown: unknown;
    try {
      decodeImageText(
        b64(new TextEncoder().encode('Hello, world. Not a picture at all, sorry about that.')),
      );
    } catch (error) {
      thrown = error;
    }
    expect((thrown as Error).message).toBe(
      'This decodes to 53 bytes that are not an image in any format this tool knows.',
    );
    expect((thrown as { detail?: string }).detail).toBe(
      'The bytes are text that begins “Hello, world. Not a picture at all, sorr…”.',
    );
  });

  it('refuses binary that is not an image, naming the formats it knows', () => {
    let thrown: unknown;
    try {
      decodeImageText(b64(new Uint8Array([0x50, 0x4b, 3, 4, 0, 0, 0, 1, 2])));
    } catch (error) {
      thrown = error;
    }
    expect((thrown as { detail?: string }).detail).toBe(s.notImageBinary);
  });

  it('refuses a data URI with nothing after the comma', () => {
    expect(message(() => decodeImageText('data:image/png;base64,'))).toBe(s.empty);
  });

  it('handles a large image quickly', () => {
    const bytes = new Uint8Array(6 * 1024 * 1024);
    bytes.set(pngHeader(4000, 3000));
    const started = performance.now();
    const decoded = decodeImageText(b64(bytes));
    expect(decoded?.bytes.length).toBe(bytes.length);
    expect(decoded?.width).toBe(4000);
    expect(performance.now() - started).toBeLessThan(3000);
  });
});

describe('describeDecoded', () => {
  it('lists format, size and dimensions, falling back to what the browser drew', () => {
    const decoded = decodeImageText(s.sample)!;
    const rows = (readout: ReturnType<typeof describeDecoded>) =>
      readout.sections.flatMap((section) => (section.kind === 'rows' ? section.rows : []));
    expect(rows(describeDecoded(decoded)).find((row) => row.label === s.dimensions)?.value).toBe(
      s.unknownSize,
    );
    expect(
      rows(describeDecoded(decoded, { width: 0, height: 0 })).find(
        (row) => row.label === s.dimensions,
      )?.value,
    ).toBe(s.noIntrinsicSize);
    expect(
      rows(describeDecoded(decoded, 'failed')).find((row) => row.label === s.dimensions)?.value,
    ).toBe(s.notDrawn);
    const shown = rows(describeDecoded(decoded, { width: 120, height: 80 }));
    expect(shown.map((row) => [row.label, row.value])).toEqual([
      ['Format', 'SVG'],
      ['Dimensions', '120 × 80 px'],
      ['File size', '236 B (236 bytes)'],
      ['Declared type', 'image/svg+xml'],
    ]);
  });

  it('says whether a GIF is animated', () => {
    const decoded = decodeImageText(b64(gifHeader(2, 2)))!;
    const rows = describeDecoded(decoded).sections.flatMap((section) =>
      section.kind === 'rows' ? section.rows : [],
    );
    expect(rows.find((row) => row.label === s.frames)?.value).toBe(s.still);
  });
});
