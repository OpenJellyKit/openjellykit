import { PDFDocument, StandardFonts } from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';
import {
  CANVAS_PIXEL_LIMIT,
  openRecompressSession,
  type ImageCodec,
  type ImageWeights,
  type RecompressReport,
} from '@/engines/pdf-recompress';
import { ToolError } from '@/lib/errors';
import type { Readout, ReadoutSection } from '@/lib/readout';
import {
  ALL_PAGES_UP_TO,
  buildSamplePdf,
  checkPageCount,
  chosen,
  describeStep,
  explain,
  HEAVIEST_PAGES,
  IMAGE_LADDER,
  imagesFixed,
  MAX_ATTEMPTS,
  MAX_PAGES,
  MAX_PICTURE_PAGES,
  outputName,
  pagesToList,
  PICTURE_LADDER,
  picturePixels,
  pictureWeights,
  probesFor,
  resultReadout,
  searchAsPictures,
  searchKeepingText,
  share,
  shouldTryPictures,
  targetBytes,
  targetLabel,
  type Outcome,
  type Search,
  type Step,
  type Trial,
} from './logic';
import { defaultValues } from '@/lib/fields';
import { fields, MAX_TARGET_KB } from './options';
import { searchFile } from './search';

/** The size each step makes, made up: lossless, then the seven image steps in ladder order. */
const LOSSLESS = 5000;
const IMAGES = [4000, 3500, 3000, 2500, 2000, 1500, 1000];
const PICTURES = [800, 600, 400];
const ORIGINAL = 6000;

function sizeOf(step: Step, images = IMAGES, pictures = PICTURES): number {
  if (step.kind === 'lossless') return LOSSLESS;
  const sizes = step.kind === 'images' ? images : pictures;
  const size = sizes[step.index];
  if (size === undefined) throw new Error('no such step');
  return size;
}

/** An attempt function over made-up sizes, recording what it was asked for. */
function fakeAttempts(options: { images?: number[]; pictures?: number[]; fixed?: boolean } = {}) {
  const asked: Step[] = [];
  const attempt = vi.fn(async (step: Step): Promise<Trial<string>> => {
    asked.push(step);
    const size = sizeOf(step, options.images, options.pictures);
    return { size, payload: `file:${size}`, fixed: options.fixed && step.kind === 'images' };
  });
  return { asked, attempt };
}

const label = (step: Step) =>
  step.kind === 'lossless' ? 'lossless' : `${step.kind}:${step.index}`;

function textSearch(target: number, extra: Partial<Parameters<typeof searchKeepingText>[0]> = {}) {
  const { asked, attempt } = fakeAttempts();
  return {
    asked,
    attempt,
    run: () =>
      searchKeepingText<string>({
        target,
        originalBytes: ORIGINAL,
        imageCount: 4,
        attempt,
        ...extra,
      } as Parameters<typeof searchKeepingText<string>>[0]),
  };
}

describe('targetBytes', () => {
  it('counts kilobytes of 1024 bytes', () => {
    expect(targetBytes(1024)).toBe(1_048_576);
    expect(targetBytes(100)).toBe(102_400);
    expect(targetBytes(1.5)).toBe(1536);
    expect(targetBytes(MAX_TARGET_KB)).toBe(MAX_TARGET_KB * 1024);
  });

  it('refuses zero, negative, missing and absurd targets in plain words', () => {
    for (const bad of [0, -1, -0.5, Number.NaN, Number.NEGATIVE_INFINITY, 0.0001]) {
      expect(() => targetBytes(bad)).toThrow(
        new ToolError('Enter a target size above zero, in KB.'),
      );
    }
    expect(() => targetBytes('100' as unknown as number)).toThrow(ToolError);
    for (const huge of [MAX_TARGET_KB + 1, 1e15, Number.POSITIVE_INFINITY]) {
      expect(() => targetBytes(huge)).toThrow(ToolError);
    }
    expect(() => targetBytes(1e15)).toThrow(
      'That target is larger than any file this tool can read. Enter a smaller size.',
    );
  });

  it('starts the field at 1 MB, and the field takes every preset target', () => {
    expect(defaultValues(fields)).toEqual({ targetKb: 1024, pictures: false });
    for (const kb of [100, 200, 500, 1024]) {
      expect(kb).toBeGreaterThanOrEqual(fields.targetKb.min ?? 0);
      expect(kb).toBeLessThanOrEqual(fields.targetKb.max ?? 0);
    }
  });
});

