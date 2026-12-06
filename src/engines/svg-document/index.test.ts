import { describe, expect, it } from 'vitest';
import {
  attributeOf,
  intrinsicSize,
  isSvgRoot,
  needsNamespace,
  parseLength,
  parseViewBox,
  readRootTag,
  setRootAttributes,
} from './index';

const NS = 'xmlns="http://www.w3.org/2000/svg"';

function sizeOf(text: string) {
  return intrinsicSize(readRootTag(text));
}

describe('readRootTag', () => {
  it('reads the name and attributes of the first element', () => {
    const text = `<svg ${NS} width="10" height='20' viewBox="0 0 1 2"><g/></svg>`;
    const root = readRootTag(text);
    expect(root.name).toBe('svg');
    expect(root.selfClosing).toBe(false);
    expect(root.attributes.map((a) => [a.name, a.value])).toEqual([
      ['xmlns', 'http://www.w3.org/2000/svg'],
      ['width', '10'],
      ['height', '20'],
      ['viewBox', '0 0 1 2'],
    ]);
    expect(text.slice(root.start, root.end)).toBe(
      `<svg ${NS} width="10" height='20' viewBox="0 0 1 2">`,
    );
  });

  it('skips a BOM, the XML declaration, comments, processing instructions and a doctype', () => {
    const text =
      '﻿<?xml version="1.0"?>\n<!-- made by hand > really -->\n<?xml-stylesheet href="a.css"?>' +
      '<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "x.dtd" [<!ENTITY e "]>">]>\n<svg width="5"/>';
    const root = readRootTag(text);
    expect(root.name).toBe('svg');
    expect(root.selfClosing).toBe(true);
    expect(attributeOf(root, 'width')).toBe('5');
  });

  it('keeps ">" inside quoted values and decodes entities', () => {
    const root = readRootTag(`<svg data-x="a > b" title="&lt;&#x263A;&#9731;&amp;&quot;">`);
    expect(attributeOf(root, 'data-x')).toBe('a > b');
    expect(attributeOf(root, 'title')).toBe('<☺☃&"');
  });

  it('accepts unquoted and valueless attributes and keeps the first of a duplicate', () => {
    const root = readRootTag('<svg width=10 hidden width="99" height=\n"4">');
    expect(attributeOf(root, 'width')).toBe('10');
    expect(attributeOf(root, 'hidden')).toBe('');
    expect(attributeOf(root, 'height')).toBe('4');
  });

  it('recognises a prefixed root and reports a non-SVG root', () => {
    expect(isSvgRoot(readRootTag('<svg:svg xmlns:svg="x"/>'))).toBe(true);
    expect(isSvgRoot(readRootTag('<html><body/></html>'))).toBe(false);
  });

  it('refuses what is not an XML element', () => {
    expect(() => readRootTag('')).toThrow('There is no SVG here yet');
    expect(() => readRootTag('  \n ')).toThrow('There is no SVG here yet');
    expect(() => readRootTag('hello <svg/>')).toThrow('There is text before the first tag');
    expect(() => readRootTag('<!-- only a comment -->')).toThrow('No SVG element was found');
    expect(() => readRootTag('<!-- never closed <svg/>')).toThrow('is never closed');
    expect(() => readRootTag('<!DOCTYPE svg [ <svg/>')).toThrow('is never closed');
    expect(() => readRootTag('<svg width="10')).toThrow('The opening <svg> tag is never closed');
    expect(() => readRootTag('<svg width="10"')).toThrow('The opening <svg> tag is never closed');
    expect(() => readRootTag('< svg/>')).toThrow('No SVG element was found');
  });

  it('reads the root of a very large document without scanning past it', () => {
    const body = '<rect width="1" height="1"/>'.repeat(200_000);
    const root = readRootTag(`<svg width="3in" height="2in">${body}</svg>`);
    expect(root.end).toBe(30);
  });
});

