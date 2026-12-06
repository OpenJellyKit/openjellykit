import {
  CANVAS_PIXEL_LIMIT,
  type ImageWeights,
  type RecompressReport,
} from '@/engines/pdf-recompress';
import { ToolError } from '@/lib/errors';
import { formatBytes } from '@/lib/format';
import { withSuffix } from '@/lib/files';
import type { Readout, ReadoutRow, ReadoutSection } from '@/lib/readout';
import { code } from '@/lib/strings';
import { MAX_TARGET_KB } from './options';
import { s } from './strings';

/*
 * The search for a target size, as pure logic. Whatever makes a file (the
 * engine in a worker, or pages drawn as pictures) is passed in as `attempt`,
 * so the order of the steps, the stopping rule and the number of attempts are
 * tested here with sizes made up for the purpose.
 */

/** Bytes in a KB, as the target field counts them. */
export const KB = 1024;
/** Pages this tool takes at all: counted from inside the file, after it opens. */
export const MAX_PAGES = 2000;
/** Pages it will draw as pictures: every attempt draws every page once. */
export const MAX_PICTURE_PAGES = 500;
/** Pages listed in the weight table before it keeps to the heaviest. */
export const ALL_PAGES_UP_TO = 12;
/** Pages listed when there are more than `ALL_PAGES_UP_TO`. */
export const HEAVIEST_PAGES = 10;

/** Resolution kept at the size each image is drawn, and JPEG quality from 0 to 1. */
export type Setting = { dpi: number; quality: number };

/**
 * Image settings from gentlest to harshest. Both figures only ever fall, so
 * the file only ever gets smaller (or stays the same) along the ladder.
 */
export const IMAGE_LADDER: readonly Setting[] = [
  { dpi: 200, quality: 0.85 },
  { dpi: 150, quality: 0.75 },
  { dpi: 150, quality: 0.6 },
  { dpi: 120, quality: 0.5 },
  { dpi: 96, quality: 0.45 },
  { dpi: 72, quality: 0.4 },
  { dpi: 50, quality: 0.3 },
];

/** Settings for drawing whole pages as pictures, gentlest first. Used only when allowed. */
export const PICTURE_LADDER: readonly Setting[] = [
  { dpi: 110, quality: 0.6 },
  { dpi: 80, quality: 0.5 },
  { dpi: 60, quality: 0.4 },
];

/** Probes a search for the gentlest fitting step among `count` steps makes, at most. */
export function probesFor(count: number): number {
  return Math.ceil(Math.log2(count + 1));
}

/** Every attempt one run can make: lossless clean-up, the image ladder, the picture ladder. */
export const MAX_ATTEMPTS = 1 + probesFor(IMAGE_LADDER.length) + probesFor(PICTURE_LADDER.length);

export type Step =
  { kind: 'lossless' } | { kind: 'images'; index: number } | { kind: 'pictures'; index: number };

/** A made file, as the search sees it. `fixed`: no other image setting could change it. */
export type Trial<T> = { size: number; payload: T; fixed?: boolean };

export type Attempt = { step: Step; size: number; fits: boolean };
export type Found<T> = { step: Step; size: number; payload: T };

/**
 * Why the search stopped. `fits`: a step fits. `already`: the original fits,
 * nothing was tried. `no-images`: nothing on the pages is an image.
 * `images-fixed`: there are images, but none this tool can re-encode.
 * `harshest`: the harshest image setting was tried and did not fit.
 */
export type Stop = 'already' | 'fits' | 'no-images' | 'images-fixed' | 'harshest';

export type Search<T> = {
  target: number;
  originalBytes: number;
  attempts: Attempt[];
  /** The gentlest step that fits. */
  fit: Found<T> | null;
  /** The smallest file made that is smaller than the original. */
  smallest: Found<T> | null;
  stop: Stop;
  /** Whether pages were drawn as pictures. */
  picturesTried: boolean;
};

