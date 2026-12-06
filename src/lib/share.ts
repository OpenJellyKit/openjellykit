/**
 * Handing a result to the device's own share sheet.
 *
 * Nothing here uploads or hosts anything: `navigator.share` passes the data
 * to the operating system, which shows the apps the person can send it to.
 * A file is shared as the file itself. It is never turned into a link, and no
 * function here puts a file's name or contents into an address.
 *
 * Browsers differ, so every function asks first and fails soft:
 *
 *   Chromium on Android, Windows and ChromeOS, Safari   share files and text
 *   Chromium on macOS and Linux, Firefox on desktop     no share sheet at all
 *   Firefox on Android                                  text and links, no files
 *   Chromium                                            refuses some file types (a ZIP, for one)
 *
 * Each function resolves to whether the share happened and never throws.
 * A person closing the sheet without choosing is "it did not happen", not an
 * error.
 */
import { fileNameOf, mimeFromName, type OutputFile } from './files';

/** How a share ended. `blocked`: the browser wanted a fresh tap or click first. */
export type ShareOutcome = 'shared' | 'dismissed' | 'blocked' | 'unsupported' | 'failed';

type ShareApi = {
  share?: (data: ShareData) => Promise<void>;
  canShare?: (data?: ShareData) => boolean;
};

function shareApi(): ShareApi | null {
  return typeof navigator === 'undefined' ? null : (navigator as ShareApi);
}

/** Whether this browser has a share sheet for text and links. */
export function canShare(): boolean {
  return typeof shareApi()?.share === 'function';
}

/**
 * Whether this browser says it can share exactly these files. False without
 * `navigator.canShare`: a browser that cannot answer cannot be trusted to
 * share files, and a Share button that does nothing is worse than none.
 */
export function canShareFiles(files: readonly File[]): boolean {
  const api = shareApi();
  if (files.length === 0 || typeof api?.share !== 'function') return false;
  if (typeof api.canShare !== 'function') return false;
  try {
    return api.canShare({ files: [...files] }) === true;
  } catch {
    return false;
  }
}

/** Opens the share sheet and reports how it ended. Never throws. */
export async function share(data: ShareData): Promise<ShareOutcome> {
  const api = shareApi();
  if (typeof api?.share !== 'function') return 'unsupported';
  try {
    await api.share(data);
    return 'shared';
  } catch (error) {
    const name = typeof error === 'object' && error !== null && 'name' in error ? error.name : '';
    if (name === 'AbortError') return 'dismissed';
    if (name === 'NotAllowedError') return 'blocked';
    return 'failed';
  }
}

/** What the share sheet is given for files: the files, a title if asked, and nothing else. */
export function fileShareData(files: readonly File[], options: { title?: string } = {}): ShareData {
  return options.title ? { files: [...files], title: options.title } : { files: [...files] };
}

/** Shares the files themselves. Resolves to whether the share happened. */
export async function shareFiles(
  files: readonly File[],
  options: { title?: string } = {},
): Promise<boolean> {
  if (!canShareFiles(files)) return false;
  return (await share(fileShareData(files, options))) === 'shared';
}

/** Shares a piece of text. Resolves to whether the share happened. */
export async function shareText(text: string): Promise<boolean> {
  if (!text) return false;
  return (await share({ text })) === 'shared';
}

/** Shares an address. Resolves to whether the share happened. */
export async function shareLink(url: string, options: { title?: string } = {}): Promise<boolean> {
  if (!url) return false;
  return (await share(options.title ? { url, title: options.title } : { url })) === 'shared';
}

/**
 * A tool's output as the `File` a share sheet takes: the last segment of its
 * name, and a type worked out from the name when the Blob carries none. The
 * bytes are not copied.
 */
export function toFile(output: OutputFile): File {
  const name = fileNameOf(output.name);
  return new File([output.blob], name, { type: output.blob.type || mimeFromName(name) });
}

/** Browsers stop offering a set of files to the share sheet somewhere past this many. */
export const MAX_SHARED_FILES = 10;

/**
 * What Share should send for a set of outputs: the files themselves, one ZIP
 * of them, or nothing because this browser can share neither. More than ten
 * files, or a set the browser turns down, goes as a ZIP.
 */
export function sharePlan(files: readonly File[], zipName: string): 'files' | 'zip' | null {
  if (files.length === 0) return null;
  if (files.length <= MAX_SHARED_FILES && canShareFiles(files)) return 'files';
  if (files.length === 1) return null;
  // Asked with an empty stand-in: the answer depends on the name and type, and
  // packing the real archive just to ask would cost seconds.
  const standIn = new File([], fileNameOf(zipName), { type: 'application/zip' });
  return canShareFiles([standIn]) ? 'zip' : null;
}
