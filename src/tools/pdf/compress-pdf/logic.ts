import {
  CANVAS_PIXEL_LIMIT,
  type FlattenReport,
  type RecompressReport,
  type SkipReason,
  type StructureOptions,
} from '@/engines/pdf-recompress';
import { ToolError } from '@/lib/errors';
import { formatBytes } from '@/lib/format';
import { withSuffix } from '@/lib/files';
import type { Readout, ReadoutRow, ReadoutSection } from '@/lib/readout';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

export type Level = 'light' | 'balanced' | 'strong';

/** What each preset keeps: resolution at the drawn size, and JPEG quality (0 to 1). */
export const LEVELS: Record<Level, { dpi: number; quality: number }> = {
  light: { dpi: 200, quality: 0.85 },
  balanced: { dpi: 150, quality: 0.72 },
  strong: { dpi: 100, quality: 0.55 },
};

export type OptimizePlan = {
  kind: 'optimize';
  structure: StructureOptions;
  images: { dpi: number; quality: number } | null;
};
export type FlattenPlan = { kind: 'flatten'; dpi: number; quality: number };
export type Plan = OptimizePlan | FlattenPlan;

/** The work the chosen options describe. */
export function planFor(options: Options): Plan {
  const quality = Math.min(95, Math.max(10, Math.round(options.quality))) / 100;
  const dpi = Math.min(300, Math.max(50, Math.round(options.dpi)));
  if (options.method === 'flatten') return { kind: 'flatten', dpi, quality };
  const images =
    options.level === 'lossless'
      ? null
      : options.level === 'custom'
        ? { dpi, quality }
        : LEVELS[options.level];
  return {
    kind: 'optimize',
    structure: {
      removeThumbnails: options.removeThumbnails,
      mergeDuplicates: options.mergeDuplicates,
      removeMetadata: options.removeMetadata,
      removePrivateData: options.removePrivateData,
      removeAttachments: options.removeAttachments,
      removeJavaScript: options.removeJavaScript,
    },
    images: images ? { ...images } : null,
  };
}

/** Plain words for what the chosen options will do, most important first. */
export function explain(options: Options): string[] {
  if (options.method === 'flatten') return [s.explainFlatten];
  switch (options.level) {
    case 'lossless':
      return [s.explainLossless];
    case 'light':
      return [s.explainLight, s.explainSafe];
    case 'balanced':
      return [s.explainBalanced, s.explainSafe];
    case 'strong':
      return [s.explainStrong, s.explainSafe];
    case 'custom':
      return [s.explainCustom(Math.round(options.dpi), Math.round(options.quality)), s.explainSafe];
  }
}

/** "Report.PDF" -> "Report-compressed.pdf". */
export function outputName(name: string): string {
  const base = name.replace(/\.pdf$/i, '') || code`document`;
  return withSuffix(`${base}.pdf`, s.outputSuffix);
}

/**
 * Pixel size of a page of `width` x `height` points drawn at `dpi`. Refuses a
 * page that would be larger than iPhones can draw, naming the page.
 */
export function flattenPixels(
  page: number,
  width: number,
  height: number,
  dpi: number,
): { width: number; height: number } {
  const pixelsWide = Math.max(1, Math.ceil((width * dpi) / 72));
  const pixelsHigh = Math.max(1, Math.ceil((height * dpi) / 72));
  if (pixelsWide > 16_384 || pixelsHigh > 16_384 || pixelsWide * pixelsHigh > CANVAS_PIXEL_LIMIT) {
    throw new ToolError(s.pageTooLarge(page, pixelsWide, pixelsHigh));
  }
  return { width: pixelsWide, height: pixelsHigh };
}

/** "42.3%"; never rounds a real saving to zero. */
export function percentSaved(before: number, after: number): string {
  const percent = ((before - after) / before) * 100;
  if (percent > 0 && percent < 0.1) return code`<0.1%`;
  return code`${(Math.round(percent * 10) / 10).toLocaleString('en')}%`;
}