/** The target in bytes. Refuses what no file could be measured against. */
export function targetBytes(targetKb: number): number {
  if (typeof targetKb !== 'number' || !Number.isFinite(targetKb) || targetKb <= 0) {
    throw new ToolError(s.targetInvalid);
  }
  if (targetKb > MAX_TARGET_KB) throw new ToolError(s.targetTooLarge);
  const bytes = Math.floor(targetKb * KB);
  if (bytes < 1) throw new ToolError(s.targetInvalid);
  return bytes;
}

/** Refuses a document with more pages than this tool takes. */
export function checkPageCount(pageCount: number): void {
  if (pageCount > MAX_PAGES) throw new ToolError(s.tooManyPages(pageCount, MAX_PAGES));
}

/** Lossless first, then the image ladder in order, then pictures: lower is gentler. */
function rank(step: Step): number {
  if (step.kind === 'lossless') return 0;
  if (step.kind === 'images') return 1 + step.index;
  return 1 + IMAGE_LADDER.length + step.index;
}

function settingOf(step: Step): Setting | null {
  if (step.kind === 'images') return IMAGE_LADDER[step.index] ?? null;
  if (step.kind === 'pictures') return PICTURE_LADDER[step.index] ?? null;
  return null;
}

function record<T>(search: Search<T>, step: Step, trial: Trial<T>): boolean {
  const fits = trial.size <= search.target;
  search.attempts.push({ step, size: trial.size, fits });
  const found = { step, size: trial.size, payload: trial.payload };
  if (fits && (!search.fit || rank(step) < rank(search.fit.step))) search.fit = found;
  if (
    trial.size < search.originalBytes &&
    (!search.smallest || trial.size < search.smallest.size)
  ) {
    search.smallest = found;
  }
  return fits;
}

/**
 * The gentlest of `count` steps that fits, by bisection: it assumes a step
 * that fits means every harsher step fits too, which holds because both
 * resolution and quality only fall along a ladder. When nothing fits, the
 * harshest step is always among those tried. Stops early when a trial says
 * no other step could change anything.
 */
async function bisect<T>(
  search: Search<T>,
  count: number,
  make: (index: number) => Step,
  attempt: (step: Step) => Promise<Trial<T>>,
  signal?: AbortSignal,
): Promise<'fits' | 'fixed' | 'none'> {
  let low = 0;
  let high = count;
  let found = false;
  while (low < high) {
    signal?.throwIfAborted();
    const middle = Math.floor((low + high) / 2);
    const step = make(middle);
    const trial = await attempt(step);
    if (record(search, step, trial)) {
      found = true;
      high = middle;
    } else {
      low = middle + 1;
    }
    if (trial.fixed) return found ? 'fits' : 'fixed';
  }
  return found ? 'fits' : 'none';
}

/**
 * The search that keeps text as text: nothing when the original already
 * fits; otherwise lossless clean-up, then the image ladder. At most
 * `1 + probesFor(IMAGE_LADDER.length)` attempts.
 */
export async function searchKeepingText<T>(input: {
  target: number;
  originalBytes: number;
  /** Distinct images the pages paint. */
  imageCount: number;
  attempt: (step: Step) => Promise<Trial<T>>;
  signal?: AbortSignal;
}): Promise<Search<T>> {
  const { target, originalBytes, imageCount, attempt, signal } = input;
  const search: Search<T> = {
    target,
    originalBytes,
    attempts: [],
    fit: null,
    smallest: null,
    stop: 'already',
    picturesTried: false,
  };
  if (originalBytes <= target) return search;

  const lossless: Step = { kind: 'lossless' };
  if (record(search, lossless, await attempt(lossless))) {
    search.stop = 'fits';
    return search;
  }
  if (imageCount === 0) {
    search.stop = 'no-images';
    return search;
  }
  const outcome = await bisect(
    search,
    IMAGE_LADDER.length,
    (index) => ({ kind: 'images', index }),
    attempt,
    signal,
  );
  search.stop = outcome === 'fits' ? 'fits' : outcome === 'fixed' ? 'images-fixed' : 'harshest';
  return search;
}