describe('the ladders', () => {
  it('only ever get harsher, both in resolution and in quality', () => {
    for (const ladder of [IMAGE_LADDER, PICTURE_LADDER]) {
      for (let index = 1; index < ladder.length; index += 1) {
        const [before, after] = [ladder[index - 1], ladder[index]];
        expect(after?.dpi).toBeLessThanOrEqual(before?.dpi ?? 0);
        expect(after?.quality).toBeLessThan(before?.quality ?? 0);
      }
    }
  });

  it('bound the attempts of a run to six', () => {
    expect(probesFor(7)).toBe(3);
    expect(probesFor(3)).toBe(2);
    expect(probesFor(1)).toBe(1);
    expect(MAX_ATTEMPTS).toBe(6);
  });
});

describe('searchKeepingText', () => {
  it('tries nothing when the original already fits, and says so', async () => {
    for (const target of [ORIGINAL, ORIGINAL + 1, 1e9]) {
      const { attempt, run } = textSearch(target);
      const search = await run();
      expect(search.stop).toBe('already');
      expect(search.attempts).toEqual([]);
      expect(chosen(search)).toBeNull();
      expect(attempt).not.toHaveBeenCalled();
    }
  });

  it('stops after the lossless clean-up when that fits', async () => {
    const { asked, run } = textSearch(LOSSLESS);
    const search = await run();
    expect(asked.map(label)).toEqual(['lossless']);
    expect(search.stop).toBe('fits');
    expect(search.fit).toEqual({
      step: { kind: 'lossless' },
      size: LOSSLESS,
      payload: 'file:5000',
    });
  });

  it('bisects the ladder in a known order and keeps the gentlest step that fits', async () => {
    const { asked, run } = textSearch(2600);
    const search = await run();
    expect(asked.map(label)).toEqual(['lossless', 'images:3', 'images:1', 'images:2']);
    expect(search.fit?.step).toEqual({ kind: 'images', index: 3 });
    expect(search.fit?.size).toBe(2500);
    expect(search.smallest?.size).toBe(2500);
    expect(search.attempts.map((attempt) => attempt.fits)).toEqual([false, true, false, false]);
  });

  it('counts a size exactly at the target as fitting', async () => {
    const { run } = textSearch(2000);
    const search = await run();
    expect(search.fit?.size).toBe(2000);
    expect(search.fit?.step).toEqual({ kind: 'images', index: 4 });
  });

  it('goes to the harshest step only when it must', async () => {
    const { asked, run } = textSearch(1200);
    const search = await run();
    expect(asked.map(label)).toEqual(['lossless', 'images:3', 'images:5', 'images:6']);
    expect(search.fit?.size).toBe(1000);
  });

  it('tries the harshest step before giving up, and keeps the smallest file made', async () => {
    const { asked, run } = textSearch(999);
    const search = await run();
    expect(asked.map(label)).toEqual(['lossless', 'images:3', 'images:5', 'images:6']);
    expect(search.stop).toBe('harshest');
    expect(search.fit).toBeNull();
    expect(search.smallest).toEqual({
      step: { kind: 'images', index: 6 },
      size: 1000,
      payload: 'file:1000',
    });
    expect(chosen(search)?.size).toBe(1000);
  });

  it('finds, for every target, the gentlest fitting step a full scan would, in at most four attempts', async () => {
    for (let target = 0; target <= ORIGINAL + 100; target += 50) {
      const { asked, run } = textSearch(target);
      const search = await run();
      expect(asked.length).toBeLessThanOrEqual(1 + probesFor(IMAGE_LADDER.length));
      if (ORIGINAL <= target) continue;
      const linear: Step[] = [
        { kind: 'lossless' },
        ...IMAGE_LADDER.map((_, index): Step => ({ kind: 'images', index })),
      ];
      const expected = linear.find((step) => sizeOf(step) <= target) ?? null;
      expect(search.fit?.step ?? null).toEqual(expected);
    }
  });

  it('never offers a file over the target as fitting, even when sizes do not fall in order', async () => {
    const images = [4000, 1200, 3800, 2900, 900, 3100, 2500];
    for (let target = 500; target < ORIGINAL; target += 100) {
      const { attempt } = fakeAttempts({ images });
      const search = await searchKeepingText({
        target,
        originalBytes: ORIGINAL,
        imageCount: 1,
        attempt,
      });
      if (search.fit) expect(search.fit.size).toBeLessThanOrEqual(target);
      for (const made of search.attempts) {
        if (made.size < (search.smallest?.size ?? Infinity)) throw new Error('smallest missed');
      }
    }
  });

  it('says a PDF with no images cannot be helped by image work, after the clean-up alone', async () => {
    const { asked, run } = textSearch(1000, { imageCount: 0 });
    const search = await run();
    expect(asked.map(label)).toEqual(['lossless']);
    expect(search.stop).toBe('no-images');
    expect(search.smallest?.size).toBe(LOSSLESS);
  });

  it('stops after one image attempt when no image can change at any setting', async () => {
    const { asked, attempt } = fakeAttempts({ fixed: true, images: IMAGES.map(() => LOSSLESS) });
    const search = await searchKeepingText({
      target: 1000,
      originalBytes: ORIGINAL,
      imageCount: 3,
      attempt,
    });
    expect(asked.map(label)).toEqual(['lossless', 'images:3']);
    expect(search.stop).toBe('images-fixed');
  });

  it('never records a file that is not smaller than the original as the smallest', async () => {
    const attempt = async (): Promise<Trial<string>> => ({ size: ORIGINAL, payload: 'original' });
    const search = await searchKeepingText({
      target: 10,
      originalBytes: ORIGINAL,
      imageCount: 2,
      attempt,
    });
    expect(search.smallest).toBeNull();
    expect(chosen(search)).toBeNull();
  });

  it('stops when cancelled', async () => {
    const controller = new AbortController();
    const { attempt } = fakeAttempts();
    attempt.mockImplementationOnce(async (step) => {
      controller.abort();
      return { size: sizeOf(step), payload: 'x' };
    });
    await expect(
      searchKeepingText({
        target: 10,
        originalBytes: ORIGINAL,
        imageCount: 2,
        attempt,
        signal: controller.signal,
      }),
    ).rejects.toThrow();
    expect(attempt).toHaveBeenCalledTimes(1);
  });
});

