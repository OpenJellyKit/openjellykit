import { abortError, throwIfAborted, ToolError } from '@/lib/errors';
import { uniqueNames } from '@/lib/files';
import { s } from './strings';

export type ZipLevel = 'store' | 'normal' | 'max';
export type ZipEntry = { name: string; data: Uint8Array };

const LEVELS: Record<ZipLevel, 0 | 6 | 9> = { store: 0, normal: 6, max: 9 };

const ALREADY_COMPRESSED =
  /\.(?:zip|gz|bz2|xz|7z|rar|png|jpe?g|webp|avif|heic|gif|mp3|m4a|aac|ogg|opus|flac|mp4|m4v|mov|webm|mkv|pdf|docx|xlsx|pptx|epub|woff2?)$/i;

/** Whether deflating a file with this name is likely to be wasted effort. */
export function isAlreadyCompressed(name: string): boolean {
  return ALREADY_COMPRESSED.test(name);
}

/** Turns whatever was typed into a safe archive file name ending in .zip. */
export function archiveFileName(input: string): string {
  const cleaned = input
    .trim()
    .replace(/\.zip$/i, '')
    // Characters that are illegal in file names on at least one major system.
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-')
    .replace(/^\.+/, '')
    .replace(/[. ]+$/, '')
    .slice(0, 120);
  return `${cleaned || 'archive'}.zip`;
}

/**
 * fflate takes its files as an object keyed by name, and assigning the key
 * "__proto__" swaps the object's prototype instead of adding an entry. A file
 * with that name is stored under a visibly different one rather than lost.
 */
function storableName(name: string): string {
  return name === '__proto__' ? '__proto__ (renamed)' : name;
}

/** Builds a zip archive. Duplicate names are numbered rather than overwritten. */
export async function createZip(
  entries: readonly ZipEntry[],
  level: ZipLevel = 'normal',
  signal?: AbortSignal,
): Promise<Uint8Array<ArrayBuffer>> {
  if (entries.length === 0) throw new ToolError(s.addAtLeastOneFile);
  throwIfAborted(signal);
  const { zip } = await import('fflate');
  // The signal may have fired while the library was loading.
  throwIfAborted(signal);
  const names = uniqueNames(entries.map((entry) => storableName(entry.name)));
  const input: Record<string, [Uint8Array, { level: 0 | 6 | 9 }]> = {};
  entries.forEach((entry, index) => {
    const name = names[index] ?? entry.name;
    input[name] = [entry.data, { level: isAlreadyCompressed(name) ? 0 : LEVELS[level] }];
  });

  return await new Promise((resolve, reject) => {
    const stop = zip(input, (error, data) => {
      if (error)
        reject(
          new ToolError(s.theArchiveCouldNotBe, {
            detail: error.message,
            cause: error,
          }),
        );
      else resolve(data as Uint8Array<ArrayBuffer>);
    });
    signal?.addEventListener(
      'abort',
      () => {
        stop();
        reject(abortError());
      },
      { once: true },
    );
  });
}
