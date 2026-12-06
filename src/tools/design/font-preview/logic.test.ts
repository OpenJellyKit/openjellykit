import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  buildReadout,
  codePointLabel,
  describeEmbedding,
  detectFormat,
  displayCharacter,
  displayName,
  featureSettings,
  inspectFont,
  MAX_NAME_LENGTH,
} from './logic';

// Real fonts for the tests come from an installed package (they ship with the site's own type).
const fontsDir = join(process.cwd(), 'node_modules/geist/dist/fonts/geist-sans');
const load = (name: string) => new Uint8Array(readFileSync(join(fontsDir, name)));
const regularTtf = load('Geist-Regular.ttf');
const regularWoff2 = load('Geist-Regular.woff2');
const variableTtf = load('Geist-Italic[wght].ttf');

/** Wraps an SFNT font in WOFF 1.0 (zlib-compressed tables), following the W3C layout. */
function toWoff(sfnt: Uint8Array): Uint8Array {
  const view = new DataView(sfnt.buffer, sfnt.byteOffset, sfnt.byteLength);
  const numTables = view.getUint16(4);
  const tables = Array.from({ length: numTables }, (_, index) => {
    const at = 12 + index * 16;
    const offset = view.getUint32(at + 8);
    const length = view.getUint32(at + 12);
    const data = sfnt.subarray(offset, offset + length);
    const packed = deflateSync(data);
    return {
      tag: view.getUint32(at),
      checksum: view.getUint32(at + 4),
      length,
      data: packed.length < length ? new Uint8Array(packed) : data,
    };
  });
  const pad = (n: number) => (n + 3) & ~3;
  let offset = 44 + numTables * 20;
  const placed = tables.map((table) => {
    const at = offset;
    offset += pad(table.data.length);
    return { ...table, at };
  });
  const out = new Uint8Array(offset);
  const w = new DataView(out.buffer);
  w.setUint32(0, 0x774f4646);
  w.setUint32(4, view.getUint32(0));
  w.setUint32(8, offset);
  w.setUint16(12, numTables);
  w.setUint32(16, sfnt.length);
  placed.forEach((table, index) => {
    const at = 44 + index * 20;
    w.setUint32(at, table.tag);
    w.setUint32(at + 4, table.at);
    w.setUint32(at + 8, table.data.length);
    w.setUint32(at + 12, table.length);
    w.setUint32(at + 16, table.checksum);
    out.set(table.data, table.at);
  });
  return out;
}

describe('detectFormat', () => {
  it('recognises each signature', () => {
    expect(detectFormat(regularTtf)).toBe('ttf');
    expect(detectFormat(regularWoff2)).toBe('woff2');
    expect(detectFormat(toWoff(regularTtf))).toBe('woff');
    expect(detectFormat(new TextEncoder().encode('OTTO and the rest'))).toBe('otf');
    expect(detectFormat(new TextEncoder().encode('true and the rest'))).toBe('ttf');
  });

  it('refuses collections, other files and short files with a clear message', () => {
    expect(() => detectFormat(new TextEncoder().encode('ttcf0000000000'))).toThrow(
      'This is a font collection (.ttc or .otc).',
    );
    expect(() => detectFormat(new TextEncoder().encode('%PDF-1.7 not a font'))).toThrow(
      'This file is not a font this tool can read. It takes TrueType, OpenType, WOFF and WOFF2 files.',
    );
    expect(() => detectFormat(new Uint8Array(0))).toThrow('This file is too short to be a font.');
  });
});

describe('inspectFont', () => {
  it('reads names, metrics and characters from a TrueType font', async () => {
    const report = await inspectFont(regularTtf);
    expect(report.format).toBe('ttf');
    expect(report.names.find((entry) => entry.key === 'fontFamily')?.value).toBe('Geist');
    expect(report.names.find((entry) => entry.key === 'fontSubfamily')?.value).toBe('Regular');
    expect(report.metrics.unitsPerEm).toBe(1000);
    expect(report.weightClass).toBe(400);
    expect(report.glyphCount).toBeGreaterThan(200);
    // Every Basic Latin letter is mapped, and the list is sorted with no repeats.
    for (let point = 0x41; point <= 0x5a; point += 1) expect(report.codePoints).toContain(point);
    expect(report.codePoints).toEqual([...new Set(report.codePoints)].sort((a, b) => a - b));
    expect(report.features).toContain('kern');
    expect(report.axes).toEqual([]);
  });

  it('gives the same report for the same font as TTF, WOFF and WOFF2', async () => {
    const ttf = await inspectFont(regularTtf);
    const woff = await inspectFont(toWoff(regularTtf));
    const woff2 = await inspectFont(regularWoff2);
    expect(woff.format).toBe('woff');
    expect(woff2.format).toBe('woff2');
    for (const other of [woff, woff2]) {
      expect(other.names).toEqual(ttf.names);
      expect(other.metrics).toEqual(ttf.metrics);
      expect(other.codePoints).toEqual(ttf.codePoints);
      expect(other.glyphCount).toBe(ttf.glyphCount);
    }
  });

  it('lists the axes of a variable font', async () => {
    const report = await inspectFont(variableTtf);
    const weight = report.axes.find((axis) => axis.tag === 'wght');
    expect(weight).toBeDefined();
    expect(weight?.min).toBeLessThan(weight?.max ?? 0);
    expect(weight?.default).toBeGreaterThanOrEqual(weight?.min ?? 0);
  });

  it('says so in words when the file is damaged', async () => {
    const broken = regularTtf.slice(0, 64);
    await expect(inspectFont(broken)).rejects.toThrow(
      'This font file is damaged or uses a structure this tool cannot read.',
    );
    const noise = new Uint8Array(4096).map((_, index) => (index * 7919) % 256);
    noise.set([0, 1, 0, 0], 0);
    await expect(inspectFont(noise)).rejects.toThrow(/damaged|cannot read/);
  });
});