describe('searchAsPictures', () => {
  async function missed(target: number): Promise<Search<string>> {
    const { attempt } = fakeAttempts();
    return searchKeepingText({ target, originalBytes: ORIGINAL, imageCount: 2, attempt });
  }

  it('runs only when allowed, nothing gentler fit, and the document is not too long', async () => {
    const search = await missed(500);
    expect(shouldTryPictures(search, false, 3)).toBe(false);
    expect(shouldTryPictures(search, true, 3)).toBe(true);
    expect(shouldTryPictures(search, true, MAX_PICTURE_PAGES + 1)).toBe(false);
    expect(shouldTryPictures(await missed(4000), true, 3)).toBe(false);
    expect(shouldTryPictures(await missed(ORIGINAL), true, 3)).toBe(false);
  });

  it('keeps the gentlest picture setting that fits, within the bound', async () => {
    const search = await missed(500);
    const { asked, attempt } = fakeAttempts();
    await searchAsPictures(search, attempt);
    expect(asked.map(label)).toEqual(['pictures:1', 'pictures:2']);
    expect(search.fit?.step).toEqual({ kind: 'pictures', index: 2 });
    expect(search.stop).toBe('fits');
    expect(search.picturesTried).toBe(true);
    expect(search.attempts.length).toBeLessThanOrEqual(MAX_ATTEMPTS);
  });

  it('reports the smallest when even pictures do not fit, and changes nothing when something fit', async () => {
    const search = await missed(100);
    await searchAsPictures(search, fakeAttempts().attempt);
    expect(search.fit).toBeNull();
    expect(search.stop).toBe('harshest');
    expect(search.smallest?.size).toBe(400);
    expect(search.attempts).toHaveLength(MAX_ATTEMPTS);

    const fitted = await missed(4000);
    const { attempt } = fakeAttempts();
    await searchAsPictures(fitted, attempt);
    expect(attempt).not.toHaveBeenCalled();
    expect(fitted.picturesTried).toBe(false);
  });
});

