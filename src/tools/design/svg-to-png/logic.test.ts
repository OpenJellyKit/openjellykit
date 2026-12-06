import { describe, expect, it } from 'vitest';
import { readRootTag, intrinsicSize, attributeOf } from '@/engines/svg-document';
import { defaultValues } from '@/lib/fields';
import {
  backgroundOf,
  describeSize,
  encoderQuality,
  formatOf,
  MAX_PIXELS,
  outputName,
  prepareSvg,
  targetSize,
} from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

const NS = 'xmlns="http://www.w3.org/2000/svg"';
const defaults: Options = defaultValues(fields);

function opts(changes: Partial<Options> = {}): Options {
  return { ...defaults, ...changes };
}

function rootOf(markup: string) {
  const root = readRootTag(markup);
  return {
    width: attributeOf(root, 'width'),
    height: attributeOf(root, 'height'),
    viewBox: attributeOf(root, 'viewBox'),
    xmlns: attributeOf(root, 'xmlns'),
  };
}

describe('targetSize', () => {
  const icon = { width: 24, height: 16 };

  it('scales by the factor (default 2×)', () => {
    expect(targetSize(icon, defaults)).toEqual({ width: 48, height: 32 });
    expect(targetSize(icon, opts({ scale: 0.5 }))).toEqual({ width: 12, height: 8 });
    expect(targetSize(icon, opts({ scale: 1.5 }))).toEqual({ width: 36, height: 24 });
  });

  it('fits an exact width or height and keeps proportions', () => {
    expect(targetSize(icon, opts({ size: 'width', width: 300 }))).toEqual({
      width: 300,
      height: 200,
    });
    expect(targetSize(icon, opts({ size: 'height', height: 100 }))).toEqual({
      width: 150,
      height: 100,
    });
  });

  it('rounds to whole pixels and never goes below one', () => {
    expect(targetSize({ width: 10, height: 3 }, opts({ size: 'width', width: 100 }))).toEqual({
      width: 100,
      height: 30,
    });
    expect(targetSize({ width: 1000, height: 1 }, opts({ scale: 0.1 }))).toEqual({
      width: 100,
      height: 1,
    });
  });

  it('allows exactly the pixel budget and refuses one row more', () => {
    expect(targetSize({ width: 4096, height: 4096 }, opts({ scale: 1 }))).toEqual({
      width: 4096,
      height: 4096,
    });
    expect(4096 * 4096).toBe(MAX_PIXELS);
    expect(() => targetSize({ width: 4096, height: 4097 }, opts({ scale: 1 }))).toThrow(
      s.tooLarge(4096, 4097),
    );
    expect(() => targetSize({ width: 16_385, height: 1 }, opts({ scale: 1 }))).toThrow(
      s.tooLarge(16_385, 1),
    );
    expect(() => targetSize({ width: 300, height: 150 }, opts({ scale: 32 }))).toThrow(
      'is too large to draw',
    );
  });
});

