import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import type { Options } from './options';
import {
  isBinaryPlist,
  parseBinaryPlist,
  parseXmlPlist,
  toJson,
  toXmlPlist,
  type PlistValue,
} from './plist';
import { s } from './strings';

export type ParsedPlist = {
  format: 'binary' | 'xml';
  root: PlistValue;
  /** Entries in the object table of a binary plist; null for XML. */
  objects: number | null;
};

/** Reads a .plist file's bytes, binary or XML (UTF-8 or UTF-16 with a byte order mark). */
export function readPlistBytes(bytes: Uint8Array): ParsedPlist {
  if (bytes.length === 0) throw new ToolError(s.empty);
  if (isBinaryPlist(bytes)) {
    const { root, objects } = parseBinaryPlist(bytes);
    return { format: 'binary', root, objects };
  }
  return readPlistText(decodeText(bytes));
}

function decodeText(bytes: Uint8Array): string {
  const encoding =
    bytes[0] === 0xff && bytes[1] === 0xfe
      ? 'utf-16le'
      : bytes[0] === 0xfe && bytes[1] === 0xff
        ? 'utf-16be'
        : 'utf-8';
  return new TextDecoder(encoding).decode(bytes);
}

/** Reads the text of an XML property list. */
export function readPlistText(text: string): ParsedPlist {
  const trimmed = text.replace(/^﻿/, '').trim();
  if (!trimmed) throw new ToolError(s.empty);
  if (trimmed.startsWith('bplist')) throw new ToolError(s.binaryText);
  if (trimmed.startsWith('{') || trimmed.startsWith('(')) throw new ToolError(s.openStep);
  if (!trimmed.startsWith('<')) throw new ToolError(s.notPlist);
  return { format: 'xml', root: parseXmlPlist(trimmed), objects: null };
}

function typeName(value: PlistValue): string {
  switch (value.type) {
    case 'dict':
      return s.typeDict;
    case 'array':
      return s.typeArray;
    case 'string':
      return s.typeString;
    case 'integer':
      return s.typeInteger;
    case 'real':
      return s.typeReal;
    case 'boolean':
      return s.typeBoolean;
    case 'date':
      return s.typeDate;
    case 'data':
      return s.typeData;
    case 'uid':
      return s.typeUid;
    case 'null':
      return s.typeNull;
  }
}

/** Deepest nesting of containers, counted without recursion so no input can overflow the stack. */
export function nestingOf(root: PlistValue): number {
  let deepest = 0;
  const stack: [PlistValue, number][] = [[root, 0]];
  const measured = new Map<PlistValue, number>();
  while (stack.length > 0) {
    const [value, depth] = stack.pop() as [PlistValue, number];
    if (value.type !== 'dict' && value.type !== 'array') continue;
    deepest = Math.max(deepest, depth + 1);
    // A shared binary object reached again no deeper than before adds nothing new.
    if ((measured.get(value) ?? -1) >= depth) continue;
    measured.set(value, depth);
    if (value.type === 'dict') for (const [, item] of value.value) stack.push([item, depth + 1]);
    else for (const item of value.value) stack.push([item, depth + 1]);
  }
  return deepest;
}

export function plistReadout(parsed: ParsedPlist, options: Options): Readout {
  const written = options.view === 'json' ? toJson(parsed.root) : toXmlPlist(parsed.root);
  const { budget } = written;
  const format = parsed.format === 'binary' ? s.formatBinary : s.formatXml;
  const rows = [
    { label: s.format, value: format },
    { label: s.topLevel, value: typeName(parsed.root) },
    { label: s.values, value: formatNumber(budget.values, 0), mono: true },
    { label: s.depth, value: s.levels(nestingOf(parsed.root)) },
  ];
  if (parsed.root.type === 'dict') {
    rows.splice(2, 0, {
      label: s.keys,
      value: formatNumber(parsed.root.value.length, 0),
      mono: true,
    });
  }
  if (parsed.objects !== null) {
    rows.push({ label: s.objectTable, value: formatNumber(parsed.objects, 0), mono: true });
  }

  const sections: ReadoutSection[] = [{ kind: 'rows', title: s.details, rows }];
  if (budget.uids > 0) sections.push({ kind: 'note', tone: 'info', text: s.uidNote });
  if (options.view === 'xml' && budget.nulls > 0) {
    sections.push({ kind: 'note', tone: 'warn', text: s.nullNote(budget.nulls) });
  }
  if (options.view === 'json' && budget.bigIntegers > 0) {
    sections.push({ kind: 'note', tone: 'warn', text: s.numberNote });
  }
  if (options.view === 'json' && budget.nonFinite > 0) {
    sections.push({ kind: 'note', tone: 'warn', text: s.nonFiniteNote });
  }
  sections.push({
    kind: 'code',
    title: options.view === 'json' ? s.jsonTitle : s.xmlTitle,
    text: written.text,
  });
  return { summary: { tone: 'ok', text: s.summary(format, budget.values) }, sections };
}