function report(images: Partial<RecompressReport['images']>): RecompressReport {
  return {
    outcome: 'smaller',
    originalBytes: 10,
    rewrittenBytes: 9,
    pageCount: 1,
    signed: false,
    images: { found: 1, recompressed: 0, downscaled: 0, bytesSaved: 0, skipped: {}, ...images },
    structure: {
      unusedObjects: 0,
      mergedStreams: 0,
      metadata: false,
      thumbnails: 0,
      attachments: 0,
      scripts: 0,
      privateData: 0,
    },
  };
}

describe('imagesFixed', () => {
  it('is true only when no image changed for reasons no setting can alter', () => {
    expect(imagesFixed(report({ skipped: { 'colour-space': 2, encoding: 1 } }))).toBe(true);
    expect(imagesFixed(report({ skipped: { unreadable: 1, mask: 1 } }))).toBe(true);
    expect(imagesFixed(report({ recompressed: 1 }))).toBe(false);
    expect(imagesFixed(report({ skipped: { 'not-smaller': 1 } }))).toBe(false);
    expect(imagesFixed(report({ skipped: { 'too-large': 1 } }))).toBe(false);
  });
});

describe('picturePixels', () => {
  it('draws a page at the resolution asked', () => {
    expect(picturePixels(612, 792, 72)).toEqual({ width: 612, height: 792 });
    expect(picturePixels(612, 792, 110)).toEqual({ width: 935, height: 1210 });
  });

  it('never asks for more than an iPhone canvas holds, and never for nothing', () => {
    const huge = picturePixels(14_400, 14_400, 110);
    expect(huge.width * huge.height).toBeLessThanOrEqual(CANVAS_PIXEL_LIMIT);
    const strip = picturePixels(200_000, 10, 60);
    expect(strip.width).toBeLessThanOrEqual(16_384);
    expect(picturePixels(0, -5, 60)).toEqual({ width: 1, height: 4 });
  });
});

describe('names and labels', () => {
  it('calls a target by the size people use', () => {
    expect(targetLabel(1_048_576)).toBe('1 MB');
    expect(targetLabel(5 * 1_048_576)).toBe('5 MB');
    expect(targetLabel(102_400)).toBe('100 KB');
    expect(targetLabel(1536)).toBe('1.5 KB');
    expect(targetLabel(1_049_600)).toBe('1,025 KB');
  });

  it('names the file by whether it fits, never claiming a target it missed', () => {
    expect(outputName('Scan.PDF', 1_048_576, true)).toBe('Scan-under-1MB.pdf');
    expect(outputName('Scan.pdf', 102_400, false)).toBe('Scan-smallest.pdf');
    expect(outputName('.pdf', 512_000, true)).toBe('document-under-500KB.pdf');
    expect(outputName('Отчёт 📄.pdf', 204_800, true)).toBe('Отчёт 📄-under-200KB.pdf');
  });

  it('describes every step in words', () => {
    expect(describeStep({ kind: 'lossless' })).toBe('Lossless clean-up (no pixel changed)');
    expect(describeStep({ kind: 'images', index: 0 })).toBe('Images at up to 200 DPI, 85% JPEG');
    expect(describeStep({ kind: 'images', index: 6 })).toBe('Images at up to 50 DPI, 30% JPEG');
    expect(describeStep({ kind: 'pictures', index: 1 })).toBe(
      'Pages as pictures at 80 DPI, 50% JPEG',
    );
  });

  it('gives shares that never round a real share to nothing', () => {
    expect(share(0, 0)).toBe('0%');
    expect(share(0, 100)).toBe('0%');
    expect(share(1, 1000)).toBe('<1%');
    expect(share(500, 1000)).toBe('50%');
    expect(share(1000, 1000)).toBe('100%');
  });

  it('explains what a run does, and the cost of pictures when they are allowed', () => {
    expect(explain({ pictures: false }).join(' ')).toMatch(/at most 6 attempts/);
    expect(explain({ pictures: true }).join(' ')).toMatch(/can no longer be selected, searched/);
  });

  it('refuses a document with more pages than it takes', () => {
    expect(() => checkPageCount(MAX_PAGES)).not.toThrow();
    expect(() => checkPageCount(MAX_PAGES + 1)).toThrow(
      'This PDF has 2,001 pages. This tool takes up to 2,000: split it first.',
    );
  });
});

