import { base64ToBytes, bytesToBase64 } from '@/engines/base64';
import {
  decryptBytes,
  encryptBytes,
  looksEncrypted,
  type RunOptions,
} from '@/engines/password-encryption';
import { ToolError, isToolError } from '@/lib/errors';
import { formatBytes } from '@/lib/format';
import { byteLength } from '@/lib/text';
import type { Options } from './options';
import { s } from './strings';

/**
 * The most text this tool encrypts. Its Base64 is a third larger, and that has
 * to fit in the decrypt box (limits.maxTextBytes in meta.ts, 4 MiB), with
 * room for the header and the per-chunk tags.
 */
export const MAX_PLAIN_BYTES = 3 * 1024 * 1024 - 1024;

export type Result = { output: string; notice: { tone: 'ok'; text: string } };

/** Encrypts a message into one line of Base64 that carries everything needed to decrypt it. */
export async function encryptText(
  message: string,
  password: string,
  run: RunOptions = {},
): Promise<string> {
  if (byteLength(message) > MAX_PLAIN_BYTES) {
    throw new ToolError(s.tooLong(formatBytes(MAX_PLAIN_BYTES)));
  }
  const envelope = await encryptBytes(
    new TextEncoder().encode(message),
    password,
    { kind: 'text' },
    run,
  );
  return bytesToBase64(envelope);
}

function readEnvelope(encoded: string): Uint8Array<ArrayBuffer> {
  let bytes: Uint8Array<ArrayBuffer>;
  try {
    bytes = base64ToBytes(encoded);
  } catch (error) {
    if (!isToolError(error)) throw error;
    throw new ToolError(s.notCiphertext, { detail: s.notCiphertextDetail });
  }
  if (!looksEncrypted(bytes)) {
    throw new ToolError(s.notCiphertext, { detail: s.notCiphertextDetail });
  }
  return bytes;
}

/** Decrypts what `encryptText` made. Whitespace and line breaks in the pasted block are ignored. */
export async function decryptText(
  encoded: string,
  password: string,
  run: RunOptions = {},
): Promise<string> {
  const { meta, bytes } = await decryptBytes(readEnvelope(encoded), password, run);
  if (meta.kind === 'file') throw new ToolError(s.holdsAFile(meta.name));
  try {
    // ignoreBOM keeps a leading U+FEFF that was part of the message.
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    throw new ToolError(s.notUtf8);
  }
}

export async function transform(
  input: string,
  options: Options,
  run: RunOptions = {},
): Promise<Result> {
  if (options.direction === 'decrypt') {
    const output = await decryptText(input, options.password, run);
    return { output, notice: { tone: 'ok', text: s.decrypted } };
  }
  const output = await encryptText(input, options.password, run);
  return { output, notice: { tone: 'ok', text: s.encrypted(formatBytes(output.length)) } };
}
