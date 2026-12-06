import { ToolError } from '@/lib/errors';
import { openPdf } from '@/lib/vendor/pdfjs';
import { pageCopier } from './copy-pages';
import { s } from './strings';

export type PdfInput = { name: string; data: Uint8Array | ArrayBuffer };

function isEncryptionError(cause: unknown): boolean {
  return /encrypt/i.test(cause instanceof Error ? cause.message : String(cause));
}

function describeLoadFailure(name: string, cause: unknown): ToolError {
  if (isEncryptionError(cause)) {
    return new ToolError(s.isEncrypted(name), {
      detail: s.cannotReadEncrypted,
      cause,
    });
  }
  return new ToolError(s.couldNotBeRead(name), {
    detail: s.theFileMayBe,
    cause,
  });
}

/**
 * Says which kind of encrypted PDF was turned away. pdf-lib refuses them all
 * alike, but only some ask for a password. The rest open freely and are
 * encrypted to restrict printing, copying or editing, so "remove the password"
 * would send the person looking for one that does not exist. pdf.js can open
 * that kind, which is how the two are told apart.
 */
async function describeEncrypted(input: PdfInput, cause: unknown): Promise<ToolError> {
  const kind = await encryptionKind(input);
  if (kind === 'password') {
    return new ToolError(s.isPasswordProtected(input.name), {
      detail: s.removeThePasswordFrom,
      cause,
    });
  }
  if (kind === 'restricted') {
    return new ToolError(s.isEncrypted(input.name), { detail: s.restrictedEncrypted, cause });
  }
  // The reader could not say either way, so claim no more than is known.
  return describeLoadFailure(input.name, cause);
}

/**
 * Which kind of encryption an encrypted PDF has: one that asks for a password to open, one that
 * opens freely but restricts printing, copying or editing, or unknown when pdf.js cannot say.
 */
export async function encryptionKind(
  input: PdfInput,
): Promise<'password' | 'restricted' | 'unknown'> {
  try {
    // openPdf takes over the buffer it is given, so it gets a copy.
    const pdf = await openPdf(input.data.slice(0));
    await pdf.loadingTask.destroy();
  } catch (failure) {
    const reason = failure instanceof Error ? failure.cause : undefined;
    return reason instanceof Error && reason.name === 'PasswordException' ? 'password' : 'unknown';
  }
  return 'restricted';
}

/**
 * The note beside a file in the list: its page count, or, for a file this tool cannot read
 * because it is encrypted, that it will be left out, so nobody finds out only on Merge.
 * Rejects for any other unreadable file, which the merge then names.
 */
export async function listNote(input: PdfInput): Promise<string> {
  try {
    return s.pageCount(await countPages(input));
  } catch (error) {
    if (!(error instanceof ToolError) || !isEncryptionError(error.cause)) throw error;
    const kind = await encryptionKind(input);
    return kind === 'password'
      ? s.passwordLeftOut
      : kind === 'restricted'
        ? s.restrictedLeftOut
        : s.encryptedLeftOut;
  }
}

/** Number of pages in a PDF. */
export async function countPages(input: PdfInput): Promise<number> {
  const { PDFDocument } = await import('pdf-lib');
  try {
    return (await PDFDocument.load(input.data, { updateMetadata: false })).getPageCount();
  } catch (cause) {
    // The count only labels a file in the list, which is not worth starting
    // pdf.js for. Merging is where an encrypted file gets its exact wording.
    throw describeLoadFailure(input.name, cause);
  }
}

/** Joins PDFs in the order given. Pages are copied without re-encoding. */
export async function mergePdfs(
  inputs: readonly PdfInput[],
  options: {
    signal?: AbortSignal;
    onProgress?: (done: number, total: number, name: string) => void;
    /**
     * Leave encrypted files out instead of stopping at the first, as the file list promised when
     * they were added. Each one left out is reported here.
     */
    leaveOutEncrypted?: boolean;
    onLeftOut?: (name: string) => void;
    /** Fewest readable files worth merging; fewer is an error that says how many were left out. */
    minFiles?: number;
  } = {},
): Promise<Uint8Array<ArrayBuffer>> {
  if (inputs.length === 0) throw new ToolError(s.addAtLeastOnePdf);
  const { PDFDocument } = await import('pdf-lib');
  const merged = await PDFDocument.create();
  let included = 0;
  let leftOut = 0;

  for (const [index, input] of inputs.entries()) {
    options.signal?.throwIfAborted();
    options.onProgress?.(index, inputs.length, input.name);
    let source;
    try {
      source = await PDFDocument.load(input.data, { updateMetadata: false });
    } catch (cause) {
      if (options.leaveOutEncrypted && isEncryptionError(cause)) {
        leftOut += 1;
        options.onLeftOut?.(input.name);
        continue;
      }
      throw isEncryptionError(cause)
        ? await describeEncrypted(input, cause)
        : describeLoadFailure(input.name, cause);
    }
    const copyPages = await pageCopier(source);
    for (const page of copyPages(merged, source.getPageIndices())) merged.addPage(page);
    included += 1;
  }

  const fewest = Math.max(1, options.minFiles ?? 1);
  if (included < fewest && leftOut > 0) {
    throw new ToolError(s.needReadable(fewest), { detail: s.leftOutEncrypted(leftOut) });
  }
  if (merged.getPageCount() === 0) throw new ToolError(s.thosePdfsContainNoPages);
  options.signal?.throwIfAborted();
  return (await merged.save()) as Uint8Array<ArrayBuffer>;
}

/** "contract.pdf" + 2 more -> a sensible default name for the result. */
export function mergedFileName(names: readonly string[]): string {
  const first = (names[0] ?? 'document').replace(/\.pdf$/i, '');
  return `${first}-merged.pdf`;
}