function weights(bytes: number[], shared = 0): ImageWeights {
  return {
    pages: bytes.map((size) => ({ images: size > 0 ? 1 : 0, bytes: size })),
    totalBytes: bytes.reduce((sum, size) => sum + size, 0),
    shared,
  };
}

describe('pagesToList', () => {
  it('lists every page in order when there are few', () => {
    const few = weights(Array.from({ length: ALL_PAGES_UP_TO }, (_, index) => index * 10));
    expect(pagesToList(few)).toEqual(Array.from({ length: ALL_PAGES_UP_TO }, (_, index) => index));
  });

  it('lists the heaviest pages first when there are many, ties in page order', () => {
    const sizes = Array.from({ length: 30 }, (_, index) => (index % 3 === 0 ? 500 : index));
    const listed = pagesToList(weights(sizes));
    expect(listed).toHaveLength(HEAVIEST_PAGES);
    expect(listed.slice(0, 10)).toEqual([0, 3, 6, 9, 12, 15, 18, 21, 24, 27]);
  });
});

/** The text of every section, for loose matching. */
function textOf(readout: Readout): string {
  return [
    readout.summary?.text ?? '',
    ...readout.sections.map((section) => JSON.stringify(section)),
  ].join('\n');
}
function table(
  readout: Readout,
  title: string,
): Extract<ReadoutSection, { kind: 'table' }> | undefined {
  return readout.sections.find(
    (section): section is Extract<ReadoutSection, { kind: 'table' }> =>
      section.kind === 'table' && section.title === title,
  );
}

async function outcomeFor(
  target: number,
  extra: Partial<Outcome> = {},
  options: { imageCount?: number; pictures?: boolean } = {},
): Promise<Outcome> {
  const { attempt } = fakeAttempts();
  const search: Search<unknown> = await searchKeepingText({
    target,
    originalBytes: ORIGINAL,
    imageCount: options.imageCount ?? 4,
    attempt,
  });
  if (options.pictures) await searchAsPictures(search, attempt);
  return {
    search,
    pageCount: 3,
    imageCount: options.imageCount ?? 4,
    signed: false,
    picturesAllowed: options.pictures ?? false,
    before: weights([3000, 1500, 0], 1),
    after: chosen(search) ? weights([1200, 600, 0], 1) : null,
    images: chosen(search)?.step.kind === 'images' ? { recompressed: 3, downscaled: 2 } : null,
    floor: { otherBytes: 400, imageBytes: 600 },
    ...extra,
  };
}

