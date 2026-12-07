import { base64ToBytes, bytesToBase64 } from '@/engines/base64';
import {
  decryptBytes,
  encryptBytes,
  secureRandomBytes,
  type RandomBytes,
} from '@/engines/password-encryption';
import { ToolError } from '@/lib/errors';
import { byteLength } from '@/lib/text';
import { s } from './strings';

/** The longest note, in UTF-8 bytes. Its link is then about 5,600 characters. */
export const MAX_NOTE_BYTES = 4096;
/** Past this many characters some chat apps and mail clients cut a link short. */
export const LONG_LINK = 2000;

const KEY_PREFIX = 'k1';
const PASSWORD_PREFIX = 'p1';
const KEY_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;

export type SealOptions = {
  random?: RandomBytes;
  /** PBKDF2 rounds for the password layer. Only tests lower it. */
  iterations?: number;
};

export type ParsedLink = {
  needsPassword: boolean;
  key: Uint8Array<ArrayBuffer>;
  data: Uint8Array<ArrayBuffer>;
};

function subtle(): SubtleCrypto {
  const api = globalThis.crypto?.subtle;
  if (!api) throw new ToolError(s.noWebCrypto);
  return api;
}

async function aesKey(raw: Uint8Array<ArrayBuffer>, usage: KeyUsage): Promise<CryptoKey> {
  return subtle().importKey('raw', raw, 'AES-GCM', false, [usage]);
}

/**
 * Encrypts a note into the part of a link after "#". The fragment is never
 * sent to a server, so only the people holding the link can read the note.
 *
 * Without a password: k1.<key>.<iv + ciphertext>, AES-256-GCM.
 * With a password the same ciphertext is wrapped once more with a key derived
 * from the password: p1.<key>.<envelope>. Both the link and the password are
 * then needed.
 */
export async function sealNote(
  note: string,
  password: string | null,
  options: SealOptions = {},
): Promise<string> {
  if (note.trim() === '') throw new ToolError(s.emptyNote);
  if (byteLength(note) > MAX_NOTE_BYTES) throw new ToolError(s.noteTooLong(MAX_NOTE_BYTES));
  if (password !== null && password === '') throw new ToolError(s.noPassword);
  const random = options.random ?? secureRandomBytes;
  const prefix = password === null ? KEY_PREFIX : PASSWORD_PREFIX;
  const rawKey = random(KEY_BYTES);
  const iv = random(IV_BYTES);
  const sealed = new Uint8Array(
    await subtle().encrypt(
      { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(prefix) },
      await aesKey(rawKey, 'encrypt'),
      new TextEncoder().encode(note),
    ),
  );
  let data = new Uint8Array(iv.length + sealed.length);
  data.set(iv);
  data.set(sealed, iv.length);
  if (password !== null) {
    data = await encryptBytes(
      data,
      password,
      { kind: 'text' },
      {
        random,
        ...(options.iterations ? { iterations: options.iterations } : {}),
      },
    );
  }
  return `${prefix}.${bytesToBase64(rawKey, true)}.${bytesToBase64(data, true)}`;
}

/**
 * Reads a fragment (with or without its "#"). Null when it is not one of this
 * tool's links, so a page opened with no fragment simply shows the editor.
 */
export function parseFragment(fragment: string): ParsedLink | null {
  const text = fragment.replace(/^#/, '').trim();
  if (text === '') return null;
  const [prefix, keyText, dataText, ...rest] = text.split('.');
  if (prefix !== KEY_PREFIX && prefix !== PASSWORD_PREFIX) return null;
  if (!keyText || !dataText || rest.length > 0) throw new ToolError(s.damagedLink);
  let key: Uint8Array<ArrayBuffer>;
  let data: Uint8Array<ArrayBuffer>;
  try {
    key = base64ToBytes(keyText);
    data = base64ToBytes(dataText);
  } catch {
    throw new ToolError(s.damagedLink);
  }
  if (key.length !== KEY_BYTES) throw new ToolError(s.damagedLink);
  if (prefix === KEY_PREFIX && data.length < IV_BYTES + TAG_BYTES)
    throw new ToolError(s.damagedLink);
  return { needsPassword: prefix === PASSWORD_PREFIX, key, data };
}

/** The note a link holds. */
export async function openNote(link: ParsedLink, password: string | null): Promise<string> {
  let data = link.data;
  if (link.needsPassword) {
    if (!password) throw new ToolError(s.noPassword);
    data = (await decryptBytes(data, password)).bytes;
  }
  if (data.length < IV_BYTES + TAG_BYTES) throw new ToolError(s.damagedLink);
  const api = subtle();
  const prefix = link.needsPassword ? PASSWORD_PREFIX : KEY_PREFIX;
  let plain: ArrayBuffer;
  try {
    plain = await api.decrypt(
      {
        name: 'AES-GCM',
        iv: data.subarray(0, IV_BYTES),
        additionalData: new TextEncoder().encode(prefix),
      },
      await aesKey(link.key, 'decrypt'),
      data.subarray(IV_BYTES),
    );
  } catch (error) {
    if (error instanceof ToolError) throw error;
    throw new ToolError(s.changedLink);
  }
  return new TextDecoder().decode(plain);
}

/** The address of this page with the fragment, and nothing else of the current address. */
export function buildLink(pageUrl: string, fragment: string): string {
  const url = new URL(pageUrl);
  url.search = '';
  url.hash = '';
  return `${url.toString()}#${fragment}`;
}