/** Whether the last resort, pages as pictures, should run after a text-keeping search. */
export function shouldTryPictures(
  search: Search<unknown>,
  allowed: boolean,
  pageCount: number,
): boolean {
  return allowed && !search.fit && search.stop !== 'already' && pageCount <= MAX_PICTURE_PAGES;
}

/**
 * The last resort, run only when the person allowed it and nothing else fit:
 * the picture ladder, recorded into the same search. At most
 * `probesFor(PICTURE_LADDER.length)` attempts. A picture file that fits wins
 * only because nothing gentler did.
 */
export async function searchAsPictures<T>(
  search: Search<T>,
  attempt: (step: Step) => Promise<Trial<T>>,
  signal?: AbortSignal,
): Promise<Search<T>> {
  if (search.fit || search.stop === 'already') return search;
  search.picturesTried = true;
  const outcome = await bisect(
    search,
    PICTURE_LADDER.length,
    (index) => ({ kind: 'pictures', index }),
    attempt,
    signal,
  );
  if (outcome === 'fits') search.stop = 'fits';
  return search;
}

/** The file to offer: the gentlest that fits, otherwise the smallest made. */
export function chosen<T>(search: Search<T>): Found<T> | null {
  return search.fit ?? search.smallest;
}

/**
 * Whether an image attempt could come out differently at another setting.
 * Images left for reasons that do not depend on the setting (their colour
 * space, encoding, masks, data that does not decode) stay as they are at every
 * step of the ladder.
 */
export function imagesFixed(report: RecompressReport): boolean {
  const { recompressed, skipped } = report.images;
  return recompressed === 0 && !skipped['not-smaller'] && !skipped['too-large'];
}

/**
 * Pixel size of a page of `width` x `height` points drawn at `dpi`, made
 * smaller where needed so that it never exceeds what iPhones can draw.
 */
export function picturePixels(
  width: number,
  height: number,
  dpi: number,
): { width: number; height: number } {
  const wide = Math.max(1, Math.abs(width));
  const high = Math.max(1, Math.abs(height));
  const fit = Math.min(
    1,
    (16_384 * 72) / (wide * dpi),
    (16_384 * 72) / (high * dpi),
    Math.sqrt(CANVAS_PIXEL_LIMIT / (((wide * dpi) / 72) * ((high * dpi) / 72))),
  );
  // The small allowance keeps 612 x 110 / 72 = 935 from flooring to 934.
  const side = (points: number) =>
    Math.max(1, Math.min(16_384, Math.floor(((points * dpi) / 72) * fit + 1e-6)));
  return { width: side(wide), height: side(high) };
}

/** Weights of a file whose every page is one picture: each page carries its own JPEG. */
export function pictureWeights(sizes: readonly number[]): ImageWeights {
  return {
    pages: sizes.map((bytes) => ({ images: 1, bytes })),
    totalBytes: sizes.reduce((sum, bytes) => sum + bytes, 0),
    shared: 0,
  };
}

/** "1 MB" for whole megabytes, "100 KB" otherwise: the size a target is called by. */
export function targetLabel(target: number): string {
  if (target >= KB * KB && target % (KB * KB) === 0) return s.sizeMb(target / (KB * KB));
  return s.sizeKb(Math.round((target / KB) * 100) / 100);
}

/** "Scan.PDF" -> "Scan-under-1MB.pdf" when it fits, "Scan-smallest.pdf" when it does not. */
export function outputName(name: string, target: number, fits: boolean): string {
  const base = name.replace(/\.pdf$/i, '') || code`document`;
  const label = targetLabel(target).replace(/\s+/g, '');
  return withSuffix(`${base}.pdf`, fits ? s.suffixUnder(label) : s.suffixSmallest);
}

/** Plain words for a step and its setting. */
export function describeStep(step: Step): string {
  const setting = settingOf(step);
  if (step.kind === 'lossless' || !setting) return s.stepLossless;
  const quality = Math.round(setting.quality * 100);
  return step.kind === 'images'
    ? s.stepImages(setting.dpi, quality)
    : s.stepPictures(setting.dpi, quality);
}