const REASONS: Record<SkipReason, string> = {
  'colour-space': s.reasonColourSpace,
  encoding: s.reasonEncoding,
  'bit-depth': s.reasonBitDepth,
  mask: s.reasonMask,
  masking: s.reasonMasking,
  'decode-array': s.reasonDecodeArray,
  'too-large': s.reasonTooLarge,
  'unusual-jpeg': s.reasonUnusualJpeg,
  unreadable: s.reasonUnreadable,
  'not-smaller': s.reasonNotSmaller,
};

function headline(outcome: RecompressReport['outcome'], before: number, after: number) {
  if (outcome === 'smaller') {
    return {
      tone: 'ok' as const,
      text: s.smaller(percentSaved(before, after), formatBytes(before - after)),
    };
  }
  return { tone: 'warn' as const, text: outcome === 'not-smaller' ? s.notSmaller : s.checkFailed };
}

function sizes(before: number, after: number, pageCount: number): ReadoutSection {
  return {
    kind: 'stats',
    stats: [
      { label: s.after, value: formatBytes(after), hint: s.pagesChecked(pageCount) },
      { label: s.before, value: formatBytes(before) },
      { label: s.saved, value: percentSaved(before, after), hint: formatBytes(before - after) },
    ],
  };
}

/** The report shown after an Optimize run. Every figure in it was measured. */
export function optimizeReadout(report: RecompressReport, plan: OptimizePlan): Readout {
  const kept = report.outcome === 'smaller';
  const after = kept ? report.rewrittenBytes : report.originalBytes;
  const sections: ReadoutSection[] = [];
  if (kept) sections.push(sizes(report.originalBytes, after, report.pageCount));

  const rows: ReadoutRow[] = [];
  const { images, structure } = report;
  if (plan.images && images.recompressed > 0) {
    rows.push({
      label: s.imagesRecompressed,
      value: s.imagesRecompressedValue(images.recompressed, images.downscaled),
    });
    rows.push({ label: s.savedInImages, value: formatBytes(images.bytesSaved) });
  }
  if (kept) {
    const elsewhere = report.originalBytes - after - (plan.images ? images.bytesSaved : 0);
    if (elsewhere > 0) rows.push({ label: s.savedElsewhere, value: formatBytes(elsewhere) });
  }
  const counted: [number, string][] = [
    [structure.unusedObjects, s.unusedObjects],
    [structure.mergedStreams, s.mergedStreams],
    [structure.thumbnails, s.thumbnailsRemoved],
    [structure.attachments, s.attachmentsRemoved],
    [structure.scripts, s.scriptsRemoved],
    [structure.privateData, s.privateDataRemoved],
  ];
  for (const [count, label] of counted) {
    if (count > 0) rows.push({ label, value: count.toLocaleString('en') });
  }
  if (structure.metadata) rows.push({ label: s.metadataRemoved, value: s.removed });
  // Nothing was done to a file that is not offered: listing it would contradict the headline.
  if (kept && rows.length > 0) sections.push({ kind: 'rows', title: s.doneTitle, rows });

  if (images.found === 0) {
    sections.push({ kind: 'note', tone: 'info', text: s.noImages });
  } else if (!plan.images) {
    sections.push({ kind: 'note', tone: 'info', text: s.losslessImages(images.found) });
  } else {
    const left = (Object.entries(images.skipped) as [SkipReason, number][]).filter(
      ([, count]) => count > 0,
    );
    if (left.length > 0) {
      sections.push({
        kind: 'table',
        title: s.leftTitle,
        columns: [s.reason, s.count],
        rows: left.map(([reason, count]) => [REASONS[reason], count.toLocaleString('en')]),
        numeric: [1],
      });
    }
  }
  if (report.signed && kept) sections.push({ kind: 'note', tone: 'warn', text: s.signedWarning });

  return { summary: headline(report.outcome, report.originalBytes, after), sections };
}