describe('parseLength', () => {
  it('converts absolute units to CSS pixels', () => {
    expect(parseLength('100')).toBe(100);
    expect(parseLength(' 12.5px ')).toBe(12.5);
    expect(parseLength('1in')).toBe(96);
    expect(parseLength('72pt')).toBeCloseTo(96, 10);
    expect(parseLength('2.54cm')).toBeCloseTo(96, 10);
    expect(parseLength('25.4mm')).toBeCloseTo(96, 10);
    expect(parseLength('1pc')).toBe(16);
    expect(parseLength('2em')).toBe(32);
    expect(parseLength('1e2')).toBe(100);
    expect(parseLength('.5')).toBe(0.5);
    expect(parseLength('10PX')).toBe(10);
  });

  it('gives no size for relative, empty, zero, negative or unknown values', () => {
    for (const value of [undefined, '', '100%', 'auto', '0', '-5', 'ten', '10furlongs', '1e400']) {
      expect(parseLength(value)).toBeNull();
    }
  });
});

describe('parseViewBox', () => {
  it('reads four numbers separated by spaces or commas', () => {
    expect(parseViewBox('0 0 24 24')).toEqual({ minX: 0, minY: 0, width: 24, height: 24 });
    expect(parseViewBox(' -10,-5.5  100 , 50 ')).toEqual({
      minX: -10,
      minY: -5.5,
      width: 100,
      height: 50,
    });
  });

  it('refuses the wrong count, a zero or negative size, and junk', () => {
    for (const value of [
      undefined,
      '',
      '0 0 24',
      '0 0 0 10',
      '0 0 10 -1',
      '0 0 a b',
      '0 0 1 2 3',
    ]) {
      expect(parseViewBox(value)).toBeNull();
    }
  });
});

describe('intrinsicSize', () => {
  it('uses width and height when both are fixed', () => {
    expect(sizeOf('<svg width="2in" height="30mm" viewBox="0 0 1 1"/>')).toEqual({
      width: 192,
      height: (30 * 96) / 25.4,
      source: 'attributes',
    });
  });

  it('completes a single dimension from the viewBox proportions', () => {
    expect(sizeOf('<svg width="200" viewBox="0 0 40 10"/>')).toEqual({
      width: 200,
      height: 50,
      source: 'mixed',
    });
    expect(sizeOf('<svg height="20" width="100%" viewBox="0 0 40 10"/>')).toEqual({
      width: 80,
      height: 20,
      source: 'mixed',
    });
  });

  it('falls back to the viewBox, then to 300 × 150', () => {
    expect(sizeOf('<svg viewBox="0 0 24 16"/>')).toEqual({
      width: 24,
      height: 16,
      source: 'viewBox',
    });
    expect(sizeOf('<svg/>')).toEqual({ width: 300, height: 150, source: 'default' });
    expect(sizeOf('<svg width="100%" height="100%"/>')).toEqual({
      width: 300,
      height: 150,
      source: 'default',
    });
    expect(sizeOf('<svg width="40"/>')).toEqual({ width: 40, height: 150, source: 'mixed' });
  });
});

describe('setRootAttributes', () => {
  it('replaces in place, appends, removes and leaves the rest untouched', () => {
    const text = `<?xml version="1.0"?>\n<svg  id='a' width="1" height=2 data-x="é😀">\n<g/></svg>`;
    const root = readRootTag(text);
    const result = setRootAttributes(text, root, {
      width: '64',
      height: null,
      viewBox: '0 0 1 2',
    });
    expect(result).toBe(
      `<?xml version="1.0"?>\n<svg id='a' width="64" data-x="é😀" viewBox="0 0 1 2">\n<g/></svg>`,
    );
  });

  it('escapes values and keeps a self-closing root self-closing', () => {
    const text = '<svg/>';
    expect(setRootAttributes(text, readRootTag(text), { title: 'a"b&<c' })).toBe(
      '<svg title="a&quot;b&amp;&lt;c"/>',
    );
  });

  it('round-trips through readRootTag', () => {
    const text = '<svg viewBox="0 0 10 10"><circle r="5"/></svg>';
    const next = setRootAttributes(text, readRootTag(text), { width: '100', height: '100' });
    expect(intrinsicSize(readRootTag(next))).toEqual({
      width: 100,
      height: 100,
      source: 'attributes',
    });
  });
});

describe('needsNamespace', () => {
  it('is true only for an unprefixed root without xmlns', () => {
    expect(needsNamespace(readRootTag('<svg/>'))).toBe(true);
    expect(needsNamespace(readRootTag(`<svg ${NS}/>`))).toBe(false);
    expect(needsNamespace(readRootTag('<svg:svg xmlns:svg="x"/>'))).toBe(false);
  });
});