/** "41%", "<1%" for a share that is not zero, "0%". */
export function share(part: number, whole: number): string {
  if (whole <= 0 || part <= 0) return code`0%`;
  const percent = (part / whole) * 100;
  if (percent < 1) return code`<1%`;
  return code`${Math.round(percent)}%`;
}

const exact = (bytes: number) => s.exactBytes(bytes.toLocaleString('en'));

/** Everything the result is built from, all of it measured. */
export type Outcome = {
  search: Search<unknown>;
  pageCount: number;
  imageCount: number;
  signed: boolean;
  picturesAllowed: boolean;
  /** Image data per page in the original file. */
  before: ImageWeights;
  /** Image data per page in the file offered, if one is. */
  after: ImageWeights | null;
  /** Of the file offered, when it came from the image ladder: images re-encoded and reduced. */
  images: { recompressed: number; downscaled: number } | null;
  /** Measured on the smallest text-keeping file made: what is not image data. */
  floor: { otherBytes: number; imageBytes: number } | null;
};

function summaryOf(outcome: Outcome): NonNullable<Readout['summary']> {
  const { search } = outcome;
  const target = formatBytes(search.target);
  const before = formatBytes(search.originalBytes);
  if (search.stop === 'already') {
    return { tone: 'ok', text: s.alreadyUnder(before, target) };
  }
  const offered = chosen(search);
  if (search.fit) {
    const after = formatBytes(search.fit.size);
    const { step } = search.fit;
    if (step.kind === 'lossless') return { tone: 'ok', text: s.metLossless(before, after, target) };
    if (step.kind === 'images') {
      return { tone: 'ok', text: s.metImages(before, after, target, describeStep(step)) };
    }
    return { tone: 'warn', text: s.metPictures(before, after, target, describeStep(step)) };
  }
  if (offered) {
    return { tone: 'warn', text: s.missed(target, formatBytes(offered.size)) };
  }
  return { tone: 'warn', text: s.missedNothing(target, before) };
}

function sizesSection(outcome: Outcome): ReadoutSection {
  const { search } = outcome;
  const offered = chosen(search);
  const after = offered?.size ?? search.originalBytes;
  const difference = after - search.target;
  return {
    kind: 'stats',
    stats: [
      {
        label: offered ? s.after : s.size,
        value: formatBytes(after),
        hint:
          difference <= 0
            ? s.underBy(formatBytes(-difference), exact(after))
            : s.overBy(formatBytes(difference), exact(after)),
      },
      ...(offered
        ? [
            {
              label: s.before,
              value: formatBytes(search.originalBytes),
              hint: exact(search.originalBytes),
            },
          ]
        : []),
      { label: s.target, value: formatBytes(search.target), hint: exact(search.target) },
    ],
  };
}

function howSection(outcome: Outcome): ReadoutSection | null {
  const { search, images } = outcome;
  const rows: ReadoutRow[] = [];
  const offered = chosen(search);
  if (offered) rows.push({ label: s.settingUsed, value: describeStep(offered.step) });
  if (images && offered?.step.kind === 'images') {
    rows.push({
      label: s.imagesRecompressed,
      value: s.imagesRecompressedValue(images.recompressed, outcome.imageCount, images.downscaled),
    });
  }
  rows.push({ label: s.pages, value: outcome.pageCount.toLocaleString('en') });
  rows.push({ label: s.attempts, value: s.attemptsValue(search.attempts.length, MAX_ATTEMPTS) });
  return rows.length > 0 ? { kind: 'rows', title: s.howTitle, rows } : null;
}

function attemptsSection(search: Search<unknown>): ReadoutSection | null {
  if (search.attempts.length === 0) return null;
  return {
    kind: 'table',
    title: s.attemptsTitle,
    columns: [s.colAttempt, s.colSetting, s.colSize, s.colResult],
    numeric: [0, 2],
    rows: search.attempts.map((attempt, index) => [
      String(index + 1),
      describeStep(attempt.step),
      formatBytes(attempt.size),
      attempt.fits
        ? s.resultFits
        : attempt.size >= search.originalBytes
          ? s.resultNotSmaller
          : s.resultOver,
    ]),
  };
}

