import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import { ByteReader, toSafe } from './reader';
import { s } from './strings';

/** What a Windows Portable Executable says about itself (PE/COFF specification). */
export type PeSection = {
  name: string;
  virtualAddress: number;
  virtualSize: number;
  rawSize: number;
  rawOffset: number;
  characteristics: number;
};

export type PeImport = { dll: string; name: string; delayed: boolean };
export type PeExport = { ordinal: number; name: string; forwarder: string | null };

export type PeFile = {
  format: 'pe';
  plus: boolean;
  machine: number;
  sectionCount: number;
  timestamp: number;
  characteristics: number;
  linkerVersion: string;
  osVersion: string;
  subsystemVersion: string;
  imageBase: bigint;
  entryPoint: number;
  sizeOfImage: number;
  checksum: number;
  subsystem: number;
  dllCharacteristics: number;
  sections: PeSection[];
  imports: PeImport[];
  /** Imports were cut off at MAX_IMPORTS. */
  importsTruncated: boolean;
  exports: PeExport[];
  exportName: string | null;
  /** Exported by ordinal only, with no name. */
  ordinalOnlyExports: number;
  signed: boolean;
  dotnet: boolean;
  pdbPath: string | null;
  pdbGuid: string | null;
  /** The timestamp is a hash of the content (a reproducible build), not a date. */
  reproducible: boolean;
};

export const IMAGE_FILE_DLL = 0x2000;
export const IMAGE_FILE_EXECUTABLE = 0x0002;
const ORDINAL_FLAG_32 = 0x80000000;
const ORDINAL_FLAG_64 = 1n << 63n;
const MAX_SECTIONS = 1000;
const MAX_DESCRIPTORS = 4096;
export const MAX_IMPORTS = 20000;
const MAX_EXPORTS = 65536;

export function isMz(bytes: Uint8Array): boolean {
  return bytes[0] === 0x4d && bytes[1] === 0x5a;
}

