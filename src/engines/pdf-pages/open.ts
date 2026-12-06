import type { PDFDocument } from 'pdf-lib';
import { ToolError } from '@/lib/errors';
import { openPdf as openWithReader } from '@/lib/vendor/pdfjs';
import { s } from './strings';

/**
 * Says which kind of encrypted PDF was turned away. pdf-lib refuses them all
 * alike, but only some ask for a password. The rest open freely and are
 * encrypted to restrict printing, copying or editing, so "remove the password"
 * would send the person looking for one that does not exist. pdf.js can open
 * that kind, which is how the two are told apart.
 */
async function describeEncrypted(
  data: Uint8Array | ArrayBuffer,
  name: string | undefined,
  cause: unknown,
): Promise<ToolError> {
  const encrypted = name === undefined ? s.encrypted : s.namedEncrypted(name);
  try {
    // The reader takes over the buffer it is given, so it gets a copy.
    const pdf = await openWithReader(data.slice(0));
    await pdf.loadingTask.destroy();
  } catch (failure) {
    const reason = failure instanceof Error ? failure.cause : undefined;
    if (reason instanceof Error && reason.name === 'PasswordException') {
      return new ToolError(
        name === undefined ? s.passwordProtected : s.namedPasswordProtected(name),
        { detail: s.unlockFirst, cause },
      );
    }
    // The reader could not say either way, so claim no more than is known.
    return new ToolError(encrypted, { detail: s.cannotReadEncrypted, cause });
  }
  return new ToolError(encrypted, { detail: s.restrictedEncrypted, cause });
}

/**
 * Opens a PDF for editing. An encrypted file is refused with a message that
 * says whether it needs a password removed or only restrictions lifted;
 * encryption is never ignored, because pdf-lib would write out garbage. A file
 * that cannot be parsed, or that has no pages, is refused in plain words.
 * `name` puts the file's name into those messages, for tools that take several.
 */
export async function openPdf(
  data: Uint8Array | ArrayBuffer,
  options: { name?: string } = {},
): Promise<PDFDocument> {
  const { PDFDocument } = await import('pdf-lib');
  let document: PDFDocument;
  let pageCount: number;
  try {
    document = await PDFDocument.load(data, { updateMetadata: false });
    pageCount = document.getPageCount();
  } catch (cause) {
    if (/encrypt/i.test(cause instanceof Error ? cause.message : String(cause))) {
      throw await describeEncrypted(data, options.name, cause);
    }
    throw new ToolError(
      options.name === undefined ? s.unreadable : s.namedUnreadable(options.name),
      { detail: s.mayBeDamaged, cause },
    );
  }
  if (pageCount < 1) throw new ToolError(s.noPages);
  return document;
}

/** A quarter turn clockwise, as PDF rotation counts it. */
export type Rotation = 90 | 180 | 270;

/**
 * Turns the pages at `indices` clockwise by `turn`, in place, on top of any
 * rotation they already have. Only the page's rotation entry changes: nothing
 * is re-rendered, so it is lossless and reversible. A page listed twice is
 * turned once.
 */
export async function rotatePages(
  document: PDFDocument,
  indices: readonly number[],
  turn: Rotation,
): Promise<void> {
  const { degrees } = await import('pdf-lib');
  const pages = document.getPages();
  for (const index of new Set(indices)) {
    const page = pages[index];
    if (!page) throw new RangeError(`Page index ${index} is outside the document.`);
    page.setRotation(degrees(normalizeRotation(page.getRotation().angle + turn)));
  }
}

/** Any angle as 0, 90, 180 or 270. Files sometimes hold -90 or 450; viewers read them so. */
export function normalizeRotation(angle: number): number {
  if (!Number.isFinite(angle)) return 0;
  return (((Math.round(angle / 90) * 90) % 360) + 360) % 360;
}

/** Writes a document out as PDF bytes. */
export async function savePdf(document: PDFDocument): Promise<Uint8Array<ArrayBuffer>> {
  return (await document.save()) as Uint8Array<ArrayBuffer>;
}

export type PageFacts = {
  /** Media box width and height, in points (1/72 inch), before rotation. */
  width: number;
  height: number;
  /** Clockwise rotation: 0, 90, 180 or 270. */
  rotation: number;
};

/** Page count and each page's size and rotation. */
export function describePdf(document: PDFDocument): { pageCount: number; pages: PageFacts[] } {
  const pages = document.getPages().map((page) => {
    let width = 612;
    let height = 792;
    try {
      const size = page.getSize();
      const absW = Math.abs(size.width);
      const absH = Math.abs(size.height);
      if (Number.isFinite(absW) && absW > 0 && Number.isFinite(absH) && absH > 0) {
        width = absW;
        height = absH;
      }
    } catch {
      // Missing or malformed MediaBox: fall back to US Letter dimensions.
    }
    let rotation = 0;
    try {
      rotation = normalizeRotation(page.getRotation().angle);
    } catch {
      rotation = 0;
    }
    return { width, height, rotation };
  });
  return { pageCount: pages.length, pages };
}

/** "Report.PDF" and "rotated" -> "Report-rotated.pdf". A name with nothing left becomes "document". */
export function pdfFileName(original: string, suffix: string): string {
  const base = original.replace(/\.pdf$/i, '').trim() || 'document';
  return `${base}-${suffix}.pdf`;
}
