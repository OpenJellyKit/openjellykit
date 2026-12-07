/**
 * PDF recompression: make a PDF smaller without changing what it shows,
 * unless asked to. See README.md for the passes, what each is allowed to
 * touch, and the guarantees the results keep.
 *
 * pdf-lib and fflate are imported inside the functions that need them.
 * Pixel decoding and encoding are injected (`ImageCodec`), so everything here
 * runs in Node as well as in a browser worker.
 */
import type { PDFDocument, PDFObject, PDFRef } from 'pdf-lib';
import type * as FflateModule from 'fflate';
import { ToolError } from '@/lib/errors';
import { lazyLib } from '@/lib/lazy';
import { code } from '@/lib/strings';
import {
  cleanDocumentDicts,
  mergeDuplicateStreams,
  removeAttachments,
  removeMetadata,
  removeThumbnails,
  sweepUnreachable,
  type PdfLib,
} from './graph';
import {
  collectImages,
  recompressImage,
  type Candidate,
  type ImageCodec,
  type SkipReason,
} from './images';
import { s } from './strings';
import { imageWeights, type ImageWeights } from './weights';
import { CANVAS_PIXEL_LIMIT } from './limits';

const loadPdfLib = lazyLib(() => import('pdf-lib'));
const loadFflate = lazyLib(() => import('fflate'));
type Fflate = typeof FflateModule;

/** Lossless removals, each off unless asked for. */
export type StructureOptions = {
  /** The document information dictionary (title, author…) and the XMP metadata stream. */
  removeMetadata?: boolean;
  /** Page thumbnail images (/Thumb), which current readers draw for themselves. */
  removeThumbnails?: boolean;
  /** Attached files, associated files and file attachment annotations. */
  removeAttachments?: boolean;
  /** Document scripts and every action that runs a script. */
  removeJavaScript?: boolean;
  /** Private application data (/PieceInfo) that authoring programs keep for re-editing. */
  removePrivateData?: boolean;
  /** Keep one copy of streams that are byte-for-byte identical. */
  mergeDuplicates?: boolean;
};

export type ImageOptions = {
  /** Pixels per inch to keep, at the largest size each image is painted. */
  dpi: number;
  /** JPEG quality, 0 to 1. */
  quality: number;
  codec: ImageCodec;
  /** Images with more pixels are left alone. Default CANVAS_PIXEL_LIMIT. */
  maxDecodePixels?: number;
  /** No image is encoded with more pixels. Default CANVAS_PIXEL_LIMIT. */
  maxEncodePixels?: number;
};

export type Stage = 'reading' | 'cleaning' | 'images' | 'saving' | 'checking';
export type ProgressEvent = { stage: Stage; done?: number; total?: number };

export type RecompressOptions = {
  structure?: StructureOptions;
  /** Re-encode images (lossy). Left out, images are untouched. */
  images?: ImageOptions | null;
  /**
   * Reopen the rewritten PDF with pdf-lib to confirm its page count matches.
   * Default `true`. Set `false` only for intermediate search probes whose winner
   * will be verified with `reopenPageCount` before being returned.
   */
  verify?: boolean;
  signal?: AbortSignal;
  onProgress?: (event: ProgressEvent) => void;
};

/**
 * `smaller`: the result is smaller and reopens with the same page count.
 * `not-smaller`: it was not smaller, so the original is returned.
 * `check-failed`: it did not reopen with the same page count, so the original is returned.
 */
export type Outcome = 'smaller' | 'not-smaller' | 'check-failed';

export type RecompressReport = {
  outcome: Outcome;
  originalBytes: number;
  /** Size of the rewritten file, measured, whether or not it was kept. */
  rewrittenBytes: number;
  pageCount: number;
  /**
   * The document says it holds digital signatures (AcroForm SigFlags). Any
   * rewrite, this one included, invalidates them.
   */
  signed: boolean;
  images: {
    /** Distinct images painted by the pages. */
    found: number;
    recompressed: number;
    /** Of those recompressed, how many were also reduced in pixel size. */
    downscaled: number;
    /** Bytes saved in image streams (soft masks included), measured stream by stream. */
    bytesSaved: number;
    skipped: Partial<Record<SkipReason, number>>;
  };
  structure: {
    unusedObjects: number;
    mergedStreams: number;
    metadata: boolean;
    thumbnails: number;
    attachments: number;
    scripts: number;
    privateData: number;
  };
};

export type RecompressResult = {
  /** The rewritten file when the outcome is `smaller`, otherwise the original bytes. */
  bytes: Uint8Array;
  report: RecompressReport;
};