export function parsePe(bytes: Uint8Array): PeFile {
  const r = new ByteReader(bytes, true);
  const peOffset = r.u32(0x3c);
  if (peOffset === null || r.u32(peOffset) !== 0x00004550) throw new ToolError(s.dosOnly);
  const coff = peOffset + 4;
  if (!r.has(coff, 20)) throw new ToolError(s.truncatedHeader);
  const machine = r.u16(coff) ?? 0;
  const sectionCount = r.u16(coff + 2) ?? 0;
  const timestamp = r.u32(coff + 4) ?? 0;
  const optionalSize = r.u16(coff + 16) ?? 0;
  const characteristics = r.u16(coff + 18) ?? 0;
  const opt = coff + 20;
  const magic = r.u16(opt);
  if (magic !== 0x10b && magic !== 0x20b) throw new ToolError(s.badOptionalHeader);
  const plus = magic === 0x20b;
  if (!r.has(opt, plus ? 112 : 96)) throw new ToolError(s.truncatedHeader);

  const imageBase = plus ? (r.u64(opt + 24) ?? 0n) : BigInt(r.u32(opt + 28) ?? 0);
  const dirCount = r.u32(opt + (plus ? 108 : 92)) ?? 0;
  const dirStart = opt + (plus ? 112 : 96);
  const directory = (index: number) => {
    if (index >= Math.min(dirCount, 16)) return { rva: 0, size: 0 };
    return { rva: r.u32(dirStart + index * 8) ?? 0, size: r.u32(dirStart + index * 8 + 4) ?? 0 };
  };
  const sizeOfHeaders = r.u32(opt + 60) ?? 0;

  const sections: PeSection[] = [];
  const sectionTable = opt + optionalSize;
  for (let index = 0; index < Math.min(sectionCount, MAX_SECTIONS); index++) {
    const at = sectionTable + index * 40;
    if (!r.has(at, 40)) break;
    sections.push({
      name: r.fixedString(at, 8) ?? '',
      virtualSize: r.u32(at + 8) ?? 0,
      virtualAddress: r.u32(at + 12) ?? 0,
      rawSize: r.u32(at + 16) ?? 0,
      rawOffset: r.u32(at + 20) ?? 0,
      characteristics: r.u32(at + 36) ?? 0,
    });
  }

  const toOffset = (rva: number): number | null => {
    if (rva < sizeOfHeaders && rva < r.length) return rva;
    for (const section of sections) {
      const span = Math.max(section.virtualSize, section.rawSize);
      if (rva >= section.virtualAddress && rva < section.virtualAddress + span) {
        const delta = rva - section.virtualAddress;
        if (delta >= section.rawSize) return null;
        const offset = section.rawOffset + delta;
        return offset < r.length ? offset : null;
      }
    }
    return null;
  };
  const stringAt = (rva: number, max = 512): string | null => {
    const offset = toOffset(rva);
    return offset === null ? null : r.cString(offset, max);
  };

  // Imports, then delay-loaded imports.
  const imports: PeImport[] = [];
  let importsTruncated = false;
  const readThunks = (dll: string, tableRva: number, delayed: boolean) => {
    let at = toOffset(tableRva);
    if (at === null) return;
    const step = plus ? 8 : 4;
    for (;;) {
      if (imports.length >= MAX_IMPORTS) {
        importsTruncated = true;
        return;
      }
      let byOrdinal: number | null = null;
      let nameRva: number | null = null;
      if (plus) {
        const value = r.u64(at);
        if (value === null || value === 0n) return;
        if (value & ORDINAL_FLAG_64) byOrdinal = Number(value & 0xffffn);
        else nameRva = toSafe(value & 0x7fffffffn);
      } else {
        const value = r.u32(at);
        if (value === null || value === 0) return;
        if (value & ORDINAL_FLAG_32) byOrdinal = value & 0xffff;
        else nameRva = value & 0x7fffffff;
      }
      const name =
        byOrdinal !== null
          ? s.byOrdinal(byOrdinal)
          : nameRva !== null
            ? (stringAt(nameRva + 2, 512) ?? '?')
            : '?';
      imports.push({ dll, name, delayed });
      at += step;
    }
  };

  const importDir = directory(1);
  let descriptor = importDir.rva ? toOffset(importDir.rva) : null;
  for (let count = 0; descriptor !== null && count < MAX_DESCRIPTORS; count++) {
    if (!r.has(descriptor, 20)) break;
    const lookup = r.u32(descriptor) ?? 0;
    const nameRva = r.u32(descriptor + 12) ?? 0;
    const first = r.u32(descriptor + 16) ?? 0;
    if (lookup === 0 && nameRva === 0 && first === 0) break;
    const dll = stringAt(nameRva, 256) ?? '?';
    readThunks(dll, lookup || first, false);
    descriptor += 20;
  }

  const delayDir = directory(13);
  let delay = delayDir.rva ? toOffset(delayDir.rva) : null;
  for (let count = 0; delay !== null && count < MAX_DESCRIPTORS; count++) {
    if (!r.has(delay, 32)) break;
    const attributes = r.u32(delay) ?? 0;
    let nameRva = r.u32(delay + 4) ?? 0;
    let nameTable = r.u32(delay + 16) ?? 0;
    if (nameRva === 0 && nameTable === 0) break;
    // Old linkers stored addresses instead of RVAs; bit 0 says which.
    if ((attributes & 1) === 0 && !plus) {
      const base = Number(imageBase);
      nameRva -= base;
      nameTable -= base;
    }
    readThunks(stringAt(nameRva, 256) ?? '?', nameTable, true);
    delay += 32;
  }

  // Exports.
  const exportDir = directory(0);
  const exports: PeExport[] = [];
  let exportName: string | null = null;
  let ordinalOnlyExports = 0;
  const exportAt = exportDir.rva ? toOffset(exportDir.rva) : null;
  if (exportAt !== null && r.has(exportAt, 40)) {
    exportName = stringAt(r.u32(exportAt + 12) ?? 0, 256);
    const base = r.u32(exportAt + 16) ?? 0;
    const functionCount = Math.min(r.u32(exportAt + 20) ?? 0, MAX_EXPORTS);
    const nameCount = Math.min(r.u32(exportAt + 24) ?? 0, MAX_EXPORTS);
    const functions = toOffset(r.u32(exportAt + 28) ?? 0);
    const names = toOffset(r.u32(exportAt + 32) ?? 0);
    const ordinals = toOffset(r.u32(exportAt + 36) ?? 0);
    const named = new Set<number>();
    if (functions !== null && names !== null && ordinals !== null) {
      for (let index = 0; index < nameCount; index++) {
        const nameRva = r.u32(names + index * 4);
        const ordinalIndex = r.u16(ordinals + index * 2);
        if (nameRva === null || ordinalIndex === null) break;
        named.add(ordinalIndex);
        const target = r.u32(functions + ordinalIndex * 4) ?? 0;
        const forwards = target >= exportDir.rva && target < exportDir.rva + exportDir.size;
        exports.push({
          ordinal: base + ordinalIndex,
          name: stringAt(nameRva, 512) ?? '?',
          forwarder: forwards ? stringAt(target, 512) : null,
        });
      }
      for (let index = 0; index < functionCount; index++) {
        if (!named.has(index) && (r.u32(functions + index * 4) ?? 0) !== 0) ordinalOnlyExports++;
      }
    }
  }

  // Debug directory: the PDB path of a CodeView record, and the reproducible-build marker.
  let pdbPath: string | null = null;
  let pdbGuid: string | null = null;
  let reproducible = false;
  const debugDir = directory(6);
  const debugAt = debugDir.rva ? toOffset(debugDir.rva) : null;
  if (debugAt !== null) {
    const count = Math.min(Math.floor(debugDir.size / 28), 64);
    for (let index = 0; index < count; index++) {
      const at = debugAt + index * 28;
      const type = r.u32(at + 12);
      if (type === null) break;
      if (type === 16) reproducible = true;
      if (type === 2 && pdbPath === null) {
        const raw = r.u32(at + 24) ?? 0;
        if (r.fixedString(raw, 4) === code`RSDS` && r.has(raw, 24)) {
          pdbGuid = formatGuid(r, raw + 4);
          pdbPath = r.cString(raw + 24, 1024);
        }
      }
    }
  }

  return {
    format: 'pe',
    plus,
    machine,
    sectionCount,
    timestamp,
    characteristics,
    linkerVersion: `${r.u8(opt + 2) ?? 0}.${r.u8(opt + 3) ?? 0}`,
    osVersion: `${r.u16(opt + 40) ?? 0}.${r.u16(opt + 42) ?? 0}`,
    subsystemVersion: `${r.u16(opt + 48) ?? 0}.${r.u16(opt + 50) ?? 0}`,
    imageBase,
    entryPoint: r.u32(opt + 16) ?? 0,
    sizeOfImage: r.u32(opt + 56) ?? 0,
    checksum: r.u32(opt + 64) ?? 0,
    subsystem: r.u16(opt + 68) ?? 0,
    dllCharacteristics: r.u16(opt + 70) ?? 0,
    sections,
    imports,
    importsTruncated,
    exports,
    exportName,
    ordinalOnlyExports,
    signed: directory(4).size > 0,
    dotnet: directory(14).size > 0,
    pdbPath,
    pdbGuid,
    reproducible,
  };
}

function formatGuid(r: ByteReader, at: number): string {
  const h = (value: number | null, digits: number) =>
    (value ?? 0).toString(16).padStart(digits, '0');
  let tail = '';
  for (let index = 0; index < 8; index++) {
    tail += h(r.u8(at + 8 + index), 2);
    if (index === 1) tail += '-';
  }
  return `${h(r.u32(at), 8)}-${h(r.u16(at + 4), 4)}-${h(r.u16(at + 6), 4)}-${tail}`.toUpperCase();
}
