import { openPdf, type PDFDocument } from '@/engines/pdf-pages';
import { ToolError } from '@/lib/errors';
import { baseName, uniqueNames } from '@/lib/files';
import { code } from '@/lib/strings';
import type * as PdfLib from 'pdf-lib';
import type { PDFDict, PDFObject, PDFRef, PDFStream } from 'pdf-lib';
import { s } from './strings';

type Lib = typeof PdfLib;

/** Most bytes the attachments of one PDF may unpack to. Guards against a compression bomb. */
export const MAX_UNPACKED_BYTES = 1024 * 1024 * 1024;

/** Deepest name tree followed. Real trees are two or three levels deep. */
const MAX_TREE_DEPTH = 64;

/** An attached file found in a document, not yet unpacked. */
export type FoundAttachment = {
  /** The name the file was attached under, as the PDF gives it. */
  name: string;
  /** One-based page of a file attachment note; undefined for the attachments panel. */
  page?: number;
  stream: PDFStream;
};

export type Attachment = { name: string; page?: number; bytes: Uint8Array };

const decodeName = (value: PDFObject | undefined, lib: Lib): string | undefined =>
  value instanceof lib.PDFString || value instanceof lib.PDFHexString
    ? value.decodeText()
    : undefined;

/** A file specification's embedded stream, its identity and its name, or null if it embeds nothing. */
function readFileSpec(
  document: PDFDocument,
  spec: PDFObject | undefined,
  fallbackName: string | undefined,
  lib: Lib,
): { key: PDFRef | PDFStream; name: string | undefined; stream: PDFStream } | null {
  const dict = document.context.lookup(spec);
  if (!(dict instanceof lib.PDFDict)) return null;
  const embedded = dict.lookup(lib.PDFName.of(code`EF`));
  if (!(embedded instanceof lib.PDFDict)) return null;
  for (const key of [code`UF`, code`F`, code`DOS`, code`Mac`, code`Unix`]) {
    const raw = embedded.get(lib.PDFName.of(key));
    const stream = document.context.lookup(raw);
    if (!(stream instanceof lib.PDFStream)) continue;
    const name =
      decodeName(dict.lookup(lib.PDFName.of(code`UF`)), lib) ??
      decodeName(dict.lookup(lib.PDFName.of(code`F`)), lib) ??
      fallbackName;
    return { key: raw instanceof lib.PDFRef ? raw : stream, name, stream };
  }
  return null;
}

/** Every leaf of the EmbeddedFiles name tree, as [key, value] pairs. */
function nameTreeLeaves(document: PDFDocument, root: PDFDict, lib: Lib) {
  const leaves: [string | undefined, PDFObject | undefined][] = [];
  const seen = new Set<PDFDict>();
  const stack: [PDFDict, number][] = [[root, 0]];
  while (stack.length > 0) {
    const [node, depth] = stack.pop() ?? [root, 0];
    if (seen.has(node) || depth > MAX_TREE_DEPTH) continue;
    seen.add(node);
    const names = node.lookup(lib.PDFName.of(code`Names`));
    if (names instanceof lib.PDFArray) {
      for (let index = 0; index + 1 < names.size(); index += 2) {
        leaves.push([decodeName(names.lookup(index), lib), names.get(index + 1)]);
      }
    }
    const kids = node.lookup(lib.PDFName.of(code`Kids`));
    if (kids instanceof lib.PDFArray) {
      // Reversed so the stack visits children in their written order.
      for (let index = kids.size() - 1; index >= 0; index -= 1) {
        const kid = kids.lookup(index);
        if (kid instanceof lib.PDFDict) stack.push([kid, depth + 1]);
      }
    }
  }
  return leaves;
}

/**
 * The files attached to a document: those in its attachments panel (the
 * EmbeddedFiles name tree) and those in file attachment notes on its pages.
 * A file listed in both places is found once.
 */
