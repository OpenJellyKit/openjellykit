import { readFile } from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { buildPptx } from '@/engines/pptx-slides';
import { chooseSlides, convertPresentation, type Conversion } from './logic';
import { pdfName, reportReadout, slideRanges } from './report';
import { samplePresentation } from './sample';

const loadFont = async (name: string) =>
  new Uint8Array(await readFile(`node_modules/pdfjs-dist/standard_fonts/${name}`));

const defaults = { slides: '', hidden: false, notes: 'none' as const };

const textBox = (text: string) =>
  `<p:sp><p:nvSpPr><p:cNvPr id="3" name="T"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="2540000" cy="635000"/></a:xfrm></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US"/><a:t>${text}</a:t></a:r></a:p></p:txBody></p:sp>`;

describe('chooseSlides', () => {
  const none = () => false;
  const secondHidden = (index: number) => index === 1;

  it('takes every slide by default, leaving out hidden ones unless asked', () => {
    expect(chooseSlides('', 4, none, false)).toEqual([0, 1, 2, 3]);
    expect(chooseSlides('  ', 4, secondHidden, false)).toEqual([0, 2, 3]);
    expect(chooseSlides('all', 4, secondHidden, true)).toEqual([0, 1, 2, 3]);
  });

  it('reads ranges as PowerPoint numbers them, hidden slides included when named', () => {
    expect(chooseSlides('2-3, 1', 4, secondHidden, false)).toEqual([1, 2, 0]);
    expect(chooseSlides('3-', 5, none, false)).toEqual([2, 3, 4]);
    expect(chooseSlides('last', 5, none, false)).toEqual([4]);
    expect(chooseSlides('１–２', 5, none, false)).toEqual([0, 1]);
  });

  it('refuses a range that does not fit the deck, in words about slides', () => {
    expect(() => chooseSlides('7', 5, none, false)).toThrow(
      '“7” is not a choice of slides in this presentation, which has 5 slides.',
    );
    expect(() => chooseSlides('x', 1, none, false)).toThrow(/which has 1 slide\./);
    expect(() => chooseSlides('', 2, () => true, false)).toThrow(/Every slide chosen is hidden/);
  });
});

describe('slideRanges and names', () => {
  it('collapses runs of slides', () => {
    expect(slideRanges([5, 1, 2, 3, 9, 10])).toBe('1–3, 5, 9–10');
    expect(slideRanges([4])).toBe('4');
    expect(slideRanges([])).toBe('');
  });

  it('names the PDF after the presentation', () => {
    expect(pdfName('Q3 review.pptx')).toBe('Q3 review.pdf');
    expect(pdfName('Ünïcode 😀.PPTX')).toBe('Ünïcode 😀.pdf');
  });
});

describe('reportReadout', () => {
  const base: Conversion = {
    bytes: new Uint8Array(2048),
    pages: 3,
    slideCount: 3,
    converted: 3,
    slides: [
      { slide: 1, features: {} },
      { slide: 2, features: { chart: 2, gradientFill: 1 } },
      { slide: 3, features: { chart: 1 } },
    ],
    deck: { embeddedFont: 2 },
    missing: [],
    title: null,
  };

  it('lists each kind of content left out, with its count and slides', () => {
    const readout = reportReadout(base);
    expect(readout.summary).toEqual({ tone: 'warn', text: '3 slides converted: 3 pages, 2 KB.' });
    const table = readout.sections.find((section) => section.kind === 'table');
    expect(table && table.kind === 'table' ? table.rows : []).toEqual([
      ['3 charts, not drawn', '2–3'],
      ['1 gradient fill, each drawn in its first colour', '2'],
      ['2 embedded fonts, replaced by Liberation Sans', 'Whole presentation'],
    ]);
  });

  it('describes animated shapes as drawn where they are placed, not where an animation ends', () => {
    const readout = reportReadout({
      ...base,
      slides: [{ slide: 1, features: { animation: 2 } }],
      deck: {},
    });
    const table = readout.sections.find((section) => section.kind === 'table');
    expect(table && table.kind === 'table' ? table.rows : []).toEqual([
      ['2 animated shapes, drawn where the slide places them, without the animation', '1'],
    ]);
  });

  it('says plainly when nothing was left out, and lists missing characters', () => {
    const clean = reportReadout({
      ...base,
      slides: [{ slide: 1, features: {} }],
      deck: {},
      converted: 1,
    });
    expect(clean.summary?.tone).toBe('ok');
    expect(clean.sections).toEqual([
      { kind: 'note', tone: 'info', text: expect.stringContaining('Nothing on these slides') },
    ]);
    const missing = reportReadout({ ...base, slides: [], deck: {}, missing: ['漢', '😀'] });
    expect(missing.sections[0]).toEqual({
      kind: 'note',
      tone: 'warn',
      text: 'Characters no font here can draw, left out: 漢, 😀',
    });
  });
});

describe('convertPresentation', () => {
  it('converts the sample deck: three slides, notes after the second, a clean report', async () => {
    const file = await samplePresentation();
    const bytes = new Uint8Array(await file.arrayBuffer());
    const progress: number[] = [];
    const result = await convertPresentation(
      bytes,
      { ...defaults, notes: 'after' },
      { loadFont, onProgress: (_fraction, done, total) => progress.push(done / total) },
    );
    expect(result.converted).toBe(3);
    expect(result.pages).toBe(4);
    expect(result.title).toBe('Quarterly update');
    expect(progress[progress.length - 1]).toBe(1);
    const pdf = await PDFDocument.load(result.bytes);
    expect(pdf.getPageCount()).toBe(4);
    expect(pdf.getPage(0).getSize()).toEqual({ width: 960, height: 540 });
    expect(pdf.getTitle()).toBe('Quarterly update');
    expect(reportReadout(result).summary?.tone).toBe('ok');
  });

  it('converts a chosen range and refuses what is not a presentation', async () => {
    const deck = await buildPptx({
      slides: ['a', 'b', 'c'].map((text) => ({ shapes: textBox(text) })),
    });
    const result = await convertPresentation(deck, { ...defaults, slides: '2-3' }, { loadFont });
    expect(result.pages).toBe(2);
    expect(result.slides.map((report) => report.slide)).toEqual([2, 3]);
    await expect(
      convertPresentation(new Uint8Array([1, 2, 3]), defaults, { loadFont }),
    ).rejects.toThrow(/not a PowerPoint presentation/);
  });

  it('stops when cancelled', async () => {
    const deck = await buildPptx({ slides: [{ shapes: textBox('a') }] });
    const controller = new AbortController();
    controller.abort();
    await expect(
      convertPresentation(deck, defaults, { loadFont, signal: controller.signal }),
    ).rejects.toThrow();
  });
});
