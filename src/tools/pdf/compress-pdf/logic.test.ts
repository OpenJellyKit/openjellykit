import { zlibSync } from 'fflate';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import {
  recompressPdf,
  type FlattenReport,
  type ImageCodec,
  type RecompressReport,
} from '@/engines/pdf-recompress';
import { defaultValues } from '@/lib/fields';
import type { Readout, ReadoutSection } from '@/lib/readout';
import {
  buildSamplePdf,
  explain,
  flattenPixels,
  flattenReadout,
  LEVELS,
  optimizeReadout,
  outputName,
  percentSaved,
  planFor,
  type OptimizePlan,
} from './logic';
import { fields, type Options } from './options';

const defaults = defaultValues(fields) as Options;
const optionsWith = (changes: Partial<Options>): Options => ({ ...defaults, ...changes });

describe('planFor', () => {
  it('starts at Balanced, keeping thumbnails out and duplicates merged, nothing else removed', () => {
    expect(planFor(defaults)).toEqual({
      kind: 'optimize',
      images: { dpi: 150, quality: 0.72 },
      structure: {
        removeThumbnails: true,
        mergeDuplicates: true,
        removeMetadata: false,
        removePrivateData: false,
        removeAttachments: false,
        removeJavaScript: false,
      },
    });
  });

  it('maps every level to its resolution and quality', () => {
    expect(planFor(optionsWith({ level: 'light' }))).toMatchObject({ images: LEVELS.light });
    expect(planFor(optionsWith({ level: 'strong' }))).toMatchObject({
      images: { dpi: 100, quality: 0.55 },
    });
    expect(planFor(optionsWith({ level: 'lossless' }))).toMatchObject({ images: null });
    expect(planFor(optionsWith({ level: 'custom', dpi: 220, quality: 64 }))).toMatchObject({
      images: { dpi: 220, quality: 0.64 },
    });
  });

  it('passes every removal through', () => {
    const plan = planFor(
      optionsWith({
        removeThumbnails: false,
        mergeDuplicates: false,
        removeMetadata: true,
        removePrivateData: true,
        removeAttachments: true,
        removeJavaScript: true,
      }),
    );
    expect(plan).toMatchObject({
      structure: {
        removeThumbnails: false,
        mergeDuplicates: false,
        removeMetadata: true,
        removePrivateData: true,
        removeAttachments: true,
        removeJavaScript: true,
      },
    });
  });

  it('keeps values from a link inside their ranges', () => {
    expect(planFor(optionsWith({ level: 'custom', dpi: 9000, quality: -4 }))).toMatchObject({
      images: { dpi: 300, quality: 0.1 },
    });
    expect(planFor(optionsWith({ method: 'flatten', dpi: 10, quality: 300 }))).toEqual({
      kind: 'flatten',
      dpi: 50,
      quality: 0.95,
    });
  });

  it('does not let a preset table be changed through a plan', () => {
    const plan = planFor(defaults) as OptimizePlan;
    if (plan.images) plan.images.dpi = 1;
    expect(LEVELS.balanced.dpi).toBe(150);
  });
});

describe('explain', () => {
  it('says what each choice does, and that unsafe images are left alone', () => {
    expect(explain(optionsWith({ level: 'lossless' }))).toEqual([
      expect.stringMatching(/^Lossless rewrites the file without changing a single pixel/),
    ]);
    for (const level of ['light', 'balanced', 'strong'] as const) {
      const lines = explain(optionsWith({ level }));
      expect(lines).toHaveLength(2);
      expect(lines[1]).toMatch(/replaced only when the new one is smaller/);
    }
    expect(explain(optionsWith({ level: 'custom', dpi: 180, quality: 66 }))[0]).toBe(
      'Photos are kept at up to 180 DPI at the size they appear, and re-encoded as JPEG at 66% quality.',
    );
  });

  it('states exactly what flattening loses', () => {
    const [line] = explain(optionsWith({ method: 'flatten' }));
    expect(line).toMatch(/can no longer be selected, searched or copied/);
    expect(line).toMatch(/links, form fields, bookmarks and attachments are lost/);
  });
});