/** The pages to list: all of them in order, or the heaviest first when there are many. */
export function pagesToList(before: ImageWeights): number[] {
  const indexes = before.pages.map((_, index) => index);
  if (indexes.length <= ALL_PAGES_UP_TO) return indexes;
  return indexes
    .sort((a, b) => (before.pages[b]?.bytes ?? 0) - (before.pages[a]?.bytes ?? 0) || a - b)
    .slice(0, HEAVIEST_PAGES);
}

function weightSections(outcome: Outcome): ReadoutSection[] {
  const { before, after } = outcome;
  if (before.totalBytes === 0) return [];
  const listed = pagesToList(before);
  const columns = after
    ? [s.colPage, s.colImages, s.colBefore, s.colAfter, s.colShare]
    : [s.colPage, s.colImages, s.colSize, s.colShare];
  const rows = listed.map((index) => {
    const page = before.pages[index] ?? { images: 0, bytes: 0 };
    const cells = [String(index + 1), page.images.toLocaleString('en'), formatBytes(page.bytes)];
    if (after) cells.push(formatBytes(after.pages[index]?.bytes ?? 0));
    cells.push(share(page.bytes, before.totalBytes));
    return cells;
  });
  const sections: ReadoutSection[] = [
    {
      kind: 'table',
      title: s.weightTitle,
      columns,
      numeric: after ? [0, 1, 2, 3, 4] : [0, 1, 2, 3],
      rows,
    },
  ];
  const notes: string[] = [];
  if (listed.length < before.pages.length) {
    notes.push(s.heaviestOnly(listed.length, before.pages.length));
  }
  notes.push(s.weightHow(formatBytes(before.totalBytes)));
  if (before.shared > 0) notes.push(s.sharedHow(before.shared));
  if (chosen(outcome.search)?.step.kind === 'pictures') notes.push(s.picturesWeightHow);
  for (const text of notes) sections.push({ kind: 'note', tone: 'info', text });
  return sections;
}

/** What would take the file lower, when the target was not reached. Only measured claims. */
function missedNotes(outcome: Outcome): ReadoutSection[] {
  const { search, floor } = outcome;
  const notes: string[] = [];
  if (search.stop === 'no-images') notes.push(s.noImages);
  if (search.stop === 'images-fixed') notes.push(s.imagesFixed(outcome.imageCount));
  if (floor && search.stop !== 'no-images') {
    notes.push(
      floor.otherBytes > search.target
        ? s.floorAbove(formatBytes(floor.otherBytes), formatBytes(search.target))
        : s.imagesStillTake(formatBytes(floor.imageBytes), formatBytes(floor.otherBytes)),
    );
  }
  if (!search.picturesTried) {
    if (outcome.pageCount > MAX_PICTURE_PAGES) {
      notes.push(s.picturesTooManyPages(MAX_PICTURE_PAGES));
    } else if (!outcome.picturesAllowed) {
      notes.push(s.tryPictures);
    }
  } else {
    notes.push(s.picturesMissed);
  }
  notes.push(s.splitHint);
  return notes.map((text) => ({ kind: 'note', tone: 'info', text }));
}

/** The report shown after a run. Every figure in it was measured. */
export function resultReadout(outcome: Outcome): Readout {
  const { search } = outcome;
  const sections: ReadoutSection[] = [sizesSection(outcome)];
  const offered = chosen(search);
  if (offered?.step.kind === 'pictures') {
    sections.push({ kind: 'note', tone: 'warn', text: s.picturesWarning });
  }
  if (offered && !search.fit) {
    sections.push({ kind: 'note', tone: 'warn', text: s.offeredOver(formatBytes(search.target)) });
  }
  if (search.stop === 'already') sections.push({ kind: 'note', tone: 'info', text: s.alreadyNote });
  if (!search.fit && search.stop !== 'already') sections.push(...missedNotes(outcome));
  if (outcome.signed && offered) {
    sections.push({ kind: 'note', tone: 'warn', text: s.signedWarning });
  }
  if (search.stop !== 'already') {
    const how = howSection(outcome);
    if (how) sections.push(how);
  }
  const attempts = attemptsSection(search);
  if (attempts) sections.push(attempts);
  sections.push(...weightSections(outcome));
  if (outcome.before.totalBytes === 0 && search.stop === 'already') {
    sections.push({ kind: 'note', tone: 'info', text: s.noImagesShort });
  }
  return { summary: summaryOf(outcome), sections };
}

