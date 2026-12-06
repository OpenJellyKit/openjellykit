import { base64ToBytes, bytesToBase64 } from '@/engines/base64';
import { ToolError, isToolError } from '@/lib/errors';
import { s } from './strings';

/** One decoded PEM block: the label from its BEGIN line ('' when it has none) and its bytes. */
export type PemBlock = { label: string; der: Uint8Array<ArrayBuffer> };

/** How `readArmoured` recognised its input, and what it held. */
export type ArmouredInput = { format: 'pem' | 'base64' | 'der'; blocks: PemBlock[] };

/** More blocks than any real bundle holds; a guard against pathological input. */
export const MAX_PEM_BLOCKS = 1000;

const LINE = 64;
const BEGIN = /-----BEGIN([^\r\n-]*)-----/g;
const END = /-----END([^\r\n-]*)-----/g;
// RFC 1421 headers (Proc-Type, DEK-Info…) sit at the top of a block; Base64 never holds a colon.
const HEADER_LINE = /^[ \t]*[A-Za-z][A-Za-z0-9-]*:.*$/gm;

/** DER bytes as a PEM block with the given label, 64 characters a line, ending in a newline. */
export function derToPem(der: Uint8Array, label: string): string {
  const base64 = bytesToBase64(der);
  const lines: string[] = [];
  for (let at = 0; at < base64.length; at += LINE) lines.push(base64.slice(at, at + LINE));
  return `-----BEGIN ${label}-----\n${lines.join('\n')}\n-----END ${label}-----\n`;
}

/**
 * Every PEM block in a text, in order. Text around and between the blocks is
 * ignored, line endings may be CRLF, and the END line's label is not checked
 * against the BEGIN line's (a mislabelled block is still read). Throws a
 * ToolError when there is no block, a block is not closed, or its body is not
 * Base64.
 */
export function readPem(text: string): PemBlock[] {
  const blocks: PemBlock[] = [];
  BEGIN.lastIndex = 0;
  let begin: RegExpExecArray | null;
  while ((begin = BEGIN.exec(text)) !== null) {
    const label = (begin[1] ?? '').trim();
    const bodyStart = begin.index + begin[0].length;
    END.lastIndex = bodyStart;
    const end = END.exec(text);
    BEGIN.lastIndex = bodyStart;
    const nextBegin = BEGIN.exec(text);
    if (!end || (nextBegin && nextBegin.index < end.index)) {
      throw new ToolError(s.unclosedBlock(label));
    }
    if (blocks.length >= MAX_PEM_BLOCKS) throw new ToolError(s.tooManyBlocks(MAX_PEM_BLOCKS));
    const index = blocks.length + 1;
    const body = text.slice(bodyStart, end.index).replace(HEADER_LINE, '');
    if (body.trim() === '') throw new ToolError(s.emptyBlock(index));
    let der: Uint8Array<ArrayBuffer>;
    try {
      der = base64ToBytes(body);
    } catch (error) {
      const detail = isToolError(error) ? (error.detail ?? error.message) : undefined;
      throw new ToolError(s.badBlock(index), { detail, cause: error });
    }
    blocks.push({ label, der });
    BEGIN.lastIndex = end.index + end[0].length;
  }
  if (blocks.length === 0) throw new ToolError(s.noPem);
  return blocks;
}

/** True when the bytes start like a DER SEQUENCE rather than like text. */
function looksLikeDer(bytes: Uint8Array): boolean {
  if (bytes[0] !== 0x30) return false;
  const second = bytes[1] ?? 0;
  if (second >= 0x81 && second <= 0x84) return true;
  // A short-form length: DER unless every byte is printable text (a file that starts with "0").
  return bytes.some((byte) => byte < 0x09 || (byte > 0x0d && byte < 0x20) || byte > 0x7e);
}

/**
 * Reads what someone pasted or opened: PEM (one block or several), bare
 * Base64 of DER, or raw DER bytes. Text is never guessed further than that.
 */
export function readArmoured(input: string | Uint8Array): ArmouredInput {
  if (typeof input !== 'string') {
    if (input.length === 0) throw new ToolError(s.empty);
    if (looksLikeDer(input)) {
      return { format: 'der', blocks: [{ label: '', der: Uint8Array.from(input) }] };
    }
    return readArmoured(new TextDecoder().decode(input));
  }
  const text = input.replace(/^﻿/, '');
  if (text.trim() === '') throw new ToolError(s.empty);
  if (text.includes('-----BEGIN')) return { format: 'pem', blocks: readPem(text) };
  const compact = text.replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/_-]+={0,2}$/.test(compact) || compact.length < 4) {
    throw new ToolError(s.noPem);
  }
  return { format: 'base64', blocks: [{ label: '', der: base64ToBytes(compact) }] };
}