describe('outputName', () => {
  it('adds a suffix and a lower-case extension', () => {
    expect(outputName('Report.PDF')).toBe('Report-compressed.pdf');
    expect(outputName('scan')).toBe('scan-compressed.pdf');
    expect(outputName('été 2024.pdf')).toBe('été 2024-compressed.pdf');
    expect(outputName('.pdf')).toBe('document-compressed.pdf');
  });
});

describe('flattenPixels', () => {
  it('sizes a page at the resolution, rounding up', () => {
    expect(flattenPixels(1, 612, 792, 150)).toEqual({ width: 1275, height: 1650 });
    expect(flattenPixels(1, 0.1, 0.1, 50)).toEqual({ width: 1, height: 1 });
  });

  it('refuses a page larger than a phone can draw, naming it', () => {
    expect(() => flattenPixels(3, 2384, 3370, 300)).toThrow(
      'Page 3 would be 9934 × 14042 pixels at that resolution, more than a browser can draw. Choose a lower resolution.',
    );
    expect(() => flattenPixels(1, 100_000, 10, 50)).toThrow(/Page 1 would be/);
  });
});

describe('percentSaved', () => {
  it('rounds to one decimal and never shows a real saving as zero', () => {
    expect(percentSaved(1000, 577)).toBe('42.3%');
    expect(percentSaved(1000, 0)).toBe('100%');
    expect(percentSaved(1_000_000, 999_999)).toBe('<0.1%');
  });
});

function report(changes: Partial<RecompressReport> = {}): RecompressReport {
  return {
    outcome: 'smaller',
    originalBytes: 4_000_000,
    rewrittenBytes: 1_000_000,
    pageCount: 12,
    signed: false,
    images: {
      found: 5,
      recompressed: 3,
      downscaled: 2,
      bytesSaved: 2_500_000,
      skipped: { 'colour-space': 2 },
    },
    structure: {
      unusedObjects: 14,
      mergedStreams: 1,
      metadata: false,
      thumbnails: 0,
      attachments: 0,
      scripts: 0,
      privateData: 0,
    },
    ...changes,
  };
}

const section = (readout: Readout, kind: ReadoutSection['kind']) =>
  readout.sections.find((item) => item.kind === kind);

describe('optimizeReadout', () => {
  const plan = planFor(defaults) as OptimizePlan;

  it('reports measured sizes and splits the saving between images and the rest', () => {
    const readout = optimizeReadout(report(), plan);
    expect(readout.summary).toEqual({ tone: 'ok', text: '75% smaller: 2.86 MB saved.' });
    expect(section(readout, 'stats')).toMatchObject({
      stats: [
        { label: 'After', value: '977 KB', hint: '12 pages, reopened and counted' },
        { label: 'Before', value: '3.81 MB' },
        { label: 'Saved', value: '75%' },
      ],
    });
    expect(section(readout, 'rows')).toMatchObject({
      rows: [
        { label: 'Images re-encoded', value: '3, of which 2 reduced in size' },
        { label: 'Saved in images', value: '2.38 MB' },
        { label: 'Saved by structure and clean-up', value: '488 KB' },
        { label: 'Unused objects dropped', value: '14' },
        { label: 'Duplicate copies merged', value: '1' },
      ],
    });
    expect(section(readout, 'table')).toMatchObject({
      rows: [['Colour space kept as is (CMYK, indexed, spot colours, Lab)', '2']],
    });
  });

  it('says plainly when the original is kept, and shows no sizes then', () => {
    const notSmaller = optimizeReadout(
      report({ outcome: 'not-smaller', rewrittenBytes: 4_100_000 }),
      plan,
    );
    expect(notSmaller.summary?.tone).toBe('warn');
    expect(notSmaller.summary?.text).toMatch(/^This PDF is already compact/);
    expect(section(notSmaller, 'stats')).toBeUndefined();
    const failed = optimizeReadout(report({ outcome: 'check-failed' }), plan);
    expect(failed.summary?.text).toMatch(/did not reopen with the same number of pages/);
  });

  it('does not list removals or savings for a rewrite that was thrown away', () => {
    const structure = { ...report().structure, metadata: true, scripts: 2 };
    for (const outcome of ['not-smaller', 'check-failed'] as const) {
      const readout = optimizeReadout(report({ outcome, structure }), plan);
      expect(section(readout, 'rows')).toBeUndefined();
    }
  });

  it('lists removals that happened', () => {
    const readout = optimizeReadout(
      report({
        structure: {
          unusedObjects: 0,
          mergedStreams: 0,
          metadata: true,
          thumbnails: 3,
          attachments: 1,
          scripts: 2,
          privateData: 1_200,
        },
      }),
      plan,
    );
    const rows = section(readout, 'rows');
    expect(rows?.kind === 'rows' ? rows.rows.map((row) => [row.label, row.value]) : []).toEqual([
      ['Images re-encoded', '3, of which 2 reduced in size'],
      ['Saved in images', '2.38 MB'],
      ['Saved by structure and clean-up', '488 KB'],
      ['Page thumbnails removed', '3'],
      ['Attachments removed', '1'],
      ['Scripts removed', '2'],
      ['Editing data removed', '1,200'],
      ['Metadata', 'Removed'],
    ]);
  });

  it('explains untouched images under Lossless and when there are none', () => {
    const lossless = planFor(optionsWith({ level: 'lossless' })) as OptimizePlan;
    const readout = optimizeReadout(
      report({ images: { found: 1, recompressed: 0, downscaled: 0, bytesSaved: 0, skipped: {} } }),
      lossless,
    );
    expect(section(readout, 'note')).toEqual({
      kind: 'note',
      tone: 'info',
      text: '1 image left untouched: Lossless does not re-encode images.',
    });
    const none = optimizeReadout(
      report({ images: { found: 0, recompressed: 0, downscaled: 0, bytesSaved: 0, skipped: {} } }),
      plan,
    );
    expect(section(none, 'note')).toMatchObject({ text: 'No images were found on the pages.' });
  });

  it('warns that a rewrite invalidates digital signatures', () => {
    const readout = optimizeReadout(report({ signed: true }), plan);
    expect(readout.sections.at(-1)).toMatchObject({
      tone: 'warn',
      text: expect.stringMatching(/makes them invalid/),
    });
  });
});

