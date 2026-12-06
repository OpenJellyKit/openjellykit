import { Buffer } from 'node:buffer';
import { describe, expect, it } from 'vitest';
import {
  buildReadout,
  cssRule,
  encodeImage,
  escapeAttribute,
  growthPercent,
  htmlTag,
  LARGE_BYTES,
} from './logic';

/** A PNG signature and IHDR chunk: enough for the format and size to be recognised. */
function pngHeader(width: number, height: number, extra = 0): Uint8Array {
  const bytes = new Uint8Array(33 + extra);
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width);
  view.setUint32(20, height);
  bytes.set([8, 6, 0, 0, 0], 24);
  return bytes;
}

const gif = new Uint8Array([...Buffer.from('GIF89a'), 2, 0, 1, 0, 0, 0, 0, 0x3b]);

describe('encodeImage', () => {
  it('matches an independent Base64 encoder and labels the format from the bytes', () => {
    const bytes = pngHeader(3, 2);
    const encoded = encodeImage(bytes);
    const expected = Buffer.from(bytes).toString('base64');
    expect(encoded.base64).toBe(expected);
    expect(encoded.dataUri).toBe(`data:image/png;base64,${expected}`);
    expect(encoded).toMatchObject({ mime: 'image/png', width: 3, height: 2, animated: false });
  });

  it('recognises GIF and SVG', () => {
    expect(encodeImage(gif).mime).toBe('image/gif');
    const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
    const encoded = encodeImage(svg);
    expect(encoded.mime).toBe('image/svg+xml');
    expect(encoded.dataUri).toBe(
      `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`,
    );
  });

  it('encodes a large file exactly', () => {
    const bytes = pngHeader(4000, 3000, 3 * 1024 * 1024);
    for (let i = 33; i < bytes.length; i += 1) bytes[i] = (i * 31) & 0xff;
    expect(encodeImage(bytes).base64).toBe(Buffer.from(bytes).toString('base64'));
  });

  it('refuses empty files and files that are not images', () => {
    expect(() => encodeImage(new Uint8Array())).toThrow('That file is empty.');
    expect(() => encodeImage(new TextEncoder().encode('hello, world'))).toThrow(
      'That file is not an image this tool recognises.',
    );
  });
});

describe('escapeAttribute and htmlTag', () => {
  it('escapes everything that could end the attribute or open a tag', () => {
    expect(escapeAttribute('"><script>&')).toBe('&quot;&gt;&lt;script&gt;&amp;');
    expect(escapeAttribute("it's fine")).toBe("it's fine");
  });

  it('builds an img tag with trimmed, escaped alt text, Unicode kept', () => {
    expect(htmlTag('data:x', '  Café “logo” 🎨 ')).toBe('<img src="data:x" alt="Café “logo” 🎨">');
    expect(htmlTag('data:x', '')).toBe('<img src="data:x" alt="">');
    expect(htmlTag('data:x', 'a "b"')).toBe('<img src="data:x" alt="a &quot;b&quot;">');
  });

  it('builds a CSS rule', () => {
    expect(cssRule('data:image/png;base64,AAAA')).toBe(
      'background-image: url("data:image/png;base64,AAAA");',
    );
  });
});

describe('growthPercent', () => {
  it('is the extra length of the data URI over the file', () => {
    expect(growthPercent(300, 400)).toBe(33.3);
    expect(growthPercent(3, 26)).toBe(766.7);
    expect(growthPercent(0, 0)).toBe(0);
  });
});

describe('buildReadout', () => {
  it('offers all four forms and the facts, with no size note for a small file', () => {
    const readout = buildReadout(pngHeader(3, 2), { alt: 'Dot' });
    expect(readout.summary?.text).toMatch(/^PNG image encoded: \d+ B of Base64 text$/);
    const titles = readout.sections.flatMap((section) =>
      section.kind === 'code' ? [section.title] : [],
    );
    expect(titles).toEqual(['Data URI', 'HTML img tag', 'CSS background', 'Raw Base64']);
    const html = readout.sections.find((x) => x.kind === 'code' && x.title === 'HTML img tag');
    expect(html?.kind === 'code' && html.text.endsWith('alt="Dot">')).toBe(true);
    expect(readout.sections.some((x) => x.kind === 'note')).toBe(false);
    const rows = readout.sections.find((x) => x.kind === 'rows');
    expect(rows?.kind === 'rows' && rows.rows.map((r) => r.value)).toEqual([
      'image/png',
      '3 × 2 px',
    ]);
  });

  it('warns past the size where a separate file is better', () => {
    const readout = buildReadout(pngHeader(1, 1, LARGE_BYTES), { alt: '' });
    expect(readout.sections.some((x) => x.kind === 'note' && x.tone === 'warn')).toBe(true);
    const exactly = buildReadout(pngHeader(1, 1, LARGE_BYTES - 33), { alt: '' });
    expect(exactly.sections.some((x) => x.kind === 'note')).toBe(false);
  });
});