export async function findAttachments(document: PDFDocument): Promise<FoundAttachment[]> {
  const lib = await import('pdf-lib');
  const found: FoundAttachment[] = [];
  const seen = new Set<PDFRef | PDFStream>();
  const add = (
    spec: { key: PDFRef | PDFStream; name: string | undefined; stream: PDFStream } | null,
    page?: number,
  ) => {
    if (!spec || seen.has(spec.key)) return;
    seen.add(spec.key);
    found.push({ name: spec.name ?? '', page, stream: spec.stream });
  };

  const names = document.catalog.lookup(lib.PDFName.of(code`Names`));
  const tree =
    names instanceof lib.PDFDict ? names.lookup(lib.PDFName.of(code`EmbeddedFiles`)) : undefined;
  if (tree instanceof lib.PDFDict) {
    for (const [key, spec] of nameTreeLeaves(document, tree, lib)) {
      add(readFileSpec(document, spec, key, lib));
    }
  }

  const fileAttachment = lib.PDFName.of(code`FileAttachment`);
  for (const [index, page] of document.getPages().entries()) {
    const annotations = page.node.Annots();
    if (!annotations) continue;
    for (let at = 0; at < annotations.size(); at += 1) {
      const annotation = annotations.lookup(at);
      if (!(annotation instanceof lib.PDFDict)) continue;
      if (annotation.lookup(lib.PDFName.of(code`Subtype`)) !== fileAttachment) continue;
      add(
        readFileSpec(document, annotation.get(lib.PDFName.of(code`FS`)), undefined, lib),
        index + 1,
      );
    }
  }
  return found;
}

/**
 * A name that is safe to save under: only its last path segment, no control
 * characters or characters Windows refuses, at most 180 characters.
 */
export function safeFileName(name: string, index: number): string {
  const last = name.split(/[\\/]/).pop() ?? '';
  const cleaned = Array.from(
    last.replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '_').replace(/^[\s.]+|[\s.]+$/g, ''),
  )
    .slice(0, 180)
    .join('');
  return cleaned === '' ? s.unnamed(index) : cleaned;
}

// Decoded a piece at a time, so a compression bomb is stopped once it passes
// the budget instead of after it has filled memory.
const UNPACK_CHUNK = 1024 * 1024;

/** The file's bytes, or null when they would come to more than `budget`. */
function unpack(stream: PDFStream, name: string, budget: number, lib: Lib): Uint8Array | null {
  if (!(stream instanceof lib.PDFRawStream)) return stream.getContents();
  if (!stream.dict.has(lib.PDFName.of(code`Filter`))) return stream.contents;
  try {
    const decoder = lib.decodePDFRawStream(stream);
    const parts: ArrayLike<number>[] = [];
    let length = 0;
    for (;;) {
      const part = decoder.getBytes(UNPACK_CHUNK);
      if (part.length === 0) break;
      length += part.length;
      if (length > budget) return null;
      parts.push(part);
    }
    const bytes = new Uint8Array(length);
    let at = 0;
    for (const part of parts) {
      bytes.set(part, at);
      at += part.length;
    }
    return bytes;
  } catch (cause) {
    const filter = stream.dict.lookup(lib.PDFName.of(code`Filter`));
    throw new ToolError(s.undecodable(name), {
      detail: s.undecodableDetail(String(filter ?? '')),
      cause,
    });
  }
}

/**
 * Unpacks every attached file of a PDF, with names that are safe to save and
 * unique within the document. Throws when there are none.
 */
export async function extractAttachments(
  data: Uint8Array | ArrayBuffer,
  hooks: {
    name?: string;
    signal?: AbortSignal;
    progress?: (done: number, total: number) => void;
    /** Most bytes the attachments may unpack to in all; MAX_UNPACKED_BYTES unless given. */
    maxUnpackedBytes?: number;
  } = {},
): Promise<Attachment[]> {
  const lib = await import('pdf-lib');
  const document = await openPdf(data, { name: hooks.name });
  hooks.signal?.throwIfAborted();
  const found = await findAttachments(document);
  if (found.length === 0) throw new ToolError(s.none, { detail: s.noneDetail });

  const names = uniqueNames(found.map((item, index) => safeFileName(item.name, index + 1)));
  const attachments: Attachment[] = [];
  const limit = hooks.maxUnpackedBytes ?? MAX_UNPACKED_BYTES;
  let total = 0;
  for (const [index, item] of found.entries()) {
    hooks.signal?.throwIfAborted();
    hooks.progress?.(index, found.length);
    const name = names[index] ?? s.unnamed(index + 1);
    const bytes = unpack(item.stream, name, limit - total, lib);
    if (bytes === null || total + bytes.length > limit) throw new ToolError(s.tooLarge(limit));
    total += bytes.length;
    attachments.push({ name, page: item.page, bytes });
  }
  return attachments;
}

/** How many files a PDF has attached, without unpacking them. */
export async function countAttachments(data: Uint8Array | ArrayBuffer): Promise<number> {
  return (await findAttachments(await openPdf(data))).length;
}

/** Where an attachment is saved: in a folder named after its PDF, so several PDFs never mix. */
export function outputPath(pdfName: string, attachment: string): string {
  const folder = baseName(pdfName).replace(/[\\/]/g, '_') || s.unnamed(0);
  return `${folder}/${attachment}`;
}