describe('resultReadout', () => {
  it('says plainly when the file already fits, and offers nothing', async () => {
    const readout = resultReadout(await outcomeFor(8000));
    expect(readout.summary).toEqual({
      tone: 'ok',
      text: 'Already under the target: this PDF is 5.86 KB and the target is 7.81 KB. Nothing was changed.',
    });
    expect(textOf(readout)).toMatch(/nothing to download/);
    expect(table(readout, 'Every attempt, in order')).toBeUndefined();
    expect(table(readout, 'Which pages carry the image data')?.columns).toEqual([
      'Page',
      'Images',
      'Size',
      'Share',
    ]);
  });

  it('reports a fit with sizes to the byte, the setting, every attempt and the page weights', async () => {
    const readout = resultReadout(await outcomeFor(2600));
    expect(readout.summary?.tone).toBe('ok');
    expect(readout.summary?.text).toBe(
      'Fits: 5.86 KB became 2.44 KB, under the 2.54 KB target. Gentlest setting that fits: Images at up to 120 DPI, 50% JPEG.',
    );
    const stats = readout.sections[0];
    expect(stats).toMatchObject({
      kind: 'stats',
      stats: [
        { label: 'After', value: '2.44 KB', hint: '2,500 bytes; under the target by 100 B' },
        { label: 'Before', value: '5.86 KB', hint: '6,000 bytes' },
        { label: 'Target', value: '2.54 KB', hint: '2,600 bytes' },
      ],
    });
    expect(textOf(readout)).toMatch(/3 of 4, 2 of them reduced in pixels/);
    expect(textOf(readout)).toMatch(/4 of at most 6/);
    expect(table(readout, 'Every attempt, in order')?.rows).toEqual([
      ['1', 'Lossless clean-up (no pixel changed)', '4.88 KB', 'Over the target'],
      ['2', 'Images at up to 120 DPI, 50% JPEG', '2.44 KB', 'Fits'],
      ['3', 'Images at up to 150 DPI, 75% JPEG', '3.42 KB', 'Over the target'],
      ['4', 'Images at up to 150 DPI, 60% JPEG', '2.93 KB', 'Over the target'],
    ]);
    expect(table(readout, 'Which pages carry the image data')?.rows).toEqual([
      ['1', '1', '2.93 KB', '1.17 KB', '67%'],
      ['2', '1', '1.46 KB', '600 B', '33%'],
      ['3', '0', '0 B', '0 B', '0%'],
    ]);
    expect(textOf(readout)).toMatch(/1 image appears on more than one page/);
    expect(textOf(readout)).not.toMatch(/Target not reached|marked as over/);
  });

  it('refuses to claim a missed target, says how far over and what would go lower', async () => {
    const readout = resultReadout(await outcomeFor(500));
    expect(readout.summary).toEqual({
      tone: 'warn',
      text: 'Target not reached: the smallest this tool could make is 1000 B, still over 500 B.',
    });
    const text = textOf(readout);
    expect(text).toMatch(/1,000 bytes; over the target by 500 B/);
    expect(text).toMatch(/smallest made, and it is over the 500 B target/);
    expect(text).toMatch(/images still take 600 B and everything else 400 B/);
    expect(text).toMatch(/allow turning pages into pictures above and run again/);
    expect(text).toMatch(/splitting the document into parts/);
  });

  it('says when text and fonts alone are over the target', async () => {
    const readout = resultReadout(
      await outcomeFor(300, { floor: { otherBytes: 700, imageBytes: 300 } }),
    );
    expect(textOf(readout)).toMatch(/takes 700 B on its own, more than 300 B: no image setting/);
  });

  it('says a PDF without images cannot be shrunk by image work, and offers nothing larger', async () => {
    const readout = resultReadout(
      await outcomeFor(
        1000,
        { before: weights([0, 0, 0]), floor: { otherBytes: 5000, imageBytes: 0 } },
        { imageCount: 0 },
      ),
    );
    expect(readout.summary?.text).toMatch(
      /^Target not reached: the smallest this tool could make is 4.88 KB/,
    );
    const text = textOf(readout);
    expect(text).toMatch(/no images on its pages/);
    expect(text).not.toMatch(/no image setting can get under/);
    expect(table(readout, 'Which pages carry the image data')).toBeUndefined();
  });

  it('says so when nothing smaller could be made at all', async () => {
    const outcome = await outcomeFor(1000, {}, { imageCount: 0 });
    outcome.search.smallest = null;
    outcome.after = null;
    const readout = resultReadout(outcome);
    expect(readout.summary?.text).toMatch(/nothing smaller was made/);
    expect(readout.sections[0]).toMatchObject({ stats: [{ label: 'Size' }, { label: 'Target' }] });
  });

  it('warns in words when the file offered is pages as pictures', async () => {
    const readout = resultReadout(
      await outcomeFor(700, { after: weights([350, 250, 100]) }, { pictures: true }),
    );
    expect(readout.summary?.tone).toBe('warn');
    expect(readout.summary?.text).toMatch(/^Fits only as pictures/);
    const text = textOf(readout);
    expect(text).toMatch(/text cannot be selected, searched or copied/);
    expect(text).toMatch(/screen readers find nothing to read/);
    expect(text).toMatch(/each page is now a single picture/);
  });

  it('warns about signatures only when a file is offered', async () => {
    const offered = resultReadout(await outcomeFor(2600, { signed: true }));
    expect(textOf(offered)).toMatch(/declares digital signatures/);
    const already = resultReadout(await outcomeFor(8000, { signed: true }));
    expect(textOf(already)).not.toMatch(/declares digital signatures/);
  });

  it('lists only the heaviest pages of a long document, and says so', async () => {
    const before = weights(Array.from({ length: 40 }, (_, index) => index * 100));
    const readout = resultReadout(await outcomeFor(2600, { before, after: before, pageCount: 40 }));
    expect(table(readout, 'Which pages carry the image data')?.rows).toHaveLength(HEAVIEST_PAGES);
    expect(table(readout, 'Which pages carry the image data')?.rows[0]?.[0]).toBe('40');
    expect(textOf(readout)).toMatch(
      /Showing the 10 pages with the most image data, heaviest first, out of 40/,
    );
  });
});