/** Plain words for what a run will do, before it runs. */
export function explain(options: { pictures: boolean }): string[] {
  const lines = [s.explainOrder(IMAGE_LADDER.length, MAX_ATTEMPTS)];
  lines.push(options.pictures ? s.explainPicturesOn : s.explainPicturesOff);
  return lines;
}

/** Pixels for the sample: a harbour at dusk with water ripples and sensor noise. */
function sampleScene(width: number, height: number, seed: number): Uint8Array {
  const data = new Uint8Array(width * height * 3);
  let state = seed;
  for (let y = 0; y < height; y += 1) {
    const sky = y < height * 0.45;
    for (let x = 0; x < width; x += 1) {
      state = (Math.imul(state, 22695477) + 1) >>> 0;
      const noise = ((state >>> 24) & 31) - 16;
      const at = (y * width + x) * 3;
      let r: number;
      let g: number;
      let b: number;
      if (sky) {
        const t = y / (height * 0.45);
        r = 240 - 90 * t;
        g = 150 - 40 * t;
        b = 110 + 80 * t;
      } else {
        const ripple = Math.sin(x / 9 + Math.sin(y / 5) * 3) * 22;
        r = 40 + ripple;
        g = 70 + ripple + (x / width) * 30;
        b = 110 + ripple;
      }
      data[at] = Math.min(255, Math.max(0, Math.round(r + noise)));
      data[at + 1] = Math.min(255, Math.max(0, Math.round(g + noise)));
      data[at + 2] = Math.min(255, Math.max(0, Math.round(b + noise)));
    }
  }
  return data;
}

/**
 * A three-page sample of about 2.5 MB: a large photo on page 1, a smaller
 * one on page 2, and a page of text only, so the weight table has something
 * to show and the default 1 MB target can be reached.
 */
export async function buildSamplePdf(): Promise<Uint8Array> {
  const [{ PDFDocument, PDFName, StandardFonts }, { zlibSync }] = await Promise.all([
    import('pdf-lib'),
    import('fflate'),
  ]);
  const document = await PDFDocument.create();
  document.setTitle(s.sampleTitle);
  const font = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  const { context } = document;
  const photo = (width: number, height: number, seed: number) =>
    context.register(
      context.stream(zlibSync(sampleScene(width, height, seed), { level: 6 }), {
        Type: code`XObject`,
        Subtype: code`Image`,
        Width: width,
        Height: height,
        ColorSpace: code`DeviceRGB`,
        BitsPerComponent: 8,
        Filter: code`FlateDecode`,
      }),
    );
  const pages: [string, [number, number, number] | null, string][] = [
    [s.samplePage1, [1400, 1000, 3], code`q 432 0 0 308.6 90 300 cm /Photo Do Q`],
    [s.samplePage2, [900, 700, 11], code`q 216 0 0 168 90 420 cm /Photo Do Q`],
    [s.samplePage3, null, ''],
  ];
  for (const [heading, image, operators] of pages) {
    const page = document.addPage([612, 792]);
    page.drawText(heading, { x: 72, y: 720, size: 18, font: bold });
    page.drawText(s.sampleBody, { x: 72, y: 694, size: 11, font, maxWidth: 468, lineHeight: 15 });
    if (image) {
      page.node.setXObject(PDFName.of(code`Photo`), photo(...image));
      page.node.addContentStream(context.register(context.stream(operators)));
    }
  }
  return document.save();
}