describe('flattenReadout', () => {
  const flat: FlattenReport = {
    outcome: 'smaller',
    originalBytes: 2000,
    rewrittenBytes: 1000,
    pageCount: 2,
  };

  it('reports sizes and what was lost', () => {
    const readout = flattenReadout(flat, false);
    expect(readout.summary?.text).toBe('50% smaller: 1000 B saved.');
    expect(readout.sections.filter((item) => item.kind === 'note')).toEqual([
      expect.objectContaining({ text: expect.stringMatching(/no longer be selected or searched/) }),
    ]);
    expect(flattenReadout(flat, true).sections.at(-1)).toMatchObject({
      text: expect.stringMatching(/digital signatures/),
    });
  });

  it('keeps the original when flattening does not help', () => {
    const readout = flattenReadout(
      { ...flat, outcome: 'not-smaller', rewrittenBytes: 3000 },
      false,
    );
    expect(readout.summary?.tone).toBe('warn');
    expect(readout.sections).toEqual([]);
  });
});

describe('the sample', () => {
  /** A codec that writes a tiny valid-looking JPEG: enough to see the photo replaced. */
  const codec: ImageCodec = {
    decodeJpeg: () => Promise.reject(new Error('not used')),
    encodeJpeg: async (image) => {
      const { width, height } = image;
      const head = [
        0xff,
        0xd8,
        0xff,
        0xc0,
        0,
        17,
        8,
        height >> 8,
        height & 0xff,
        width >> 8,
        width & 0xff,
        3,
      ];
      return new Uint8Array([
        ...head,
        1,
        0x11,
        0,
        2,
        0x11,
        0,
        3,
        0x11,
        0,
        0xff,
        0xda,
        0,
        2,
        ...zlibSync(new Uint8Array(64)),
        0xff,
        0xd9,
      ]);
    },
  };

  it('is a two-page PDF whose photo is far larger than it is printed', async () => {
    const data = await buildSamplePdf();
    const document = await PDFDocument.load(data);
    expect(document.getPageCount()).toBe(2);
    expect(document.getTitle()).toBe('Site survey: north field');
    expect(data.length).toBeGreaterThan(1_000_000);

    const { report: done } = await recompressPdf(data, { images: { ...LEVELS.balanced, codec } });
    expect(done.outcome).toBe('smaller');
    expect(done.images).toMatchObject({ found: 1, recompressed: 1, downscaled: 1 });
    expect(done.rewrittenBytes).toBeLessThan(data.length / 10);
  });
});