/*
 * The real engine with a stand-in codec: its "JPEG" has true JPEG markers,
 * so the engine's checks apply, and a body whose length follows the pixel
 * count and the quality, as a real encoder's roughly does.
 */
function sizedJpeg(width: number, height: number, length: number): Uint8Array {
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
  for (let component = 1; component <= 3; component += 1) head.push(component, 0x11, 0);
  head.push(0xff, 0xda, 0, 2);
  const jpeg = new Uint8Array(head.length + length + 2);
  jpeg.set(head);
  jpeg.set([0xff, 0xd9], head.length + length);
  return jpeg;
}

const sizedCodec: ImageCodec = {
  async decodeJpeg() {
    throw new Error('the sample stores no JPEG');
  },
  async encodeJpeg(image, quality) {
    return sizedJpeg(
      image.width,
      image.height,
      Math.ceil(image.width * image.height * quality * 0.4),
    );
  },
};

describe('searchFile, on the real engine', () => {
  it('brings the sample under 1 MB with a gentle setting, and the file checks out', async () => {
    const sample = await buildSamplePdf();
    expect(sample.length).toBeGreaterThan(1_048_576);
    const found = await searchFile(sample, 1_048_576, sizedCodec);
    expect(found.pageCount).toBe(3);
    expect(found.imageCount).toBe(2);
    expect(found.before.pages.map((page) => page.images)).toEqual([1, 1, 0]);
    const { fit } = found.search;
    expect(fit?.step.kind).toBe('images');
    expect(fit?.size).toBeLessThanOrEqual(1_048_576);
    expect(fit?.payload.bytes.length).toBe(fit?.size);
    expect((await PDFDocument.load(fit?.payload.bytes ?? new Uint8Array())).getPageCount()).toBe(3);
    expect(fit?.payload.weights.totalBytes).toBeLessThan(found.before.totalBytes);
    expect(found.search.attempts.length).toBeLessThanOrEqual(4);
  });

  it('offers the smallest file it made when the target is out of reach, marked as missed', async () => {
    const sample = await buildSamplePdf();
    const found = await searchFile(sample, 1024, sizedCodec);
    expect(found.search.fit).toBeNull();
    expect(found.search.stop).toBe('harshest');
    expect(found.search.attempts.at(-1)?.step).toEqual({
      kind: 'images',
      index: IMAGE_LADDER.length - 1,
    });
    const smallest = found.search.smallest;
    expect(smallest?.size).toBeLessThan(sample.length);
    expect(found.floor?.otherBytes).toBeGreaterThan(0);
    expect(found.floor && found.floor.otherBytes + found.floor.imageBytes).toBe(smallest?.size);
  });

  it('cleans up a text-only PDF losslessly and says images cannot help', async () => {
    const document = await PDFDocument.create();
    const font = await document.embedFont(StandardFonts.TimesRoman);
    for (let page = 0; page < 4; page += 1) {
      document.addPage([612, 792]).drawText('Ünïcode-free words on a page. '.repeat(40), {
        font,
        size: 10,
        maxWidth: 460,
        x: 72,
        y: 700,
      });
    }
    const input = await document.save({ useObjectStreams: false });
    const found = await searchFile(input, 1024, sizedCodec);
    expect(found.imageCount).toBe(0);
    expect(found.search.stop).toBe('no-images');
    expect(found.search.attempts).toHaveLength(1);
  });

  it('refuses to work on images without a codec, in words', async () => {
    await expect(searchFile(await buildSamplePdf(), 1024, null)).rejects.toThrow(
      'This browser cannot re-encode images in the background',
    );
  });

  it('refuses an encrypted PDF in plain words', async () => {
    const document = await PDFDocument.create();
    document.addPage([100, 100]);
    document.context.trailerInfo.Encrypt = document.context.register(
      document.context.obj({ Filter: 'Standard', V: 4, R: 4 }),
    );
    await expect(searchFile(await document.save(), 1024, sizedCodec)).rejects.toThrow(
      'This PDF is encrypted.',
    );
  });
});

