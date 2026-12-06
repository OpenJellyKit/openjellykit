import { PDFArray, PDFDocument, PDFName, PDFNumber, degrees } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { intersect, normalizeRotate, readGeometry } from './index';

/** A PDF from object bodies; object 1 is the catalog. pdf-lib reads the objects, not the table. */
function rawPdf(objects: string[]): Uint8Array {
  let text = '%PDF-1.7\n';
  const offsets: number[] = [];
  objects.forEach((body, index) => {
    offsets.push(text.length);
    text += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = text.length;
  text += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) text += `${String(offset).padStart(10, '0')} 00000 n \n`;
  text += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(text);
}

/** A page tree `depth` levels deep: objects 2.. are the nodes, then one page. */
function chain(depth: number, kidsOf: (next: number) => string): Uint8Array {
  const leaf = depth + 2;
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>'];
  for (let level = 0; level < depth; level += 1) {
    const self = level + 2;
    const parent = level === 0 ? '' : `/Parent ${self - 1} 0 R`;
    objects.push(`<< /Type /Pages ${parent} /Kids [${kidsOf(self + 1)}] /Count 1 >>`);
  }
  objects.push(`<< /Type /Page /Parent ${leaf - 1} 0 R /MediaBox [0 0 100 200] >>`);
  return rawPdf(objects);
}

async function refusal(promise: Promise<unknown>): Promise<ToolError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ToolError) return error;
    throw error;
  }
  throw new Error('expected a ToolError');
}

describe('intersect', () => {
  it('gives the overlap of two boxes', () => {
    expect(
      intersect({ x: 0, y: 0, width: 100, height: 100 }, { x: 50, y: -10, width: 100, height: 50 }),
    ).toEqual({ x: 50, y: 0, width: 50, height: 40 });
  });

  it('gives null when boxes only touch or are apart', () => {
    expect(
      intersect({ x: 0, y: 0, width: 10, height: 10 }, { x: 10, y: 0, width: 10, height: 10 }),
    ).toBeNull();
    expect(
      intersect({ x: 0, y: 0, width: 10, height: 10 }, { x: 50, y: 50, width: 1, height: 1 }),
    ).toBeNull();
  });
});

describe('normalizeRotate', () => {
  it('keeps multiples of 90 in 0 to 270 and ignores anything else', () => {
    expect(normalizeRotate(0)).toBe(0);
    expect(normalizeRotate(90)).toBe(90);
    expect(normalizeRotate(-90)).toBe(270);
    expect(normalizeRotate(450)).toBe(90);
    expect(normalizeRotate(720)).toBe(0);
    expect(normalizeRotate(45)).toBe(0);
    expect(normalizeRotate(90.5)).toBe(0);
    expect(normalizeRotate(Number.NaN)).toBe(0);
  });
});

