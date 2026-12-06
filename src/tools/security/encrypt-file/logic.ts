import { base64ToBytes } from '@/engines/base64';
import {
  blobSource,
  bytesSource,
  decrypt,
  encrypt,
  looksEncrypted,
  type RunOptions,
  type Source,
} from '@/engines/password-encryption';
import { isToolError } from '@/lib/errors';
import { baseName, extensionOf, fileNameOf, mimeFromName, type OutputFile } from '@/lib/files';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

export const ENCRYPTED_EXTENSION = 'enc';
export const ENCRYPTED_TYPE = 'application/x-encrypted-file';
/** A text file this size or smaller is also tried as an encrypted text block. */
export const MAX_TEXT_BLOCK_BYTES = 8 * 1024 * 1024;
/** Output is moved out of the JavaScript heap into a Blob every this many bytes. */
const FLUSH_BYTES = 32 * 1024 * 1024;

export type NamedBlob = Blob & { name: string };

/** Collects output pieces into a Blob a batch at a time, so a large result is not all held as arrays. */
export function createBlobCollector(type: string, flushBytes = FLUSH_BYTES) {
  let blob = new Blob([], { type });
  let pending: Uint8Array<ArrayBuffer>[] = [];
  let pendingBytes = 0;
  const flush = () => {
    if (pending.length === 0) return;
    blob = new Blob([blob, ...pending], { type });
    pending = [];
    pendingBytes = 0;
  };
  return {
    add(part: Uint8Array<ArrayBuffer>) {
      pending.push(part);
      pendingBytes += part.length;
      if (pendingBytes >= flushBytes) flush();
    },
    finish(finalType = type): Blob {
      flush();
      return finalType === type ? blob : new Blob([blob], { type: finalType });
    },
  };
}

/** The name an encrypted copy is saved under: the original name plus .enc. */
export function encryptedName(name: string): string {
  return code`${name || s.decryptedName}.${ENCRYPTED_EXTENSION}`;
}

/**
 * A name stored inside an encrypted file is untrusted: keep only its last
 * segment, drop characters no file system accepts, and remove direction
 * controls, which can disguise an extension (".exe" shown as ".pdf").
 */
export function safeName(stored: string, fallback: string): string {
  const cleaned = fileNameOf(stored)
    .replace(/[‎‏‪-‮⁦-⁩]/g, '')
    .replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '_')
    .trim()
    .slice(0, 200);
  return cleaned === '' || /^\.+$/.test(cleaned) ? fallback : cleaned;
}

/**
 * The type a decrypted file is given. A stored type is untrusted too, and a
 * browser may open a download it can display: types that could run script in
 * this site's origin are saved as plain bytes instead.
 */
export function safeType(stored: string, name: string): string {
  const type = stored.trim().toLowerCase() || mimeFromName(name);
  const valid = /^[a-z]+\/[a-z0-9.+-]+$/.test(type);
  const active = /html|xml|svg|javascript|ecmascript/.test(type);
  return valid && !active ? type : code`application/octet-stream`;
}

/** The fallback for a file whose stored name is unusable: its own name without .enc. */
function fallbackName(inputName: string): string {
  const name = extensionOf(inputName) === ENCRYPTED_EXTENSION ? baseName(inputName) : inputName;
  return safeName(name, s.decryptedName);
}

export async function encryptFile(
  file: NamedBlob,
  password: string,
  run: RunOptions = {},
): Promise<OutputFile> {
  const out = createBlobCollector(ENCRYPTED_TYPE);
  await encrypt(
    blobSource(file),
    password,
    { kind: 'file', name: file.name, type: file.type },
    { ...run, onPart: out.add },
  );
  return { name: encryptedName(file.name), blob: out.finish() };
}

/** A small text file holding an encrypted text block, as the text tool makes, decoded to bytes. */
async function textBlockSource(file: Blob): Promise<Source | null> {
  if (file.size > MAX_TEXT_BLOCK_BYTES) return null;
  const text = await file.text();
  if (!/^[A-Za-z0-9+/=\s]+$/.test(text)) return null;
  try {
    const bytes = base64ToBytes(text);
    return looksEncrypted(bytes) ? bytesSource(bytes) : null;
  } catch (error) {
    if (isToolError(error)) return null;
    throw error;
  }
}

export async function decryptFile(
  file: NamedBlob,
  password: string,
  run: RunOptions = {},
): Promise<OutputFile> {
  const start = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  const source = (!looksEncrypted(start) ? await textBlockSource(file) : null) ?? blobSource(file);
  const out = createBlobCollector('');
  const { meta } = await decrypt(source, password, { ...run, onPart: out.add });
  if (meta.kind === 'text') {
    return { name: s.decryptedText, blob: out.finish('text/plain;charset=utf-8') };
  }
  const name = safeName(meta.name, fallbackName(file.name));
  return { name, blob: out.finish(safeType(meta.type, name)) };
}

export function convert(file: NamedBlob, options: Options, run: RunOptions = {}) {
  return options.direction === 'decrypt'
    ? decryptFile(file, options.password, run)
    : encryptFile(file, options.password, run);
}