/** The report shown after a Flatten run. */
export function flattenReadout(report: FlattenReport, signed: boolean): Readout {
  const kept = report.outcome === 'smaller';
  const sections: ReadoutSection[] = [];
  if (kept) {
    sections.push(sizes(report.originalBytes, report.rewrittenBytes, report.pageCount));
    sections.push({
      kind: 'rows',
      title: s.doneTitle,
      rows: [{ label: s.pagesRedrawn, value: report.pageCount.toLocaleString('en') }],
    });
    sections.push({ kind: 'note', tone: 'warn', text: s.flattenedWarning });
    if (signed) sections.push({ kind: 'note', tone: 'warn', text: s.signedWarning });
  }
  return {
    summary: headline(
      report.outcome,
      report.originalBytes,
      kept ? report.rewrittenBytes : report.originalBytes,
    ),
    sections,
  };
}

/** Pixels for the sample: a sky, hills and grass with fine grain, as a camera would give. */
function samplePhoto(width: number, height: number): Uint8Array {
  const data = new Uint8Array(width * height * 3);
  let seed = 7;
  for (let y = 0; y < height; y += 1) {
    const horizon = height * (0.55 + 0.05 * Math.sin(y / 37));
    for (let x = 0; x < width; x += 1) {
      seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
      const grain = ((seed >>> 16) & 15) - 8;
      const hill = height * (0.5 + 0.08 * Math.sin(x / 140) + 0.04 * Math.sin(x / 47));
      const at = (y * width + x) * 3;
      let rgb: [number, number, number];
      if (y < Math.min(horizon, hill)) {
        const t = y / height;
        rgb = [110 + 90 * t, 160 + 60 * t, 225 + 20 * t];
      } else {
        const t = (y - hill) / height;
        rgb = [70 + 60 * t, 120 + 40 * Math.sin(x / 23), 50 + 30 * t];
      }
      data[at] = Math.min(255, Math.max(0, rgb[0] + grain));
      data[at + 1] = Math.min(255, Math.max(0, rgb[1] + grain));
      data[at + 2] = Math.min(255, Math.max(0, rgb[2] + grain));
    }
  }
  return data;
}

/**
 * A two-page sample PDF with one oversized photograph (1600 x 1200 pixels)
 * printed at 4 x 3 inches on page 1 and smaller on page 2: the most common
 * reason a PDF is larger than it needs to be.
 */
export async function buildSamplePdf(): Promise<Uint8Array> {
  const [{ PDFDocument, PDFName, StandardFonts }, { zlibSync }] = await Promise.all([
    import('pdf-lib'),
    import('fflate'),
  ]);
  const document = await PDFDocument.create();
  document.setTitle(s.sampleTitle);
  document.setAuthor(s.sampleAuthor);
  const font = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  const { context } = document;
  const photo = context.register(
    context.stream(zlibSync(samplePhoto(1600, 1200), { level: 6 }), {
      Type: code`XObject`,
      Subtype: code`Image`,
      Width: 1600,
      Height: 1200,
      ColorSpace: code`DeviceRGB`,
      BitsPerComponent: 8,
      Filter: code`FlateDecode`,
    }),
  );
  const name = PDFName.of(code`Photo`);

  const first = document.addPage([612, 792]);
  first.drawText(s.sampleTitle, { x: 72, y: 720, size: 20, font: bold });
  [s.sampleLine1, s.sampleLine2, s.sampleLine3].forEach((line, index) => {
    first.drawText(line, { x: 72, y: 690 - index * 16, size: 11, font });
  });
  first.node.setXObject(name, photo);
  const second = document.addPage([612, 792]);
  second.drawText(s.sampleSecondPage, { x: 72, y: 720, size: 14, font: bold });
  second.node.setXObject(name, photo);

  // Painted directly, so the content scan sees exactly how large.
  for (const [page, operators] of [
    [first, code`q 288 0 0 216 72 380 cm /Photo Do Q`],
    [second, code`q 144 0 0 108 72 560 cm /Photo Do Q`],
  ] as const) {
    page.node.addContentStream(context.register(context.stream(operators)));
  }
  return document.save();
}