describe('readGeometry', () => {
  it('reads sizes, boxes and rotation', async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage([595.28, 841.89]);
    const second = pdf.addPage([612, 792]);
    second.setRotation(degrees(90));
    second.setCropBox(36, 36, 540, 720);
    second.setTrimBox(18, 18, 576, 756);
    second.setBleedBox(9, 9, 594, 774);
    second.setArtBox(72, 72, 100, 100);
    const result = await readGeometry(await pdf.save());
    expect(result.encrypted).toBe(false);
    expect(result.pages).toHaveLength(2);
    const [first, rotated] = result.pages;
    expect(first).toEqual({
      number: 1,
      rotation: 0,
      userUnit: 1,
      media: { x: 0, y: 0, width: 595.28, height: 841.89 },
      crop: { x: 0, y: 0, width: 595.28, height: 841.89 },
      cropSet: false,
      bleed: null,
      trim: null,
      art: null,
      width: 595.28,
      height: 841.89,
    });
    expect(rotated).toMatchObject({
      number: 2,
      rotation: 90,
      crop: { x: 36, y: 36, width: 540, height: 720 },
      cropSet: true,
      trim: { x: 18, y: 18, width: 576, height: 756 },
      bleed: { x: 9, y: 9, width: 594, height: 774 },
      art: { x: 72, y: 72, width: 100, height: 100 },
      // The crop box, turned a quarter.
      width: 720,
      height: 540,
    });
  });

  it('clips boxes to the media box and normalises reversed corners', async () => {
    const pdf = await PDFDocument.create();
    const page = pdf.addPage([200, 100]);
    page.node.set(PDFName.of('CropBox'), pdf.context.obj([250, 150, -50, 50]));
    page.node.set(PDFName.of('TrimBox'), pdf.context.obj([300, 300, 400, 400]));
    const [geometry] = (await readGeometry(await pdf.save())).pages;
    expect(geometry?.crop).toEqual({ x: 0, y: 50, width: 200, height: 50 });
    // A trim box entirely off the sheet is no box at all.
    expect(geometry?.trim).toBeNull();
  });

  it('reads attributes inherited from the page tree', async () => {
    const pdf = await PDFDocument.create();
    const page = pdf.addPage([100, 100]);
    page.node.delete(PDFName.of('MediaBox'));
    const tree = pdf.catalog.Pages();
    tree.set(PDFName.of('MediaBox'), pdf.context.obj([0, 0, 842, 595]));
    tree.set(PDFName.of('Rotate'), PDFNumber.of(-90));
    const [geometry] = (await readGeometry(await pdf.save())).pages;
    expect(geometry).toMatchObject({
      media: { x: 0, y: 0, width: 842, height: 595 },
      rotation: 270,
      width: 595,
      height: 842,
    });
  });

  it('applies the user unit', async () => {
    const pdf = await PDFDocument.create();
    const page = pdf.addPage([1000, 500]);
    page.node.set(PDFName.of('UserUnit'), PDFNumber.of(2.5));
    const [geometry] = (await readGeometry(await pdf.save())).pages;
    expect(geometry).toMatchObject({ userUnit: 2.5, width: 2500, height: 1250 });
  });

  it('assumes US Letter for a page with no usable media box', async () => {
    const pdf = await PDFDocument.create();
    const page = pdf.addPage([100, 100]);
    page.node.set(PDFName.of('MediaBox'), PDFArray.withContext(pdf.context));
    const [geometry] = (await readGeometry(await pdf.save())).pages;
    expect(geometry).toMatchObject({ width: 612, height: 792 });
  });

  it('reads a file that declares encryption, and says so', async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage([300, 400]);
    pdf.context.trailerInfo.Encrypt = pdf.context.register(
      pdf.context.obj({ Filter: 'Standard', V: 2, R: 3 }),
    );
    const result = await readGeometry(await pdf.save());
    expect(result.encrypted).toBe(true);
    expect(result.pages[0]).toMatchObject({ width: 300, height: 400 });
  });

  it('refuses a file that is not a PDF', async () => {
    const error = await refusal(readGeometry(new TextEncoder().encode('Ceci n’est pas un PDF')));
    expect(error.message).toBe('This file could not be read as a PDF.');
    expect(error.detail).toBe('It may be damaged, or not a PDF at all.');
    expect((await refusal(readGeometry(new Uint8Array()))).message).toBe(
      'This file could not be read as a PDF.',
    );
  });

  it('refuses a PDF with no pages', async () => {
    const pdf = await PDFDocument.create();
    expect((await refusal(readGeometry(await pdf.save({ addDefaultPage: false })))).message).toBe(
      'This PDF has no pages.',
    );
  });

  it('reads thousands of pages and honours a cancelled signal', async () => {
    const pdf = await PDFDocument.create();
    for (let index = 0; index < 3000; index += 1) pdf.addPage([100 + (index % 7), 200]);
    const data = await pdf.save();
    const result = await readGeometry(data);
    expect(result.pages).toHaveLength(3000);
    expect(result.pages[2999]).toMatchObject({ number: 3000, width: 100 + (2999 % 7) });
    const controller = new AbortController();
    controller.abort();
    await expect(readGeometry(data, { signal: controller.signal })).rejects.toThrow();
  });

  it('enters a page-tree node listed more than once only once', async () => {
    // Each node lists the next twice: followed blindly, 30 levels name 2^30 pages.
    const result = await readGeometry(chain(30, (next) => `${next} 0 R ${next} 0 R`));
    expect(result.pages).toHaveLength(2);
    expect(result.pages[1]).toMatchObject({ number: 2, width: 100, height: 200 });
  });

  it('reads a tree that lists its own ancestor, and one ten thousand levels deep', async () => {
    const cycle = rawPdf([
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R 2 0 R] /Count 2 /MediaBox [0 0 300 400] >>',
      '<< /Type /Page /Parent 2 0 R >>',
    ]);
    expect((await readGeometry(cycle)).pages).toMatchObject([{ width: 300, height: 400 }]);
    const deep = await readGeometry(chain(10_000, (next) => `${next} 0 R`));
    expect(deep.pages).toMatchObject([{ number: 1, width: 100, height: 200 }]);
  });

  it('inherits from an ancestor however far up the tree it is', async () => {
    const objects = ['<< /Type /Catalog /Pages 2 0 R >>'];
    for (let node = 2; node < 152; node += 1) {
      const parent = node === 2 ? '/MediaBox [0 0 333 444] /Rotate 90' : `/Parent ${node - 1} 0 R`;
      objects.push(`<< /Type /Pages ${parent} /Kids [${node + 1} 0 R ${node + 1} 0 R] /Count 2 >>`);
    }
    objects.push('<< /Type /Page /Parent 151 0 R >>');
    const result = await readGeometry(rawPdf(objects));
    expect(result.pages).toHaveLength(2);
    expect(result.pages[1]).toMatchObject({ width: 444, height: 333, rotation: 90 });
  });

  it('still counts a page that the tree lists twice, as readers show it', async () => {
    const twice = rawPdf([
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R 3 0 R] /Count 2 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 50 60] >>',
    ]);
    expect((await readGeometry(twice)).pages).toHaveLength(2);
  });

  it('handles malformed /Pages and non-array /Kids without throwing raw parser errors', async () => {
    const badKids = rawPdf([
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids /NotAnArray /Count 1 >>',
    ]);
    expect((await refusal(readGeometry(badKids))).message).toBe('This PDF has no pages.');

    const missingPages = rawPdf(['<< /Type /Catalog >>']);
    expect((await refusal(readGeometry(missingPages))).message).toBe('This PDF has no pages.');
  });
});
