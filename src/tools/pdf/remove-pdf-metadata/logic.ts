import { openPdf, pdfFileName, savePdf, type PDFDocument } from '@/engines/pdf-pages';
import { code } from '@/lib/strings';
import type * as PdfLib from 'pdf-lib';
import type { PDFDict, PDFObject, PDFRef } from 'pdf-lib';
import { s } from './strings';

type Lib = typeof PdfLib;

/** What a document carries that describes it rather than its pages. */
export type MetadataFindings = {
  /** Keys of the document information dictionary, such as Title, Author or Producer. */
  infoFields: string[];
  /** XMP packets: the document's own and any attached to pages, images or other objects. */
  xmpPackets: number;
  /** Whether the trailer carries a document ID. */
  documentId: boolean;
  /** PieceInfo (an editing program's private data) and LastModified entries. */
  privateData: number;
  /** Objects stored in the file that nothing in the document refers to. */
  unreferenced: number;
};

// Both keys are written by editing programs and say which program touched a
// page or object, and when. Neither changes how anything looks.
const PRIVATE_KEYS = [code`PieceInfo`, code`LastModified`];

/** Every dictionary inside one indirect object, without following references. */
function* directDicts(root: PDFObject, lib: Lib): Generator<PDFDict> {
  const stack: PDFObject[] = [root];
  while (stack.length > 0) {
    const object = stack.pop();
    const dict =
      object instanceof lib.PDFStream ? object.dict : object instanceof lib.PDFDict ? object : null;
    if (dict) {
      for (const value of dict.values()) stack.push(value);
      yield dict;
    } else if (object instanceof lib.PDFArray) {
      for (const value of object.asArray()) stack.push(value);
    }
  }
}

/** The objects reachable from the given starting points. */
function reachableRefs(document: PDFDocument, starts: (PDFObject | undefined)[], lib: Lib) {
  const seen = new Set<PDFRef>();
  const stack = starts.filter((start): start is PDFObject => start !== undefined);
  while (stack.length > 0) {
    const object = stack.pop();
    if (object instanceof lib.PDFRef) {
      if (seen.has(object)) continue;
      seen.add(object);
      const target = document.context.lookup(object);
      if (target) stack.push(target);
    } else if (object instanceof lib.PDFStream) {
      for (const value of object.dict.values()) stack.push(value);
    } else if (object instanceof lib.PDFDict) {
      for (const value of object.values()) stack.push(value);
    } else if (object instanceof lib.PDFArray) {
      for (const value of object.asArray()) stack.push(value);
    }
  }
  return seen;
}

async function processMetadata(document: PDFDocument, apply: boolean): Promise<MetadataFindings> {
  const lib = await import('pdf-lib');
  const { context } = document;
  const trailer = context.trailerInfo;
  const metadataKey = lib.PDFName.of(code`Metadata`);
  const privateKeys = PRIVATE_KEYS.map((key) => lib.PDFName.of(key));

  const info = context.lookup(trailer.Info);
  const findings: MetadataFindings = {
    infoFields: info instanceof lib.PDFDict ? info.keys().map((key) => key.decodeText()) : [],
    xmpPackets: 0,
    documentId: trailer.ID !== undefined,
    privateData: 0,
    unreferenced: 0,
  };

  const objects = context.enumerateIndirectObjects();
  const reachable = reachableRefs(document, [trailer.Root, trailer.Info], lib);
  for (const [ref, object] of objects) {
    if (!reachable.has(ref)) findings.unreferenced += 1;
    for (const dict of directDicts(object, lib)) {
      if (dict.has(metadataKey)) {
        findings.xmpPackets += 1;
        if (apply) dict.delete(metadataKey);
      }
      for (const key of privateKeys) {
        if (!dict.has(key)) continue;
        findings.privateData += 1;
        if (apply) dict.delete(key);
      }
    }
  }

  if (apply) {
    trailer.Info = undefined;
    trailer.ID = undefined;
    // What was just cut loose (the info dictionary, the XMP streams) is
    // dropped along with anything an earlier edit left behind, so none of it
    // is written out again.
    const kept = reachableRefs(document, [trailer.Root], lib);
    for (const [ref] of objects) if (!kept.has(ref)) context.delete(ref);
  }
  return findings;
}

/** Reports the metadata a PDF carries, without changing it. */
export async function findMetadata(data: Uint8Array | ArrayBuffer): Promise<MetadataFindings> {
  return processMetadata(await openPdf(data), false);
}

/** One line for the file list: what was found, or that nothing was. */
export function summarize(findings: MetadataFindings): string {
  const parts: string[] = [];
  if (findings.infoFields.length > 0) parts.push(s.infoFields(findings.infoFields.length));
  if (findings.xmpPackets > 0) parts.push(s.xmp(findings.xmpPackets));
  if (findings.documentId) parts.push(s.documentId);
  if (findings.privateData > 0) parts.push(s.privateData(findings.privateData));
  if (findings.unreferenced > 0) parts.push(s.unreferenced(findings.unreferenced));
  return parts.length === 0 ? s.nothingFound : s.found(parts);
}

/**
 * Removes the information dictionary, every XMP packet, the document ID,
 * PieceInfo and LastModified entries, and objects nothing refers to, then
 * saves a copy. Pages, links, bookmarks, forms and attachments are kept.
 */
export async function removeMetadata(
  data: Uint8Array | ArrayBuffer,
  fileName: string,
  hooks: { signal?: AbortSignal } = {},
): Promise<{ name: string; data: Uint8Array<ArrayBuffer>; findings: MetadataFindings }> {
  const document = await openPdf(data, { name: fileName });
  hooks.signal?.throwIfAborted();
  const findings = await processMetadata(document, true);
  hooks.signal?.throwIfAborted();
  return { name: pdfFileName(fileName, s.suffix), data: await savePdf(document), findings };
}
