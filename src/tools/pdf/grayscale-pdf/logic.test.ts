import { unzlibSync } from 'fflate';
import {
  degrees,
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFRawStream,
  type PDFRef,
  StandardFonts,
  rgb,
} from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { grayOverlay, outputName, planFor } from './logic';

async function colorPdf(): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  document.setTitle('Quarterly brochure ✓');
  const font = await document.embedFont(StandardFonts.Helvetica);
  const first = document.addPage([612, 792]);
  first.drawRectangle({ x: 50, y: 600, width: 200, height: 100, color: rgb(1, 0, 0) });
  first.drawText('Selectable text', { x: 50, y: 500, size: 24, font, color: rgb(0, 0, 1) });
  const second = document.addPage([842, 595]);
  second.setRotation(degrees(90));
  // A media box that does not start at the origin.
  const third = document.addPage();
  third.setMediaBox(-100, 50, 300, 400);
  return document.save();
}

function lastContent(document: PDFDocument, index: number): string {
  const contents = document.getPage(index).node.Contents();
  if (!(contents instanceof PDFArray)) throw new Error('expected an array of streams');
  const ref = contents.get(contents.size() - 1) as PDFRef;
  const stream = document.context.lookup(ref);
  if (!(stream instanceof PDFRawStream)) throw new Error('expected a stream');
  const filtered = stream.dict.get(PDFName.of('Filter'));
  const bytes = filtered ? unzlibSync(stream.contents) : stream.contents;
  return new TextDecoder().decode(bytes);
}

function blendModes(document: PDFDocument, index: number): string[] {
  const states = document.getPage(index).node.Resources()?.lookup(PDFName.of('ExtGState'), PDFDict);
  if (!states) return [];
  return states
    .values()
    .map(
      (value) => document.context.lookup(value, PDFDict).get(PDFName.of('BM'))?.toString() ?? '',
    );
}

describe('planFor', () => {
  it('keeps text by default and draws at the chosen DPI otherwise', () => {
    expect(planFor({ method: 'overlay', dpi: '150' })).toEqual({ method: 'overlay' });
    expect(planFor({ method: 'images', dpi: '300' })).toEqual({ method: 'images', dpi: 300 });
    expect(planFor({ method: 'images', dpi: '100' })).toEqual({ method: 'images', dpi: 100 });
  });

  it('refuses a resolution out of range', () => {
    expect(() => planFor({ method: 'images', dpi: '5' })).toThrow('between 36 and 600 DPI');
  });
});

describe('grayOverlay', () => {
  it('covers every page with a white Saturation layer and keeps everything else', async () => {
    const pages: number[] = [];
    const output = await grayOverlay(await colorPdf(), { onPage: (done) => pages.push(done) });
    expect(pages).toEqual([1, 2, 3]);
    const document = await PDFDocument.load(output, { updateMetadata: false });
    expect(document.getPageCount()).toBe(3);
    expect(document.getTitle()).toBe('Quarterly brochure ✓');
    expect(document.getPage(1).getRotation().angle).toBe(90);
    for (let index = 0; index < 3; index += 1) {
      expect(blendModes(document, index)).toEqual(['/Saturation']);
    }
    // The white rectangle covers each media box exactly, wherever it starts.
    expect(lastContent(document, 0)).toMatch(/1 1 1 rg[\s\S]*0 0 612 792 re[\s\S]*f/);
    expect(lastContent(document, 1)).toMatch(/0 0 842 595 re/);
    expect(lastContent(document, 2)).toMatch(/-100 50 300 400 re/);
  });

  it('keeps the original text drawing operators untouched', async () => {
    const input = await colorPdf();
    const before = await PDFDocument.load(input);
    const output = await grayOverlay(input);
    const after = await PDFDocument.load(output);
    const fonts = (document: PDFDocument) =>
      document.getPage(0).node.Resources()?.lookup(PDFName.of('Font'), PDFDict)?.keys().length;
    expect(fonts(after)).toBe(fonts(before));
  });

  it('stops when cancelled', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(grayOverlay(await colorPdf(), { signal: controller.signal })).rejects.toThrow();
  });

  it('refuses a file that is not a PDF, in words', async () => {
    await expect(grayOverlay(new TextEncoder().encode('hello'))).rejects.toThrow(
      'That file could not be read as a PDF.',
    );
    await expect(grayOverlay(new Uint8Array(0))).rejects.toThrow('could not be read as a PDF');
  });

  it('handles a long document', async () => {
    const document = await PDFDocument.create();
    for (let i = 0; i < 400; i += 1) document.addPage([200, 200]);
    const output = await PDFDocument.load(await grayOverlay(await document.save()));
    expect(output.getPageCount()).toBe(400);
    expect(blendModes(output, 399)).toEqual(['/Saturation']);
  });
});

describe('outputName', () => {
  it('marks the file as grayscale', () => {
    expect(outputName('Brochure.pdf')).toBe('Brochure-grayscale.pdf');
    expect(outputName('日本語.pdf')).toBe('日本語-grayscale.pdf');
  });
});