describe('prepareSvg', () => {
  it('writes the output size and keeps an existing viewBox', () => {
    const text = `<svg ${NS} width="24" height="24" viewBox="0 0 24 24"><path d="M0 0h24v24z"/></svg>`;
    const prepared = prepareSvg(text, defaults);
    expect(prepared).toMatchObject({ width: 48, height: 48 });
    expect(prepared.markup).toBe(
      `<svg ${NS} width="48" height="48" viewBox="0 0 24 24"><path d="M0 0h24v24z"/></svg>`,
    );
  });

  it('adds a viewBox from the original size so the drawing scales instead of cropping', () => {
    const prepared = prepareSvg(`<svg ${NS} width="1in" height="0.5in"><g/></svg>`, defaults);
    expect(rootOf(prepared.markup)).toEqual({
      width: '192',
      height: '96',
      viewBox: '0 0 96 48',
      xmlns: 'http://www.w3.org/2000/svg',
    });
  });

  it('sizes an SVG with only a viewBox, and one with nothing at 300 × 150', () => {
    const boxed = prepareSvg(
      `<svg ${NS} viewBox="0 0 10 5"/>`,
      opts({ size: 'width', width: 1000 }),
    );
    expect(rootOf(boxed.markup)).toMatchObject({
      width: '1000',
      height: '500',
      viewBox: '0 0 10 5',
    });
    const bare = prepareSvg(`<svg ${NS}/>`, opts({ scale: 1 }));
    expect(rootOf(bare.markup)).toMatchObject({
      width: '300',
      height: '150',
      viewBox: '0 0 300 150',
    });
  });

  it('replaces percentage sizes and an unusable viewBox', () => {
    const prepared = prepareSvg(
      `<svg ${NS} width="100%" height="100%" viewBox="0 0 0 0"/>`,
      opts({ scale: 1 }),
    );
    expect(rootOf(prepared.markup)).toMatchObject({
      width: '300',
      height: '150',
      viewBox: '0 0 300 150',
    });
  });

  it('adds the SVG namespace when the root lacks it, so the image can be drawn', () => {
    const prepared = prepareSvg('<svg width="10" height="10"/>', opts({ scale: 1 }));
    expect(prepared.markup).toBe(
      '<svg width="10" height="10" viewBox="0 0 10 10" xmlns="http://www.w3.org/2000/svg"/>',
    );
  });

  it('keeps fractional viewBox sizes readable and the rest of the file untouched', () => {
    const body = '<text>Grüße 😀</text>';
    const prepared = prepareSvg(
      `<?xml version="1.0"?>\n<svg ${NS} width="10mm" height="5mm">${body}</svg>`,
      opts({ scale: 1 }),
    );
    expect(rootOf(prepared.markup).viewBox).toBe('0 0 37.7953 18.8976');
    expect(prepared.markup.startsWith('<?xml version="1.0"?>\n<svg ')).toBe(true);
    expect(prepared.markup.endsWith(`${body}</svg>`)).toBe(true);
    expect(prepared).toMatchObject({ width: 38, height: 19 });
  });

  it('produces a document whose size reads back as the output size', () => {
    const prepared = prepareSvg(
      `<svg ${NS} width="64" viewBox="0 0 32 16"/>`,
      opts({ size: 'height', height: 333 }),
    );
    expect(intrinsicSize(readRootTag(prepared.markup))).toEqual({
      width: 666,
      height: 333,
      source: 'attributes',
    });
  });

  it('refuses what is not an SVG, and sizes past the limit', () => {
    expect(() => prepareSvg('', defaults)).toThrow('There is no SVG here yet');
    expect(() => prepareSvg('PNG\x89', defaults)).toThrow('text before the first tag');
    expect(() => prepareSvg('<html/>', defaults)).toThrow(s.notSvg('html'));
    expect(() => prepareSvg(`<svg ${NS} width="5000" height="5000"/>`, opts({ scale: 1 }))).toThrow(
      s.tooLarge(5000, 5000),
    );
  });

  it('handles a large file quickly', () => {
    const body = '<rect width="1" height="1"/>'.repeat(300_000);
    const prepared = prepareSvg(`<svg ${NS} viewBox="0 0 100 100">${body}</svg>`, defaults);
    expect(prepared.markup.length).toBeGreaterThan(body.length);
    expect(prepared).toMatchObject({ width: 200, height: 200 });
  });
});

describe('describeSize', () => {
  it('names the size the file describes', () => {
    expect(describeSize(`<svg ${NS} width="25.4mm" height="10"/>`)).toBe(s.dimensions('96', '10'));
    expect(describeSize(`<svg ${NS} viewBox="0 0 1.5 2"/>`)).toBe(s.dimensions('1.5', '2'));
  });
});

describe('output settings', () => {
  it('maps each format to its type and extension', () => {
    expect(formatOf(opts({ format: 'png' }))).toEqual({ mime: 'image/png', extension: 'png' });
    expect(formatOf(opts({ format: 'jpeg' }))).toEqual({ mime: 'image/jpeg', extension: 'jpg' });
    expect(formatOf(opts({ format: 'webp' }))).toEqual({ mime: 'image/webp', extension: 'webp' });
  });

  it('keeps transparency except where the format cannot', () => {
    expect(backgroundOf(opts())).toBeUndefined();
    expect(backgroundOf(opts({ format: 'webp' }))).toBeUndefined();
    expect(backgroundOf(opts({ format: 'jpeg' }))).toBe('#ffffff');
    expect(backgroundOf(opts({ background: 'white' }))).toBe('#ffffff');
    expect(backgroundOf(opts({ background: 'color', color: '#112233' }))).toBe('#112233');
    expect(backgroundOf(opts({ background: 'color', color: '#112233', format: 'jpeg' }))).toBe(
      '#112233',
    );
  });

  it('passes quality only to lossy formats', () => {
    expect(encoderQuality(opts({ format: 'png', quality: 50 }))).toBeUndefined();
    expect(encoderQuality(opts({ format: 'jpeg', quality: 92 }))).toBe(0.92);
    expect(encoderQuality(opts({ format: 'webp', quality: 100 }))).toBe(1);
    expect(encoderQuality(opts({ format: 'webp', quality: 0 }))).toBe(0.01);
  });

  it('names the output after the input', () => {
    expect(outputName('logo.svg', opts())).toBe('logo.png');
    expect(outputName('Logo Final.SVG', opts({ format: 'jpeg' }))).toBe('Logo Final.jpg');
    expect(outputName('icône.svg', opts({ format: 'webp' }))).toBe('icône.webp');
    expect(outputName('', opts())).toBe('drawing.png');
  });
});