describe('pictureWeights', () => {
  it('gives each page its own picture', () => {
    expect(pictureWeights([300, 200])).toEqual({
      pages: [
        { images: 1, bytes: 300 },
        { images: 1, bytes: 200 },
      ],
      totalBytes: 500,
      shared: 0,
    });
  });
});

describe('searchFile, at the edges, on the real engine', () => {
  it('counts a real file exactly at the target as fitting, and one byte over as not', async () => {
    // The sample with an object nothing uses, so the lossless clean-up has something to drop.
    const document = await PDFDocument.load(await buildSamplePdf());
    document.context.register(document.context.stream(new Uint8Array(40_000).fill(9)));
    const sample = await document.save({ useObjectStreams: false });
    const lossless = (
      await openRecompressSession(sample, {
        structure: { removeThumbnails: true, mergeDuplicates: true },
      }).then((session) => session.run(null))
    ).bytes.length;
    expect(lossless).toBeLessThan(sample.length);

    const exact = await searchFile(sample, lossless, sizedCodec);
    expect(exact.search.fit?.step).toEqual({ kind: 'lossless' });
    expect(exact.search.fit?.payload.bytes.length).toBe(lossless);
    expect(exact.search.attempts).toHaveLength(1);

    const under = await searchFile(sample, lossless - 1, sizedCodec);
    expect(under.search.fit?.step.kind).toBe('images');
    expect(under.search.attempts[0]).toEqual({
      step: { kind: 'lossless' },
      size: lossless,
      fits: false,
    });
  });

  it('tries nothing on a file already at the target, to the byte', async () => {
    const sample = await buildSamplePdf();
    const found = await searchFile(sample, sample.length, sizedCodec);
    expect(found.search.stop).toBe('already');
    expect(found.search.attempts).toHaveLength(0);
    expect(chosen(found.search)).toBeNull();
  });

  it('makes files that only get smaller along the image ladder, so bisection finds what a full scan would', async () => {
    const sample = await buildSamplePdf();
    const session = await openRecompressSession(sample, {
      structure: { removeThumbnails: true, mergeDuplicates: true },
    });
    const sizes: number[] = [];
    for (const setting of IMAGE_LADDER) {
      sizes.push((await session.run({ ...setting, codec: sizedCodec })).bytes.length);
    }
    for (let index = 1; index < sizes.length; index += 1) {
      expect(sizes[index]).toBeLessThanOrEqual(sizes[index - 1] ?? 0);
    }
    for (const size of sizes) {
      const found = await searchFile(sample, size, sizedCodec);
      const gentlest = sizes.findIndex((made) => made <= size);
      expect(found.search.fit?.step).toEqual({ kind: 'images', index: gentlest });
      expect(found.search.fit?.payload.bytes.length).toBeLessThanOrEqual(size);
      expect(found.search.attempts.length).toBeLessThanOrEqual(1 + probesFor(IMAGE_LADDER.length));
    }
  });

  it('never offers a file larger than the original, whatever the target', async () => {
    const sample = await buildSamplePdf();
    for (const target of [1, 10 * 1024, 300 * 1024]) {
      const found = await searchFile(sample, target, sizedCodec);
      for (const found_ of [found.search.fit, found.search.smallest]) {
        if (found_) expect(found_.payload.bytes.length).toBeLessThan(sample.length);
      }
      const offered = chosen(found.search);
      if (offered && !found.search.fit) expect(offered.size).toBeGreaterThan(target);
    }
  });
});
