import type * as ZipJs from '@zip.js/zip.js';
import { ToolError, isAbortError } from '@/lib/errors';
import { extensionOf, uniqueNames } from '@/lib/files';
import { code } from '@/lib/strings';
import { charCount } from '@/lib/text';
import type { Options } from './options';
import { s } from './strings';

export const MIN_PASSWORD_CHARS = 8;

/** The single entry an archive with hidden names holds. */
export const INNER_NAME = code`contents.zip`;

/** Formats that are compressed already: deflating them again costs time and saves nothing. */
const COMPRESSED = new Set([
  '7z',
  'aac',
  'avif',
  'br',
  'bz2',
  'docx',
  'epub',
  'flac',
  'gif',
  'gz',
  'heic',
  'jpeg',
  'jpg',
  'm4a',
  'm4v',
  'mkv',
  'mov',
  'mp3',
  'mp4',
  'odp',
  'ods',
  'odt',
  'ogg',
  'opus',
  'png',
  'pptx',
  'rar',
  'webm',
  'webp',
  'woff',
  'woff2',
  'xlsx',
  'xz',
  'zip',
  'zst',
]);

export type EntryInput = { name: string; blob: Blob; lastModified?: number };
export type BuildOptions = Pick<Options, 'password' | 'hideNames' | 'compression'>;

/** Refuses a password that is missing or too short to resist guessing. */
export function checkPassword(password: string): void {
  if (!password) throw new ToolError(s.passwordMissing);
  if (charCount(password) < MIN_PASSWORD_CHARS) {
    throw new ToolError(s.passwordTooShort(MIN_PASSWORD_CHARS));
  }
}

/** The download's name: what the person typed, made safe, with `.zip` once. */
export function archiveFileName(name: string): string {
  const base = name
    .trim()
    .replace(/\.zip$/i, '')
    .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]+/g, '-')
    .replace(/^[.\s-]+|[.\s]+$/g, '');
  return `${base || code`protected`}.zip`;
}

/**
 * Names for the entries: each file's own name, with nothing that would make
 * an archive program write outside the folder it extracts to and no control
 * characters (a line break in a name misleads listings), numbered when
 * two files share one (report.pdf, report (2).pdf).
 */
export function entryNames(names: readonly string[]): string[] {
  return uniqueNames(
    names.map((name) => {
      const flat = name
        .replace(/[\\/]+/g, '_')
        .replace(/[\u0000-\u001f\u007f-\u009f]/g, '_')
        .replace(/^\.+$/, '_');
      return flat || code`file`;
    }),
  );
}

/** Deflate level for an entry: 0 stores it as it is. */
export function levelFor(name: string, compression: Options['compression']): number {
  if (compression === 'store') return 0;
  return COMPRESSED.has(extensionOf(name).toLowerCase()) ? 0 : 6;
}

type ZipModule = typeof ZipJs;

async function loadZip(): Promise<ZipModule> {
  // The documented entry point. Its deflate is WebAssembly carried inline as a
  // data: URL, which the content security policy allows: nothing leaves the
  // page. This module already runs in the tool's worker, so zip.js starts none.
  const zip: ZipModule = await import('@zip.js/zip.js');
  zip.configure({ useWebWorkers: false });
  return zip;
}

/**
 * Writes the files into a zip whose every entry is encrypted with AES-256
 * (the ZIP AES scheme, AE-2). With `hideNames`, the files are first zipped
 * without a password and that archive becomes the one encrypted entry, so the
 * names are hidden until the password is given.
 */
export async function buildEncryptedZip(
  entries: readonly EntryInput[],
  options: BuildOptions,
  onProgress?: (fraction: number, label: string) => void | Promise<void>,
  signal?: AbortSignal,
): Promise<Blob> {
  checkPassword(options.password);
  if (typeof globalThis.crypto?.subtle?.deriveBits !== 'function') {
    throw new ToolError(s.noWebCrypto);
  }
  const zip = await loadZip();
  signal?.throwIfAborted();

  const names = entryNames(entries.map((entry) => entry.name));
  const total = entries.reduce((sum, entry) => sum + entry.blob.size, 0) || 1;
  const share = options.hideNames ? 0.5 : 1;

  try {
    const writeAll = async (password: string | undefined): Promise<Blob> => {
      const writer = new zip.ZipWriter(new zip.BlobWriter('application/zip'), {
        ...(password ? { password, encryptionStrength: 3 as const, zipCrypto: false } : {}),
        signal,
      });
      let done = 0;
      for (const [index, entry] of entries.entries()) {
        const name = names[index] ?? entry.name;
        const label = options.hideNames ? s.progressInner : s.progressFile(name);
        await onProgress?.((done / total) * share, label);
        await writer.add(name, new zip.BlobReader(entry.blob), {
          level: levelFor(name, options.compression),
          lastModDate: new Date(entry.lastModified ?? Date.now()),
          signal,
          onprogress: async (bytes) => {
            await onProgress?.(((done + bytes) / total) * share, label);
          },
        });
        done += entry.blob.size;
      }
      return writer.close();
    };

    if (!options.hideNames) {
      const archive = await writeAll(options.password);
      await onProgress?.(1, s.progressFile(names[names.length - 1] ?? ''));
      return archive;
    }

    const inner = await writeAll(undefined);
    signal?.throwIfAborted();
    const writer = new zip.ZipWriter(new zip.BlobWriter('application/zip'), {
      password: options.password,
      encryptionStrength: 3,
      zipCrypto: false,
      signal,
    });
    await onProgress?.(0.5, s.progressOuter);
    await writer.add(INNER_NAME, new zip.BlobReader(inner), {
      level: 0,
      signal,
      onprogress: async (bytes, size) => {
        await onProgress?.(0.5 + (bytes / (size || 1)) * 0.5, s.progressOuter);
      },
    });
    const archive = await writer.close();
    await onProgress?.(1, s.progressOuter);
    return archive;
  } catch (cause) {
    if (signal?.aborted || isAbortError(cause) || cause instanceof ToolError) throw cause;
    throw new ToolError(s.failed, { cause, detail: s.failedDetail });
  }
}