async function open(
  lib: PdfLib,
  data: Uint8Array,
): Promise<{ document: PDFDocument; pageCount: number }> {
  let document: PDFDocument;
  let pageCount: number;
  try {
    document = await lib.PDFDocument.load(data, {
      ignoreEncryption: true,
      updateMetadata: false,
      throwOnInvalidObject: false,
    });
    if (document.isEncrypted) throw new ToolError(s.encrypted, { detail: s.encryptedDetail });
    pageCount = document.getPageCount();
  } catch (cause) {
    if (cause instanceof ToolError) throw cause;
    throw new ToolError(s.unreadable, { detail: s.unreadableDetail, cause });
  }
  if (pageCount < 1) throw new ToolError(s.noPages);
  return { document, pageCount };
}

/** Whether the catalog's form declares signatures (SigFlags bit 1). */
function isSigned(lib: PdfLib, document: PDFDocument): boolean {
  const { context } = document;
  const form = context.lookup(document.catalog.get(lib.PDFName.of(code`AcroForm`)));
  if (!(form instanceof lib.PDFDict)) return false;
  const flags = context.lookup(form.get(lib.PDFName.of(code`SigFlags`)));
  return flags instanceof lib.PDFNumber && (flags.asNumber() & 1) === 1;
}

/**
 * Opens a PDF only to check it, refusing encrypted or unreadable files exactly
 * as `recompressPdf` does. For callers about to rewrite it some other way.
 */
export async function inspectPdf(
  data: Uint8Array,
): Promise<{ pageCount: number; signed: boolean }> {
  const lib = await loadPdfLib();
  const { document, pageCount } = await open(lib, data);
  return { pageCount, signed: isSigned(lib, document) };
}

/** Page count of a PDF, or null if pdf-lib cannot open it. */
export async function reopenPageCount(data: Uint8Array): Promise<number | null> {
  const lib = await loadPdfLib();
  try {
    const document = await lib.PDFDocument.load(data, { updateMetadata: false });
    return document.getPageCount();
  } catch {
    return null;
  }
}

async function save(document: PDFDocument): Promise<Uint8Array> {
  return document.save({
    useObjectStreams: true,
    addDefaultPage: false,
    updateFieldAppearances: false,
  });
}

/**
 * Rewrites a PDF smaller. Always lossless: unused objects are dropped and
 * the objects are packed into compressed object streams. Optional: the
 * structure removals, and (lossy) image re-encoding.
 *
 * Never returns a larger file: when the rewrite is not smaller, or does not
 * reopen with the same number of pages, the original bytes come back and the
 * report says why. Encrypted PDFs are refused with a ToolError.
 */