describe('buildReadout', () => {
  it('summarises the font and lists names and metrics', async () => {
    const report = await inspectFont(regularTtf);
    const readout = buildReadout(report, 'Geist-Regular.ttf', regularTtf.length);
    expect(readout.summary?.text).toBe(`${displayName(report, 'x')}, TrueType`);
    const stats = readout.sections[0];
    expect(stats?.kind === 'stats' && stats.stats.map((stat) => stat.label)).toEqual([
      'Glyphs',
      'Characters mapped',
      'Format',
      'File size',
    ]);
    const metrics = readout.sections.find(
      (section) => section.kind === 'rows' && section.title === 'Metrics',
    );
    expect(metrics?.kind === 'rows' && metrics.rows[0]).toEqual({
      label: 'Units per em',
      value: '1,000',
    });
  });

  it('adds a table for variation axes and falls back to the file name', async () => {
    const report = await inspectFont(variableTtf);
    const readout = buildReadout({ ...report, names: [] }, 'mystery.ttf', 10);
    expect(readout.summary?.text).toBe('mystery.ttf, TrueType');
    expect(readout.sections.some((section) => section.kind === 'table')).toBe(true);
  });
});

describe('describeEmbedding', () => {
  it('names each permission level', () => {
    expect(describeEmbedding(0)).toBe('Installable: no restrictions');
    expect(describeEmbedding(0x2)).toBe('Restricted: must not be embedded');
    expect(describeEmbedding(0x4)).toBe('Preview and print: documents may embed it read-only');
    expect(describeEmbedding(0x8 | 0x100)).toBe(
      'Editable: documents may embed it and be edited; must be embedded whole, not subset',
    );
    expect(describeEmbedding(0x2 | 0x200)).toBe(
      'Restricted: must not be embedded; only bitmaps may be embedded',
    );
  });
});

describe('characters', () => {
  it('labels code points the way Unicode writes them', () => {
    expect(codePointLabel(0x41)).toBe('U+0041');
    expect(codePointLabel(0x1f600)).toBe('U+1F600');
    expect(codePointLabel(0)).toBe('U+0000');
  });

  it('shows visible characters, puts marks on a dotted circle and blanks invisible ones', () => {
    expect(displayCharacter(0x41)).toBe('A');
    expect(displayCharacter(0x1f600)).toBe('😀');
    expect(displayCharacter(0x4e2d)).toBe('中');
    expect(displayCharacter(0x0301)).toBe('◌́');
    expect(displayCharacter(0x20)).toBe('');
    expect(displayCharacter(0x200d)).toBe('');
    expect(displayCharacter(0x0a)).toBe('');
  });
});

describe('featureSettings', () => {
  it('turns tags into a font-feature-settings value', () => {
    expect(featureSettings([])).toBe('normal');
    expect(featureSettings(['liga', 'ss01'])).toBe('"liga" 1, "ss01" 1');
  });

  it('drops anything that is not a four-character tag, so nothing can break out of the value', () => {
    expect(featureSettings(['li"a', 'toolong', 'ab', 'sm\\p', 'smcp'])).toBe('"smcp" 1');
  });
});

describe('hostile and boundary input', () => {
  it('refuses truncated or garbage files behind every signature in words', async () => {
    const garbage = (tag: string, length: number) => {
      const bytes = new Uint8Array(length).map((_, index) => (index * 31 + 7) % 256);
      bytes.set(new TextEncoder().encode(tag), 0);
      return bytes;
    };
    for (const tag of ['OTTO', 'wOFF', 'wOF2', 'true'])
      for (const length of [12, 100, 5000])
        await expect(inspectFont(garbage(tag, length))).rejects.toThrow(/damaged|cannot read/);
    await expect(inspectFont(regularWoff2.slice(0, regularWoff2.length >> 1))).rejects.toThrow(
      /damaged|cannot read/,
    );
  });

  it('reads a font cut short after its tables are listed without crashing outside a ToolError', async () => {
    const half = regularTtf.slice(0, regularTtf.length >> 1);
    const outcome = await inspectFont(half).then(
      (report) => report.format,
      (error: unknown) => (error instanceof Error ? error.constructor.name : 'other'),
    );
    expect(['ttf', 'ToolError']).toContain(outcome);
  });

  it('blanks surrogates, private use and line separators; keeps astral letters', () => {
    expect(displayCharacter(0xd800)).toBe('');
    expect(displayCharacter(0xe000)).toBe('');
    expect(displayCharacter(0x2028)).toBe('');
    expect(displayCharacter(0x3000)).toBe('');
    expect(displayCharacter(0xfe0f)).toBe('◌️');
    expect(displayCharacter(0x1d400)).toBe('𝐀');
    expect(codePointLabel(0x10ffff)).toBe('U+10FFFF');
  });

  it('drops non-ASCII and control tags from feature settings', () => {
    expect(featureSettings(['ｌｉｇａ', 'é123', 'a\nbc', 'kern'])).toBe('"kern" 1');
  });
});

it('caps very long name entries', () => {
  expect(MAX_NAME_LENGTH).toBe(2000);
});
