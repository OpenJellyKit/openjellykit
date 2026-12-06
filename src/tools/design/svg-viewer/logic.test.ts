// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { inspectSvg, svgDataUrl, svgReadout } from './logic';
import { s } from './strings';

const NS = 'xmlns="http://www.w3.org/2000/svg"';

describe('inspectSvg', () => {
  it('reads the sample', async () => {
    const info = await inspectSvg(s.sample);
    expect(info).toMatchObject({
      width: 240,
      height: 240,
      sized: true,
      viewBox: '0 0 120 120',
      elements: 8,
      scripts: 0,
      handlers: 0,
      external: 0,
      addedNamespace: false,
    });
  });

  it('takes the size from width and height, with or without px', async () => {
    expect(await inspectSvg(`<svg ${NS} width="64px" height="32"/>`)).toMatchObject({
      width: 64,
      height: 32,
    });
  });

  it('falls back to the viewBox, and keeps its aspect ratio for a missing side', async () => {
    expect(await inspectSvg(`<svg ${NS} viewBox="0 0 24 12"/>`)).toMatchObject({
      width: 24,
      height: 12,
    });
    expect(await inspectSvg(`<svg ${NS} viewBox="0,0,24,12" width="48"/>`)).toMatchObject({
      width: 48,
      height: 24,
    });
    expect(
      await inspectSvg(`<svg ${NS} viewBox="0 0 24 12" width="100%" height="100%"/>`),
    ).toMatchObject({ width: 24, height: 12, sized: true });
  });

  it('uses the browser default size when nothing states one', async () => {
    const info = await inspectSvg(`<svg ${NS}><rect width="5" height="5"/></svg>`);
    expect(info).toMatchObject({ width: 300, height: 150, sized: false });
    expect(JSON.stringify(svgReadout(info))).toContain('300 × 150');
  });

  it('counts active content without running it', async () => {
    const info = await inspectSvg(
      `<svg ${NS} xmlns:xlink="http://www.w3.org/1999/xlink" onload="alert(1)">
        <script>alert(2)</script>
        <a xlink:href="javascript:alert(3)"><rect onclick="x()" width="1" height="1"/></a>
        <a href=" JavaScript:alert(4)"/>
      </svg>`,
    );
    expect(info).toMatchObject({ scripts: 1, handlers: 2, scriptLinks: 2 });
    const readout = svgReadout(info);
    expect(readout.summary?.tone).toBe('warn');
    expect(JSON.stringify(readout)).toContain(
      'This SVG contains 1 script element and 4 event handlers or script links.',
    );
  });

  it('counts references to other servers, but not local or embedded ones', async () => {
    const info = await inspectSvg(
      `<svg ${NS} xmlns:xlink="http://www.w3.org/1999/xlink">
        <style>@import url("https://example.com/x.css");</style>
        <image href="https://example.com/a.png"/>
        <image xlink:href="//cdn.example.com/b.png"/>
        <image href="data:image/png;base64,AAAA"/>
        <use href="#local"/>
        <rect style="fill: url( 'http://example.com/p.svg#g')" width="1" height="1"/>
      </svg>`,
    );
    expect(info).toMatchObject({ external: 4, embeddedImages: 1 });
    expect(JSON.stringify(svgReadout(info))).toContain('other servers 4 times');
  });

  it('notes foreignObject', async () => {
    const info = await inspectSvg(`<svg ${NS}><foreignObject width="10" height="10"/></svg>`);
    expect(info.foreignObjects).toBe(1);
  });

  it('adds a missing namespace so the image can be drawn', async () => {
    const info = await inspectSvg('<svg width="10" height="10"><circle r="4"/></svg>');
    expect(info.addedNamespace).toBe(true);
    expect(info.source).toBe(`<svg ${NS} width="10" height="10"><circle r="4"/></svg>`);
    expect(info.elements).toBe(2);
  });

  it('adds the namespace to the root, not to an <svg mentioned in a comment before it', async () => {
    const info = await inspectSvg(
      '<?xml version="1.0"?><!-- an <svg> icon --><svg viewBox="0 0 10 10"><rect width="5" height="5"/></svg>',
    );
    expect(info.addedNamespace).toBe(true);
    expect(info.source).toBe(
      `<?xml version="1.0"?><!-- an <svg> icon --><svg ${NS} viewBox="0 0 10 10"><rect width="5" height="5"/></svg>`,
    );
    const root = new DOMParser().parseFromString(info.source, 'image/svg+xml').documentElement;
    expect(root.namespaceURI).toBe('http://www.w3.org/2000/svg');
  });

  it('handles an XML declaration, comments, a doctype-free BOM and Unicode text', async () => {
    const info = await inspectSvg(
      `﻿<?xml version="1.0" encoding="UTF-8"?>\n<!-- logo -->\n<svg ${NS} width="10" height="10"><title>Café 漢字 🎨</title></svg>`,
    );
    expect(info.elements).toBe(2);
    expect(info.bytes).toBe(new TextEncoder().encode(info.source).length);
  });

  it('refuses empty input, non-SVG XML and broken markup', async () => {
    await expect(inspectSvg('')).rejects.toThrow('Paste some SVG code first.');
    await expect(inspectSvg('  \n ')).rejects.toThrow('Paste some SVG code first.');
    await expect(inspectSvg('<html/>')).rejects.toThrow(
      'The document’s root element is <html>, not <svg>.',
    );
    let error: unknown;
    try {
      await inspectSvg(`<svg ${NS}><rect></svg>`);
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(ToolError);
    expect((error as ToolError).message).toBe(s.notWellFormed);
    expect((error as ToolError).detail).toBeTruthy();
  });

  it('copes with a large drawing', async () => {
    const shapes = '<rect width="1" height="1"/>'.repeat(20000);
    const info = await inspectSvg(`<svg ${NS} width="10" height="10">${shapes}</svg>`);
    expect(info.elements).toBe(20001);
  });
});

describe('svgDataUrl', () => {
  it('encodes the source in a data: address', async () => {
    const url = svgDataUrl(`<svg ${NS}><text>#1 & 50%</text></svg>`);
    expect(url.startsWith('data:image/svg+xml;charset=utf-8,')).toBe(true);
    expect(decodeURIComponent(url.slice(url.indexOf(',') + 1))).toBe(
      `<svg ${NS}><text>#1 & 50%</text></svg>`,
    );
    expect(url).not.toContain('#');
  });
});

describe('svgReadout', () => {
  it('summarises a clean drawing', async () => {
    const readout = svgReadout(await inspectSvg(s.sample));
    expect(readout.summary).toEqual({ tone: 'ok', text: '240 × 240, 8 elements.' });
  });
});