export async function recompressPdf(
  data: Uint8Array,
  options: RecompressOptions = {},
): Promise<RecompressResult> {
  const { signal, onProgress } = options;
  const structure = options.structure ?? {};
  onProgress?.({ stage: 'reading' });
  const [lib, fflate] = await Promise.all([loadPdfLib(), loadFflate()]);
  signal?.throwIfAborted();
  const { document, pageCount } = await open(lib, data);
  signal?.throwIfAborted();

  onProgress?.({ stage: 'cleaning' });
  const report: RecompressReport = {
    outcome: 'smaller',
    originalBytes: data.length,
    rewrittenBytes: 0,
    pageCount,
    signed: isSigned(lib, document),
    images: { found: 0, recompressed: 0, downscaled: 0, bytesSaved: 0, skipped: {} },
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
  const done = report.structure;
  if (structure.removeMetadata) done.metadata = removeMetadata(lib, document);
  if (structure.removeThumbnails) done.thumbnails = removeThumbnails(lib, document);
  if (structure.removeAttachments) done.attachments = removeAttachments(lib, document);
  const cleaned = cleanDocumentDicts(lib, document, structure);
  done.scripts = cleaned.scripts;
  done.privateData = cleaned.privateData;
  // Removals first, so nothing they orphan is merged or re-encoded for nothing.
  done.unusedObjects += sweepUnreachable(lib, document.context);
  if (structure.mergeDuplicates) done.mergedStreams = mergeDuplicateStreams(lib, document.context);
  signal?.throwIfAborted();

  const images = options.images;
  const { candidates, maskUses } = collectImages(lib, fflate, document, {
    measureSizes: Boolean(images),
  });
  report.images.found = candidates.size;
  if (images) {
    await recompressImages(lib, fflate, document, candidates, maskUses, images, report, options);
    // Soft masks replaced in place leave nothing behind, but re-encoded streams may drop indirect DecodeParms/ColorSpace.
    if (report.images.recompressed > 0) {
      done.unusedObjects += sweepUnreachable(lib, document.context);
    }
  }
  signal?.throwIfAborted();
  return saveAndCheck(document, data, report, options);
}

/** Pass 2 over every candidate, counting what happened in `report.images`. */
async function recompressImages(
  lib: PdfLib,
  fflate: Fflate,
  document: PDFDocument,
  candidates: Map<PDFRef, Candidate>,
  maskUses: Map<PDFRef, number>,
  images: ImageOptions,
  report: RecompressReport,
  { signal, onProgress }: Pick<RecompressOptions, 'signal' | 'onProgress'>,
): Promise<void> {
  const settings = {
    dpi: images.dpi,
    quality: images.quality,
    codec: images.codec,
    maxDecodePixels: images.maxDecodePixels ?? CANVAS_PIXEL_LIMIT,
    maxEncodePixels: images.maxEncodePixels ?? CANVAS_PIXEL_LIMIT,
  };
  const list = [...candidates.values()];
  for (const [index, found] of list.entries()) {
    signal?.throwIfAborted();
    onProgress?.({ stage: 'images', done: index, total: list.length });
    const outcome = await recompressImage(lib, fflate, document.context, found, maskUses, settings);
    if (outcome.status === 'recompressed') {
      report.images.recompressed += 1;
      if (outcome.downscaled) report.images.downscaled += 1;
      report.images.bytesSaved += outcome.saved;
    } else {
      const { skipped } = report.images;
      skipped[outcome.reason] = (skipped[outcome.reason] ?? 0) + 1;
    }
  }
  onProgress?.({ stage: 'images', done: list.length, total: list.length });
}

/** Saves, then keeps the rewrite only if it is smaller (and reopens with the same pages when `verify` is true). */
async function saveAndCheck(
  document: PDFDocument,
  data: Uint8Array,
  report: RecompressReport,
  {
    signal,
    onProgress,
    verify = true,
  }: Pick<RecompressOptions, 'signal' | 'onProgress' | 'verify'>,
): Promise<RecompressResult> {
  onProgress?.({ stage: 'saving' });
  const rewritten = await save(document);
  report.rewrittenBytes = rewritten.length;
  signal?.throwIfAborted();

  if (verify) {
    onProgress?.({ stage: 'checking' });
    if ((await reopenPageCount(rewritten)) !== report.pageCount) {
      report.outcome = 'check-failed';
      return { bytes: data, report };
    }
  }
  if (rewritten.length >= data.length) {
    report.outcome = 'not-smaller';
    return { bytes: data, report };
  }
  report.outcome = 'smaller';
  return { bytes: rewritten, report };
}

export type SessionOptions = {
  /** Lossless removals, done once when the session opens. */
  structure?: StructureOptions;
  signal?: AbortSignal;
  onProgress?: (event: ProgressEvent) => void;
};

/** One rewrite of a session, and the image data each page carries in it. */
export type SessionResult = RecompressResult & { weights: ImageWeights };

/**
 * A PDF opened once and rewritten as many times as asked, each time from its
 * original images: for a caller that tries several settings in turn (a search
 * for a target size). Runs are sequential; one must finish before the next.
 */
export type RecompressSession = {
  readonly pageCount: number;
  readonly signed: boolean;
  readonly originalBytes: number;
  /** Distinct images the pages paint, once the structure pass is done. */
  readonly imageCount: number;
  /** The image data each page carries in the file as it was given. */
  readonly originalWeights: ImageWeights;
  /**
   * The structure pass (done at opening) plus, with `images`, pass 2 at those
   * settings, then a save checked as `recompressPdf` checks it (unless
   * `verify: false` is passed for intermediate search trials). The report and
   * the guarantees are those of `recompressPdf`; `weights` is measured on the
   * rewrite, whether or not it was kept.
   */
  run(
    images: ImageOptions | null,
    options?: Pick<RecompressOptions, 'signal' | 'onProgress' | 'verify'>,
  ): Promise<SessionResult>;
};

/**
 * Opens a PDF for several rewrites. Encrypted and unreadable files are
 * refused as `recompressPdf` refuses them. The document stays in memory until
 * the session is dropped: one parse, one structure pass and one content scan
 * serve every run.
 */
export async function openRecompressSession(
  data: Uint8Array,
  options: SessionOptions = {},
): Promise<RecompressSession> {
  const { signal, onProgress } = options;
  const structure = options.structure ?? {};
  onProgress?.({ stage: 'reading' });
  const [lib, fflate] = await Promise.all([loadPdfLib(), loadFflate()]);
  signal?.throwIfAborted();
  const { document, pageCount } = await open(lib, data);
  const { context } = document;
  signal?.throwIfAborted();

  onProgress?.({ stage: 'cleaning' });
  // Collect page image references cheaply (no content-stream scan) to measure original weights.
  const initial = collectImages(lib, fflate, document, { measureSizes: false });
  const originalWeights = imageWeights(lib, context, initial.pages);
  const done: RecompressReport['structure'] = {
    unusedObjects: 0,
    mergedStreams: 0,
    metadata: false,
    thumbnails: 0,
    attachments: 0,
    scripts: 0,
    privateData: 0,
  };
  if (structure.removeMetadata) done.metadata = removeMetadata(lib, document);
  if (structure.removeThumbnails) done.thumbnails = removeThumbnails(lib, document);
  if (structure.removeAttachments) done.attachments = removeAttachments(lib, document);
  const cleaned = cleanDocumentDicts(lib, document, structure);
  done.scripts = cleaned.scripts;
  done.privateData = cleaned.privateData;
  done.unusedObjects += sweepUnreachable(lib, context);
  if (structure.mergeDuplicates) done.mergedStreams = mergeDuplicateStreams(lib, context);
  // Measure drawn image sizes once, after structure removals and stream merges settle.
  const found = collectImages(lib, fflate, document);
  const { candidates, maskUses, pages } = found;
  // Every object a run may replace, as it is now, so each run starts from the original.
  const originals = new Map<PDFRef, PDFObject>();
  for (const ref of [...candidates.keys(), ...maskUses.keys()]) {
    const object = context.lookup(ref);
    if (object !== undefined) originals.set(ref, object);
  }
  const signed = isSigned(lib, document);
  let busy = false;

  return {
    pageCount,
    signed,
    originalBytes: data.length,
    imageCount: candidates.size,
    originalWeights,
    async run(images, runOptions = {}) {
      if (busy) throw new Error(code`A session runs one rewrite at a time.`);
      busy = true;
      try {
        runOptions.signal?.throwIfAborted();
        for (const [ref, object] of originals) context.assign(ref, object);
        const report: RecompressReport = {
          outcome: 'smaller',
          originalBytes: data.length,
          rewrittenBytes: 0,
          pageCount,
          signed,
          images: {
            found: candidates.size,
            recompressed: 0,
            downscaled: 0,
            bytesSaved: 0,
            skipped: {},
          },
          structure: { ...done },
        };
        if (images) {
          await recompressImages(
            lib,
            fflate,
            document,
            candidates,
            maskUses,
            images,
            report,
            runOptions,
          );
        }
        runOptions.signal?.throwIfAborted();
        const weights = imageWeights(lib, context, pages);
        const result = await saveAndCheck(document, data, report, runOptions);
        return { ...result, weights };
      } finally {
        busy = false;
      }
    },
  };
}

/** One page rendered as a JPEG, and the page size it fills, in points. */
export type PageImage = { width: number; height: number; jpeg: Uint8Array };

export type FlattenReport = {
  outcome: Outcome;
  originalBytes: number;
  rewrittenBytes: number;
  pageCount: number;
};

/**
 * Builds a PDF whose pages are the given images, each filling a page of the
 * given size: the last-resort "flatten" rewrite. Text, links and forms do not
 * survive it; the caller must say so. Like `recompressPdf`, it returns the
 * original bytes when the result is not smaller or does not check out.
 */
export async function pdfFromPageImages(
  pages: readonly PageImage[],
  original: Uint8Array,
  options: { signal?: AbortSignal; verify?: boolean } = {},
): Promise<{ bytes: Uint8Array; report: FlattenReport }> {
  if (pages.length === 0) throw new ToolError(s.noPageImages);
  const lib = await loadPdfLib();
  const document = await lib.PDFDocument.create({ updateMetadata: false });
  for (const page of pages) {
    options.signal?.throwIfAborted();
    const image = await document.embedJpg(page.jpeg);
    document
      .addPage([page.width, page.height])
      .drawImage(image, { x: 0, y: 0, width: page.width, height: page.height });
  }
  const rewritten = await save(document);
  const report: FlattenReport = {
    outcome: 'smaller',
    originalBytes: original.length,
    rewrittenBytes: rewritten.length,
    pageCount: pages.length,
  };
  if ((options.verify ?? true) && (await reopenPageCount(rewritten)) !== pages.length) {
    report.outcome = 'check-failed';
    return { bytes: original, report };
  }
  if (rewritten.length >= original.length) {
    report.outcome = 'not-smaller';
    return { bytes: original, report };
  }
  return { bytes: rewritten, report };
}
